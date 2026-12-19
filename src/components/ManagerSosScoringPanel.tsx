import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { CheckSquare, Square, Plus, X, CheckCircle2, Star, AlertCircle, FileText } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SOS_CHAPTERS } from '../data/sosCurriculum';
import { generateOutletCategoryPdf } from '../utils/regionalPdfReport';
import { ExamAttempt, isValidJabatan, ManPowerRecord, normalizeValidRole, OUTLETS, OutletName, STAFF_ROLES, StaffRole } from '../types';

interface SosEvaluationDoc {
  id: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  calibChecks: string[];
  implChecks: string[];
  calibScore: number;
  implScore: number;
  note: string;
  evaluatedBy: string;
  dateStr: string;
}

interface ManagerSosScoringPanelProps {
  attempts: ExamAttempt[];
  adminEmail: string;
  outletFilter: string;
  searchTerm: string;
}

interface LiveStepRemarkItem {
  no: number;
  code: string;
  label: string;
  remark: string;
}

interface LiveSosDoc {
  id: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  okCount: number;
  missCount: number;
  score: number;
  missRemarks: LiveStepRemarkItem[];
  note: string;
  dateStr: string;
}

interface StaffSosRow {
  key: string;
  docId: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  dateStr: string;
  calibDate: string;
  examDate: string;
  implDate: string;
  skorCalib: number;
  skorUji: number;
  skorImpl: number;
  liveCalibSummary: string | null;
  liveVisitorSummary: string | null;
  calibRemarks: LiveStepRemarkItem[];
  calibNote: string;
  examWrongTopics: string[];
  implRemarks: LiveStepRemarkItem[];
  implNote: string;
  total: number;
  statusLabel: 'EXCELLENT' | 'LULUS' | 'PERBAIKAN' | 'BELUM DINILAI';
  calibChecks: string[];
  implChecks: string[];
  note: string;
}

const STEP_LOOKUP: Record<string, { no: number; label: string }> = (() => {
  const map: Record<string, { no: number; label: string }> = {};
  let counter = 1;
  SOS_CHAPTERS.forEach((ch) => {
    ch.items.forEach((it) => {
      map[it.code] = { no: counter++, label: it.title };
    });
  });
  return map;
})();

const parseLiveRemarks = (rawRemarks: unknown, missSteps: unknown): LiveStepRemarkItem[] => {
  const remarkMap: Record<string, string> = {};
  if (Array.isArray(rawRemarks)) {
    rawRemarks.forEach((entry) => {
      if (typeof entry !== 'string') return;
      const sep = entry.indexOf('|');
      if (sep <= 0) return;
      const code = entry.slice(0, sep).trim();
      const text = entry.slice(sep + 1).trim();
      if (code && text) remarkMap[code] = text;
    });
  }
  const codes = Array.isArray(missSteps)
    ? missSteps.filter((c): c is string => typeof c === 'string')
    : Object.keys(remarkMap);

  return codes.map((code) => {
    const meta = STEP_LOOKUP[code];
    return {
      no: meta ? meta.no : 0,
      code,
      label: meta ? meta.label : code,
      remark: remarkMap[code] || '-',
    };
  });
};

const makeSafeEvalId = (outlet: string, staffName: string) =>
  `${outlet}_${staffName}`
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120) || 'staff_eval';

export const ManagerSosScoringPanel: React.FC<ManagerSosScoringPanelProps> = ({
  attempts,
  adminEmail,
  outletFilter,
  searchTerm,
}) => {
  const [evaluations, setEvaluations] = useState<SosEvaluationDoc[]>([]);
  const [liveImpls, setLiveImpls] = useState<LiveSosDoc[]>([]);
  const [liveCalibs, setLiveCalibs] = useState<LiveSosDoc[]>([]);
  const [manpowerList, setManpowerList] = useState<ManPowerRecord[]>([]);
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [dateFilter, setDateFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);

  // Modal state for scoring & viewing live remarks
  const [editingStaff, setEditingStaff] = useState<{
    staffName: string;
    staffRole: StaffRole;
    outlet: OutletName;
    skorUji: number;
    calibRemarks: LiveStepRemarkItem[];
    calibNote: string;
    implRemarks: LiveStepRemarkItem[];
    implNote: string;
    liveCalibScoreVal: number | null;
    liveImplScoreVal: number | null;
    isNew?: boolean;
  } | null>(null);
  const [calibChecks, setCalibChecks] = useState<string[]>([]);
  const [implChecks, setImplChecks] = useState<string[]>([]);
  const [evalNote, setEvalNote] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = query(
      collection(db, 'sos_evaluations'),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: SosEvaluationDoc[] = snap.docs.map((d) => {
          const data = d.data();
          const dateStr = data.updatedAt?.toDate
            ? data.updatedAt.toDate().toISOString().split('T')[0]
            : '';
          return {
            id: d.id,
            staffName: data.staffName,
            staffRole: normalizeValidRole(data.staffRole),
            outlet: data.outlet,
            calibChecks: data.calibChecks || [],
            implChecks: data.implChecks || [],
            calibScore: data.calibScore || 0,
            implScore: data.implScore || 0,
            note: data.note || '',
            evaluatedBy: data.evaluatedBy || '',
            dateStr,
          };
        });
        setEvaluations(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'sos_evaluations');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'sos_live_implementations'),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: LiveSosDoc[] = snap.docs.map((d) => {
          const data = d.data();
          const fallbackDate = data.updatedAt?.toDate
            ? data.updatedAt.toDate().toISOString().split('T')[0]
            : '';
          return {
            id: d.id,
            staffName: data.staffName,
            staffRole: normalizeValidRole(data.staffRole),
            outlet: data.outlet,
            okCount: data.okCount || 0,
            missCount: data.missCount || 0,
            score: data.implScore || 0,
            missRemarks: parseLiveRemarks(data.missRemarks, data.missSteps),
            note: data.note || '',
            dateStr: data.observedDate || fallbackDate,
          };
        });
        setLiveImpls(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'sos_live_implementations');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'sos_live_calibrations'),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: LiveSosDoc[] = snap.docs.map((d) => {
          const data = d.data();
          const fallbackDate = data.updatedAt?.toDate
            ? data.updatedAt.toDate().toISOString().split('T')[0]
            : '';
          return {
            id: d.id,
            staffName: data.staffName,
            staffRole: normalizeValidRole(data.staffRole),
            outlet: data.outlet,
            okCount: data.okCount || 0,
            missCount: data.missCount || 0,
            score: data.calibScore || 0,
            missRemarks: parseLiveRemarks(data.missRemarks, data.missSteps),
            note: data.note || '',
            dateStr: data.observedDate || fallbackDate,
          };
        });
        setLiveCalibs(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'sos_live_calibrations');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const q = query(
      collection(db, 'manpower'),
      where('isActive', '==', true),
      limit(150)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ManPowerRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            fullName: (data.fullName || '').trim(),
            staffRole: normalizeValidRole(data.staffRole),
            outlet: (data.outlet || 'SH Kemang') as OutletName,
            isActive: Boolean(data.isActive),
            createdBy: data.createdBy || '',
          };
        });
        setManpowerList(list.filter((m) => m.fullName.length >= 2));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'manpower');
      }
    );
    return unsub;
  }, []);

  const rows = useMemo<StaffSosRow[]>(() => {
    const staffMap = new Map<
      string,
      {
        staffName: string;
        staffRole: StaffRole;
        outlet: OutletName;
        skorUji: number;
        attemptDate: string;
        examWrongTopics: string[];
      }
    >();

    const inSelectedPeriod = (recDate: string) => {
      if (dateFilter) return recDate === dateFilter;
      if (monthFilter) return Boolean(recDate) && recDate.startsWith(monthFilter);
      return true;
    };

    // Attempts are ordered createdAt desc, so first seen is latest attempt per (outlet, staffName)
    attempts.forEach((a) => {
      const attemptDate =
        a.examDate ||
        (a.createdAt?.toDate ? a.createdAt.toDate().toISOString().split('T')[0] : '');
      if (!inSelectedPeriod(attemptDate)) return;
      const key = `${a.outlet}::${a.staffName.trim().toLowerCase()}`;
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: a.staffName.trim(),
          staffRole: a.staffRole,
          outlet: a.outlet,
          skorUji: a.totalScore,
          attemptDate,
          examWrongTopics: a.wrongTopics || [],
        });
      }
    });

    const evalMap = new Map<string, SosEvaluationDoc>();
    evaluations.forEach((ev) => {
      if (!inSelectedPeriod(ev.dateStr)) return;
      const key = `${ev.outlet}::${ev.staffName.trim().toLowerCase()}`;
      evalMap.set(key, ev);
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: ev.staffName.trim(),
          staffRole: ev.staffRole,
          outlet: ev.outlet,
          skorUji: 0,
          attemptDate: '',
          examWrongTopics: [],
        });
      }
    });

    const liveImplMap = new Map<string, LiveSosDoc>();
    liveImpls.forEach((lv) => {
      if (!inSelectedPeriod(lv.dateStr)) return;
      const key = `${lv.outlet}::${lv.staffName.trim().toLowerCase()}`;
      if (!liveImplMap.has(key)) {
        liveImplMap.set(key, lv);
      }
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: lv.staffName.trim(),
          staffRole: lv.staffRole,
          outlet: lv.outlet,
          skorUji: 0,
          attemptDate: '',
          examWrongTopics: [],
        });
      }
    });

    const liveCalibMap = new Map<string, LiveSosDoc>();
    liveCalibs.forEach((lc) => {
      if (!inSelectedPeriod(lc.dateStr)) return;
      const key = `${lc.outlet}::${lc.staffName.trim().toLowerCase()}`;
      if (!liveCalibMap.has(key)) {
        liveCalibMap.set(key, lc);
      }
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: lc.staffName.trim(),
          staffRole: lc.staffRole,
          outlet: lc.outlet,
          skorUji: 0,
          attemptDate: '',
          examWrongTopics: [],
        });
      }
    });

    manpowerList.forEach((mp) => {
      const key = `${mp.outlet}::${mp.fullName.trim().toLowerCase()}`;
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: mp.fullName.trim(),
          staffRole: mp.staffRole,
          outlet: mp.outlet,
          skorUji: 0,
          attemptDate: '',
          examWrongTopics: [],
        });
      }
    });

    const term = searchTerm.trim().toLowerCase();

    return Array.from(staffMap.entries())
      .map(([key, info]) => {
        const ev = evalMap.get(key);
        const lv = liveImplMap.get(key);
        const lc = liveCalibMap.get(key);

        const hasManualCalib = Boolean(ev && ev.calibChecks.length > 0);
        const skorCalib = hasManualCalib && ev ? ev.calibScore : lc ? lc.score : 0;

        const hasManualImpl = Boolean(ev && ev.implChecks.length > 0);
        const skorImpl = hasManualImpl && ev ? ev.implScore : lv ? lv.score : 0;

        const skorUji = info.skorUji;
        const total = Math.round(skorCalib * 0.3 + skorUji * 0.3 + skorImpl * 0.4);

        const dateStr =
          lv?.dateStr ||
          lc?.dateStr ||
          ev?.dateStr ||
          info.attemptDate ||
          '';

        let statusLabel: StaffSosRow['statusLabel'] = 'BELUM DINILAI';
        if (total >= 85) statusLabel = 'EXCELLENT';
        else if (total >= 70) statusLabel = 'LULUS';
        else if (total > 0) statusLabel = 'PERBAIKAN';

        return {
          key,
          docId: makeSafeEvalId(info.outlet, info.staffName),
          staffName: info.staffName,
          staffRole: info.staffRole,
          outlet: info.outlet,
          dateStr,
          calibDate: lc?.dateStr || ev?.dateStr || '-',
          examDate: info.attemptDate || '-',
          implDate: lv?.dateStr || ev?.dateStr || '-',
          skorCalib,
          skorUji,
          skorImpl,
          liveCalibSummary: lc ? `${lc.okCount}/42 ✓` : null,
          liveVisitorSummary: lv ? `${lv.okCount}/42 ✓` : null,
          calibRemarks: lc ? lc.missRemarks : [],
          calibNote: lc ? lc.note : '',
          examWrongTopics: info.examWrongTopics,
          implRemarks: lv ? lv.missRemarks : [],
          implNote: lv ? lv.note : '',
          total,
          statusLabel,
          calibChecks: ev ? ev.calibChecks : [],
          implChecks: ev ? ev.implChecks : [],
          note: ev ? ev.note : '',
        };
      })
      .filter((r) => {
        if (outletFilter !== 'All' && r.outlet !== outletFilter) return false;
        if (
          term &&
          !r.staffName.toLowerCase().includes(term) &&
          !r.staffRole.toLowerCase().includes(term) &&
          !r.outlet.toLowerCase().includes(term)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.total - a.total);
  }, [attempts, evaluations, liveImpls, liveCalibs, manpowerList, outletFilter, dateFilter, monthFilter, searchTerm]);

  const openScoreModal = (row: StaffSosRow) => {
    setEditingStaff({
      staffName: row.staffName,
      staffRole: row.staffRole,
      outlet: row.outlet,
      skorUji: row.skorUji,
      calibRemarks: row.calibRemarks,
      calibNote: row.calibNote,
      implRemarks: row.implRemarks,
      implNote: row.implNote,
      liveCalibScoreVal: row.liveCalibSummary ? row.skorCalib : null,
      liveImplScoreVal: row.liveVisitorSummary ? row.skorImpl : null,
      isNew: false,
    });
    setCalibChecks(row.calibChecks);
    setImplChecks(row.implChecks);
    setEvalNote(row.note);
  };

  const openNewStaffModal = () => {
    setEditingStaff({
      staffName: '',
      staffRole: 'Server',
      outlet: outletFilter !== 'All' ? (outletFilter as OutletName) : 'SH Kemang',
      skorUji: 0,
      calibRemarks: [],
      calibNote: '',
      implRemarks: [],
      implNote: '',
      liveCalibScoreVal: null,
      liveImplScoreVal: null,
      isNew: true,
    });
    setCalibChecks([]);
    setImplChecks([]);
    setEvalNote('');
  };

  const toggleCheck = (
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    bab: string
  ) => {
    setList((prev) => (prev.includes(bab) ? prev.filter((x) => x !== bab) : [...prev, bab]));
  };

  const liveCalibScore = Math.round((calibChecks.length / SOS_CHAPTERS.length) * 100);
  const liveImplScore = Math.round((implChecks.length / SOS_CHAPTERS.length) * 100);
  const displayCalibScore =
    calibChecks.length > 0 ? liveCalibScore : editingStaff?.liveCalibScoreVal ?? 0;
  const displayImplScore =
    implChecks.length > 0 ? liveImplScore : editingStaff?.liveImplScoreVal ?? 0;
  const liveTotal = editingStaff
    ? Math.round(displayCalibScore * 0.3 + editingStaff.skorUji * 0.3 + displayImplScore * 0.4)
    : 0;

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || editingStaff.staffName.trim().length < 2) return;
    if (!isValidJabatan(editingStaff.staffRole)) return;
    setSaving(true);
    const evalId = makeSafeEvalId(editingStaff.outlet, editingStaff.staffName);
    const ref = doc(db, 'sos_evaluations', evalId);

    try {
      const existingSnap = await getDoc(ref);
      const createdAtValue = existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();

      await setDoc(ref, {
        staffName: editingStaff.staffName.trim().slice(0, 100),
        staffRole: normalizeValidRole(editingStaff.staffRole),
        outlet: editingStaff.outlet,
        calibChecks: calibChecks.slice(0, 12),
        implChecks: implChecks.slice(0, 12),
        calibScore: liveCalibScore,
        implScore: liveImplScore,
        note: evalNote.trim().slice(0, 500),
        evaluatedBy: (adminEmail || 'Manager').trim().slice(0, 100) || 'Manager',
        createdAt: createdAtValue,
        updatedAt: serverTimestamp(),
      });
      setEditingStaff(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `sos_evaluations/${evalId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleExportRegionalPdf = () => {
    generateOutletCategoryPdf({
      attempts,
      evaluations,
      liveCalibs,
      liveImpls,
      manpowerList,
      outletFilter,
      dateFilter,
      monthFilter,
      searchTerm,
      fileNamePrefix: 'Justus_Laporan_Nilai_Per_Outlet',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header, Period/Date Filter, PDF & Weight Summary */}
      <div className="bg-[#181614] border border-stone-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-stone-100">
            Regional Manager — Penilaian Terpadu SOS Staff
          </h3>
          <p className="text-xs text-stone-400">
            Bobot Nilai: <span className="text-amber-400 font-mono">SOS Calibrasi 30%</span>
            <span className="mx-1.5">·</span>
            <span className="text-amber-400 font-mono">Uji Kompetensi 30%</span>
            <span className="mx-1.5">·</span>
            <span className="text-amber-400 font-mono">Implementasi 40%</span>
            <span className="mx-1.5">·</span>
            <span>Nilai kosong / 0 pada periode bulan tersebut = Belum Tes</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-1.5">
            <span className="text-[11px] text-stone-400">Periode:</span>
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => {
                setMonthFilter(e.target.value);
                if (e.target.value) setDateFilter('');
              }}
              className="bg-transparent text-xs text-stone-100 focus:outline-none"
            />
            {monthFilter && (
              <button
                type="button"
                onClick={() => setMonthFilter('')}
                className="text-[11px] text-amber-400 hover:underline cursor-pointer ml-1"
              >
                Semua
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-1.5">
            <span className="text-[11px] text-stone-400">Tanggal:</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="bg-transparent text-xs text-stone-100 focus:outline-none"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="text-[11px] text-amber-400 hover:underline cursor-pointer ml-1"
              >
                Semua
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleExportRegionalPdf}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 disabled:opacity-40 text-stone-200 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-red-400" />
            <span>Laporan PDF</span>
          </button>

          <button
            type="button"
            onClick={openNewStaffModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nilai Staff Manual</span>
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 bg-[#181614] border border-stone-800 rounded-lg animate-pulse" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-stone-300">
            Belum ada data staff pada outlet/tanggal/pencarian yang dipilih.
          </p>
        </div>
      ) : (
        <div className="bg-[#181614] border border-stone-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-stone-800 text-xs text-stone-400">
                <th className="py-3 px-4 font-medium">Staff &amp; Jabatan</th>
                <th className="py-3 px-4 font-medium">Outlet</th>
                <th className="py-3 px-4 font-medium">Tanggal</th>
                <th className="py-3 px-4 font-medium text-right">SOS Calibrasi (30%)</th>
                <th className="py-3 px-4 font-medium text-right">Uji Kompetensi (30%)</th>
                <th className="py-3 px-4 font-medium text-right">Implementasi (40%)</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70 text-xs">
              {rows.map((r) => (
                <tr key={r.key} className="hover:bg-stone-900/50 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-stone-100">{r.staffName}</div>
                    <div className="text-stone-400">{r.staffRole}</div>
                    {(r.calibRemarks.length > 0 || r.implRemarks.length > 0) && (
                      <button
                        type="button"
                        onClick={() => openScoreModal(r)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-red-400 hover:underline cursor-pointer"
                      >
                        <AlertCircle className="w-3 h-3" />
                        <span>
                          {r.calibRemarks.length + r.implRemarks.length} Remark Terlewat (X)
                        </span>
                      </button>
                    )}
                  </td>
                  <td className="py-3 px-4 text-stone-300 whitespace-nowrap align-top">{r.outlet}</td>
                  <td className="py-3 px-4 text-stone-400 font-mono whitespace-nowrap tabular-nums align-top">
                    {r.dateStr || '-'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-200 align-top">
                    {r.skorCalib > 0 ? (
                      <>
                        <div>
                          {r.skorCalib}%{' '}
                          <span className="text-stone-500">
                            ({r.calibChecks.length > 0 ? `${r.calibChecks.length}/12 Bab` : r.liveCalibSummary ? `Live ${r.liveCalibSummary}` : '0/12'})
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{r.calibDate}</div>
                      </>
                    ) : (
                      <div className="text-[11px] italic text-stone-500 font-sans">Belum Tes</div>
                    )}
                    {r.calibRemarks.length > 0 && (
                      <div className="text-[11px] text-red-300 mt-1 text-right space-y-0.5 max-w-[220px] ml-auto">
                        {r.calibRemarks.slice(0, 3).map((m) => (
                          <div key={`rc-${m.code}`} className="truncate">
                            X #{m.no} {m.label}: {m.remark}
                          </div>
                        ))}
                        {r.calibRemarks.length > 3 && (
                          <div className="text-amber-400">+{r.calibRemarks.length - 3} lainnya</div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-200 align-top">
                    {r.skorUji > 0 ? (
                      <>
                        <div>{r.skorUji}%</div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{r.examDate}</div>
                      </>
                    ) : (
                      <div className="text-[11px] italic text-stone-500 font-sans">Belum Tes</div>
                    )}
                    {r.examWrongTopics.length > 0 && (
                      <div className="text-[11px] text-red-300 mt-1 max-w-[180px] ml-auto truncate">
                        {r.examWrongTopics.length} pointer terlewat
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-200 align-top">
                    {r.skorImpl > 0 ? (
                      <>
                        <div>
                          {r.skorImpl}%{' '}
                          <span className="text-stone-500">
                            ({r.implChecks.length > 0 ? `${r.implChecks.length}/12 Bab` : r.liveVisitorSummary ? `Live ${r.liveVisitorSummary}` : '0/12'})
                          </span>
                        </div>
                        <div className="text-[11px] text-stone-400 mt-0.5">{r.implDate}</div>
                      </>
                    ) : (
                      <div className="text-[11px] italic text-stone-500 font-sans">Belum Tes</div>
                    )}
                    {r.implRemarks.length > 0 && (
                      <div className="text-[11px] text-red-300 mt-1 text-right space-y-0.5 max-w-[220px] ml-auto">
                        {r.implRemarks.slice(0, 3).map((m) => (
                          <div key={`ri-${m.code}`} className="truncate">
                            X #{m.no} {m.label}: {m.remark}
                          </div>
                        ))}
                        {r.implRemarks.length > 3 && (
                          <div className="text-amber-400">+{r.implRemarks.length - 3} lainnya</div>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-amber-400">
                    {r.total > 0 ? `${r.total}%` : <span className="text-[11px] font-sans font-normal italic text-stone-500">Belum Tes</span>}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        r.statusLabel === 'EXCELLENT'
                          ? 'text-amber-400'
                          : r.statusLabel === 'LULUS'
                          ? 'text-emerald-400'
                          : r.statusLabel === 'PERBAIKAN'
                          ? 'text-orange-400'
                          : 'text-stone-400'
                      }`}
                    >
                      {r.statusLabel === 'EXCELLENT' && <Star className="w-3.5 h-3.5" />}
                      <span>{r.statusLabel}</span>
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openScoreModal(r)}
                      className="px-3 py-1 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 rounded transition-colors cursor-pointer"
                    >
                      Nilai &amp; Remark
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Input SOS Calibrasi & Implementasi */}
      {editingStaff && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSaveEvaluation}
            className="bg-[#181614] border border-stone-700 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-800 pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-stone-100">
                  Penilaian SOS Calibrasi &amp; Implementasi
                </h3>
                <p className="text-xs text-stone-400 mt-1">
                  Centang Bab SOS (A–L) yang telah terkalibrasi dan diimplementasikan di outlet.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editingStaff.isNew ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Nama Staff</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={editingStaff.staffName}
                    onChange={(e) =>
                      setEditingStaff((prev) =>
                        prev ? { ...prev, staffName: e.target.value } : null
                      )
                    }
                    placeholder="Nama lengkap..."
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Jabatan</label>
                  <select
                    value={editingStaff.staffRole}
                    onChange={(e) =>
                      setEditingStaff((prev) =>
                        prev ? { ...prev, staffRole: e.target.value as StaffRole } : null
                      )
                    }
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                  >
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Outlet</label>
                  <select
                    value={editingStaff.outlet}
                    onChange={(e) =>
                      setEditingStaff((prev) =>
                        prev ? { ...prev, outlet: e.target.value as OutletName } : null
                      )
                    }
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                  >
                    {OUTLETS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div className="text-xs text-stone-300">
                <span className="font-semibold text-stone-100">{editingStaff.staffName}</span>
                <span className="mx-2 text-stone-600">·</span>
                <span>{editingStaff.staffRole}</span>
                <span className="mx-2 text-stone-600">·</span>
                <span>{editingStaff.outlet}</span>
              </div>
            )}

            {/* Live Score Breakdown */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">SOS Calibrasi (30%)</span>
                <span className="font-mono text-base font-bold text-stone-100 tabular-nums">
                  {displayCalibScore}%
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">Uji Kompetensi (30%)</span>
                <span className="font-mono text-base font-bold text-stone-100 tabular-nums">
                  {editingStaff.skorUji}%
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">Implementasi (40%)</span>
                <span className="font-mono text-base font-bold text-stone-100 tabular-nums">
                  {displayImplScore}%
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#12100e] border border-amber-700/60">
                <span className="text-[11px] text-stone-400 block">Total Nilai</span>
                <span className="font-mono text-base font-bold text-amber-400 tabular-nums">
                  {liveTotal}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Checklist SOS Calibrasi */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-200">
                    1. Checklist SOS Calibrasi ({calibChecks.length}/12)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCalibChecks(
                        calibChecks.length === SOS_CHAPTERS.length
                          ? []
                          : SOS_CHAPTERS.map((c) => c.bab)
                      )
                    }
                    className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                  >
                    {calibChecks.length === SOS_CHAPTERS.length ? 'Kosongkan' : 'Pilih Semua'}
                  </button>
                </div>
                <div className="border border-stone-800 rounded-lg divide-y divide-stone-800/70 bg-[#12100e]">
                  {SOS_CHAPTERS.map((ch) => {
                    const checked = calibChecks.includes(ch.bab);
                    return (
                      <button
                        key={`cal-${ch.bab}`}
                        type="button"
                        onClick={() => toggleCheck(calibChecks, setCalibChecks, ch.bab)}
                        className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-xs hover:bg-stone-900/60 cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        )}
                        <span className="font-mono text-amber-400">{ch.bab}</span>
                        <span className="text-stone-300 truncate">{ch.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Checklist Implementasi SOS */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-200">
                    2. Checklist Implementasi ({implChecks.length}/12)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setImplChecks(
                        implChecks.length === SOS_CHAPTERS.length
                          ? []
                          : SOS_CHAPTERS.map((c) => c.bab)
                      )
                    }
                    className="text-[11px] text-amber-400 hover:underline cursor-pointer"
                  >
                    {implChecks.length === SOS_CHAPTERS.length ? 'Kosongkan' : 'Pilih Semua'}
                  </button>
                </div>
                <div className="border border-stone-800 rounded-lg divide-y divide-stone-800/70 bg-[#12100e]">
                  {SOS_CHAPTERS.map((ch) => {
                    const checked = implChecks.includes(ch.bab);
                    return (
                      <button
                        key={`impl-${ch.bab}`}
                        type="button"
                        onClick={() => toggleCheck(implChecks, setImplChecks, ch.bab)}
                        className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-xs hover:bg-stone-900/60 cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                        )}
                        <span className="font-mono text-amber-400">{ch.bab}</span>
                        <span className="text-stone-300 truncate">{ch.title}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Remarks from Calibrasi SOS & Monitoring SOS */}
            {(editingStaff.calibRemarks.length > 0 ||
              editingStaff.implRemarks.length > 0 ||
              editingStaff.calibNote ||
              editingStaff.implNote) && (
              <div className="bg-[#12100e] border border-red-900/50 rounded-lg p-4 space-y-3">
                <p className="text-xs font-semibold text-red-400">
                  Temuan &amp; Remark Terlewat (X) dari Calibrasi SOS &amp; Monitoring SOS
                </p>

                {(editingStaff.calibRemarks.length > 0 || editingStaff.calibNote) && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-amber-400">
                      Calibrasi SOS ({editingStaff.calibRemarks.length} poin terlewat)
                    </p>
                    {editingStaff.calibRemarks.map((item) => (
                      <div key={`cr-${item.code}`} className="text-xs text-stone-200 pl-2">
                        <span className="font-mono text-red-400">
                          #{item.no} ({item.code})
                        </span>{' '}
                        <span className="font-medium">{item.label}</span>
                        <span className="text-stone-400"> — Remark: {item.remark}</span>
                      </div>
                    ))}
                    {editingStaff.calibNote && (
                      <p className="text-[11px] text-stone-400 pl-2">
                        Catatan Calibrasi: {editingStaff.calibNote}
                      </p>
                    )}
                  </div>
                )}

                {(editingStaff.implRemarks.length > 0 || editingStaff.implNote) && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-amber-400">
                      Monitoring SOS ({editingStaff.implRemarks.length} poin terlewat)
                    </p>
                    {editingStaff.implRemarks.map((item) => (
                      <div key={`ir-${item.code}`} className="text-xs text-stone-200 pl-2">
                        <span className="font-mono text-red-400">
                          #{item.no} ({item.code})
                        </span>{' '}
                        <span className="font-medium">{item.label}</span>
                        <span className="text-stone-400"> — Remark: {item.remark}</span>
                      </div>
                    ))}
                    {editingStaff.implNote && (
                      <p className="text-[11px] text-stone-400 pl-2">
                        Catatan Monitoring SOS: {editingStaff.implNote}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1.5">
                Catatan Observasi Regional Manager
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={evalNote}
                onChange={(e) => setEvalNote(e.target.value)}
                placeholder="Catatan singkat kalibrasi & implementasi di lantai restoran..."
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="px-4 py-2 text-xs text-stone-300 hover:text-stone-100 border border-stone-700 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Penilaian SOS'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
