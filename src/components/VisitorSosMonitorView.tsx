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
import { Check, CheckCircle2, ClipboardList, Eye, FileText, Pencil, RotateCcw, Search, UserPlus, X } from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SOS_CHAPTERS } from '../data/sosCurriculum';
import { ManPowerRecord, normalizeValidRole, OUTLETS, OutletName, STAFF_ROLES, StaffRole } from '../types';
import { MANPOWER_LOCAL_KEY } from './ManPowerPanel';

interface VisitorSosMonitorViewProps {
  mode?: 'visitor' | 'calibrasi';
  userUid: string | null;
  userDisplayName: string;
  isAdmin: boolean;
  defaultOutlet?: OutletName;
  onSignIn?: () => void;
}

interface LiveObservationDoc {
  id: string;
  observerUid: string;
  observerName: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  okSteps: string[];
  missSteps: string[];
  missRemarks: Record<string, string>;
  okCount: number;
  missCount: number;
  implScore: number;
  observedDate: string;
  note: string;
  updatedAtMs: number;
}

interface FlatSosStep {
  no: number;
  code: string;
  bab: string;
  babTitle: string;
  label: string;
}

const ALL_SOS_STEPS: FlatSosStep[] = (() => {
  const list: FlatSosStep[] = [];
  let counter = 1;
  SOS_CHAPTERS.forEach((ch) => {
    ch.items.forEach((item) => {
      list.push({
        no: counter++,
        code: item.code,
        bab: ch.bab,
        babTitle: ch.title,
        label: item.title,
      });
    });
  });
  return list;
})();

const makeSafeImplId = (uid: string, outlet: string, staffName: string) =>
  `${uid.slice(0, 16)}_${outlet}_${staffName}`
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120) || 'sos_live_obs';

const getLocalKey = (prefix: string, outlet: string, staffName: string) =>
  `${prefix}${outlet}_${staffName.trim()}`;

const getLocalStaffIndexKey = (prefix: string, outlet: string) => `${prefix}${outlet}`;

const decodeMissRemarks = (raw: unknown): Record<string, string> => {
  const map: Record<string, string> = {};
  if (!Array.isArray(raw)) return map;
  raw.forEach((entry) => {
    if (typeof entry !== 'string') return;
    const sep = entry.indexOf('|');
    if (sep <= 0) return;
    const code = entry.slice(0, sep).trim();
    const text = entry.slice(sep + 1).trim();
    if (code && text) map[code] = text;
  });
  return map;
};

const encodeMissRemarks = (map: Record<string, string>, missSteps: string[]): string[] =>
  missSteps
    .map((code) => {
      const r = (map[code] || '').trim().slice(0, 200);
      return r ? `${code}|${r}` : '';
    })
    .filter(Boolean)
    .slice(0, 42);

export const VisitorSosMonitorView: React.FC<VisitorSosMonitorViewProps> = ({
  mode = 'visitor',
  userUid,
  userDisplayName,
  isAdmin,
  defaultOutlet,
  onSignIn,
}) => {
  const isCalib = mode === 'calibrasi';
  const collectionName = isCalib ? 'sos_live_calibrations' : 'sos_live_implementations';
  const scoreKey = isCalib ? 'calibScore' : 'implScore';
  const localPrefix = isCalib ? 'sos_calib_live_' : 'sos_impl_live_';
  const localIndexPrefix = isCalib ? 'sos_calib_live_staff_' : 'sos_impl_live_staff_';

  const [outlet, setOutlet] = useState<OutletName>(defaultOutlet || 'SH Kemang');
  const [selectedStaff, setSelectedStaff] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<StaffRole>('Server');
  const [observedDate, setObservedDate] = useState<string>(() =>
    new Date().toISOString().split('T')[0]
  );

  // Quick inline add staff
  const [newStaffInput, setNewStaffInput] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<StaffRole>('Server');

  // Filter steps
  const [babFilter, setBabFilter] = useState<string>('ALL');
  const [stepSearch, setStepSearch] = useState<string>('');

  // Cloud live observations & known outlet staff from exam attempts
  const [cloudObservations, setCloudObservations] = useState<LiveObservationDoc[]>([]);
  const [knownStaffFromExams, setKnownStaffFromExams] = useState<
    { staffName: string; staffRole: StaffRole; outlet: OutletName }[]
  >([]);
  const [manpowerRoster, setManpowerRoster] = useState<ManPowerRecord[]>([]);

  // Local / active checklist state for immediate 0ms responsiveness
  const [okSteps, setOkSteps] = useState<string[]>([]);
  const [missSteps, setMissSteps] = useState<string[]>([]);
  const [missRemarks, setMissRemarks] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string>('');
  const [syncState, setSyncState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [finishBanner, setFinishBanner] = useState<string>('');

  // Mandatory remark modal when marking X (terlewat)
  const [pendingMissStep, setPendingMissStep] = useState<FlatSosStep | null>(null);
  const [pendingMissRemark, setPendingMissRemark] = useState<string>('');
  const [pendingMissError, setPendingMissError] = useState<string>('');

  // Local storage staff index when unauthenticated
  const [localStaffList, setLocalStaffList] = useState<
    { staffName: string; staffRole: StaffRole }[]
  >([]);

  useEffect(() => {
    if (defaultOutlet) {
      setOutlet(defaultOutlet);
    }
  }, [defaultOutlet]);

  // Subscribe to Firestore live observations when authenticated
  useEffect(() => {
    if (!userUid) {
      setCloudObservations([]);
      return;
    }

    const obsQuery = isAdmin
      ? query(
          collection(db, collectionName),
          orderBy('updatedAt', 'desc'),
          limit(100)
        )
      : query(
          collection(db, collectionName),
          where('observerUid', '==', userUid),
          limit(50)
        );

    const unsub = onSnapshot(
      obsQuery,
      (snap) => {
        const list: LiveObservationDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            const updatedAtMs = data.updatedAt?.toMillis ? data.updatedAt.toMillis() : 0;
            const fallbackDate = updatedAtMs
              ? new Date(updatedAtMs).toISOString().split('T')[0]
              : new Date().toISOString().split('T')[0];
            return {
              id: d.id,
              observerUid: data.observerUid,
              observerName: data.observerName || (isCalib ? 'Auditor' : 'Monitoring SOS'),
              staffName: data.staffName,
              staffRole: normalizeValidRole(data.staffRole),
              outlet: data.outlet,
              okSteps: data.okSteps || [],
              missSteps: data.missSteps || [],
              missRemarks: decodeMissRemarks(data.missRemarks),
              okCount: data.okCount || 0,
              missCount: data.missCount || 0,
              implScore: data[scoreKey] || 0,
              observedDate: data.observedDate || fallbackDate,
              note: data.note || '',
              updatedAtMs,
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setCloudObservations(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, collectionName);
      }
    );

    return unsub;
  }, [userUid, isAdmin, collectionName, scoreKey, isCalib]);

  // Subscribe to known staff names from exam_attempts
  useEffect(() => {
    if (!userUid) {
      setKnownStaffFromExams([]);
      return;
    }

    const attemptsQuery = isAdmin
      ? query(collection(db, 'exam_attempts'), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, 'exam_attempts'), where('userId', '==', userUid), limit(30));

    const unsub = onSnapshot(
      attemptsQuery,
      (snap) => {
        const list = snap.docs.map((d) => {
          const data = d.data();
          return {
            staffName: (data.staffName || '').trim(),
            staffRole: normalizeValidRole(data.staffRole),
            outlet: data.outlet as OutletName,
          };
        });
        setKnownStaffFromExams(list.filter((item) => item.staffName.length >= 2));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'exam_attempts');
      }
    );

    return unsub;
  }, [userUid, isAdmin]);

  // Subscribe to /manpower roster (or load localStorage fallback when signed out)
  useEffect(() => {
    if (!userUid) {
      try {
        const raw = localStorage.getItem(MANPOWER_LOCAL_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) {
          let changed = false;
          const cleaned = parsed.map((m) => {
            const norm = normalizeValidRole(m?.staffRole);
            if (m?.staffRole !== norm) changed = true;
            return { ...m, staffRole: norm };
          });
          if (changed) localStorage.setItem(MANPOWER_LOCAL_KEY, JSON.stringify(cleaned));
          setManpowerRoster(cleaned);
        } else {
          setManpowerRoster([]);
        }
      } catch {
        setManpowerRoster([]);
      }
      return;
    }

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
        setManpowerRoster(list.filter((m) => m.fullName.length >= 2));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'manpower');
      }
    );

    return unsub;
  }, [userUid]);

  // Load local staff list for the selected outlet when in local mode
  useEffect(() => {
    if (userUid) return;
    try {
      const raw = localStorage.getItem(getLocalStaffIndexKey(localIndexPrefix, outlet));
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        let changed = false;
        const cleaned = parsed.map((s) => {
          const norm = normalizeValidRole(s?.staffRole);
          if (s?.staffRole !== norm) changed = true;
          return { ...s, staffRole: norm };
        });
        if (changed) {
          localStorage.setItem(getLocalStaffIndexKey(localIndexPrefix, outlet), JSON.stringify(cleaned));
        }
        setLocalStaffList(cleaned);
      } else {
        setLocalStaffList([]);
      }
    } catch {
      setLocalStaffList([]);
    }
  }, [outlet, userUid, localIndexPrefix]);

  // Merge available staff for current outlet
  const outletStaffOptions = useMemo(() => {
    const map = new Map<string, { staffName: string; staffRole: StaffRole }>();

    cloudObservations
      .filter((o) => o.outlet === outlet)
      .forEach((o) => {
        const key = o.staffName.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, { staffName: o.staffName.trim(), staffRole: o.staffRole });
        }
      });

    knownStaffFromExams
      .filter((s) => s.outlet === outlet)
      .forEach((s) => {
        const key = s.staffName.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, { staffName: s.staffName.trim(), staffRole: s.staffRole });
        }
      });

    manpowerRoster
      .filter((m) => m.outlet === outlet)
      .forEach((m) => {
        const key = m.fullName.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, { staffName: m.fullName.trim(), staffRole: m.staffRole });
        }
      });

    if (!userUid) {
      localStaffList.forEach((s) => {
        const key = s.staffName.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, s);
        }
      });
    }

    return Array.from(map.values()).sort((a, b) => a.staffName.localeCompare(b.staffName));
  }, [cloudObservations, knownStaffFromExams, manpowerRoster, localStaffList, outlet, userUid]);

  // Auto-select first staff if current selection is empty or not in outlet
  useEffect(() => {
    if (outletStaffOptions.length === 0) {
      return;
    }
    const exists = outletStaffOptions.some(
      (s) => s.staffName.toLowerCase() === selectedStaff.trim().toLowerCase()
    );
    if (!selectedStaff || !exists) {
      setSelectedStaff(outletStaffOptions[0].staffName);
      setSelectedRole(outletStaffOptions[0].staffRole);
    }
  }, [outletStaffOptions, selectedStaff]);

  // Find active cloud observation for (outlet, selectedStaff)
  const activeCloudDoc = useMemo(() => {
    if (!selectedStaff.trim()) return null;
    const norm = selectedStaff.trim().toLowerCase();
    return (
      cloudObservations.find(
        (o) => o.outlet === outlet && o.staffName.trim().toLowerCase() === norm
      ) || null
    );
  }, [cloudObservations, outlet, selectedStaff]);

  // Sync checklist state whenever selectedStaff / outlet / activeCloudDoc changes
  useEffect(() => {
    if (!selectedStaff.trim()) {
      setOkSteps([]);
      setMissSteps([]);
      setMissRemarks({});
      setNote('');
      return;
    }

    if (userUid) {
      if (activeCloudDoc) {
        setOkSteps(activeCloudDoc.okSteps);
        setMissSteps(activeCloudDoc.missSteps);
        setMissRemarks(activeCloudDoc.missRemarks || {});
        setSelectedRole(activeCloudDoc.staffRole);
        setObservedDate(activeCloudDoc.observedDate || new Date().toISOString().split('T')[0]);
        setNote(activeCloudDoc.note || '');
      } else {
        setOkSteps([]);
        setMissSteps([]);
        setMissRemarks({});
        setNote('');
      }
      return;
    }

    try {
      const raw = localStorage.getItem(getLocalKey(localPrefix, outlet, selectedStaff));
      if (raw) {
        const parsed = JSON.parse(raw);
        setOkSteps(Array.isArray(parsed.okSteps) ? parsed.okSteps : []);
        setMissSteps(Array.isArray(parsed.missSteps) ? parsed.missSteps : []);
        setMissRemarks(
          parsed.missRemarks && typeof parsed.missRemarks === 'object' ? parsed.missRemarks : {}
        );
        setNote(typeof parsed.note === 'string' ? parsed.note : '');
        if (typeof parsed.observedDate === 'string' && parsed.observedDate) {
          setObservedDate(parsed.observedDate);
        }
        if (parsed.staffRole) setSelectedRole(normalizeValidRole(parsed.staffRole));
      } else {
        setOkSteps([]);
        setMissSteps([]);
        setMissRemarks({});
        setNote('');
      }
    } catch {
      setOkSteps([]);
      setMissSteps([]);
      setMissRemarks({});
      setNote('');
    }
  }, [outlet, selectedStaff, userUid, activeCloudDoc, localPrefix]);

  const persistLiveState = async (
    nextOk: string[],
    nextMiss: string[],
    nextRemarks: Record<string, string>,
    nextNote: string,
    targetStaff = selectedStaff,
    targetRole = selectedRole,
    targetDate = observedDate
  ) => {
    const cleanStaff = targetStaff.trim();
    if (cleanStaff.length < 2) return;

    const validRole = normalizeValidRole(targetRole);
    const nextOkCount = nextOk.length;
    const nextMissCount = nextMiss.length;
    const nextScore = Math.round((nextOkCount / ALL_SOS_STEPS.length) * 100);
    const cleanDate = (targetDate || new Date().toISOString().split('T')[0]).slice(0, 20);

    if (!userUid) {
      try {
        localStorage.setItem(
          getLocalKey(localPrefix, outlet, cleanStaff),
          JSON.stringify({
            staffName: cleanStaff,
            staffRole: validRole,
            outlet,
            okSteps: nextOk,
            missSteps: nextMiss,
            missRemarks: nextRemarks,
            observedDate: cleanDate,
            note: nextNote,
          })
        );
        const rawList = localStorage.getItem(getLocalStaffIndexKey(localIndexPrefix, outlet));
        const parsedList: { staffName: string; staffRole: StaffRole }[] = rawList
          ? JSON.parse(rawList)
          : [];
        const exists = parsedList.some(
          (s) => s.staffName.toLowerCase() === cleanStaff.toLowerCase()
        );
        if (!exists) {
          const updated = [...parsedList, { staffName: cleanStaff, staffRole: validRole }];
          localStorage.setItem(getLocalStaffIndexKey(localIndexPrefix, outlet), JSON.stringify(updated));
          setLocalStaffList(updated);
        }
        setSyncState('saved');
      } catch {
        // ignore storage quota failure
      }
      return;
    }

    setSyncState('saving');
    const docId =
      activeCloudDoc && isAdmin
        ? activeCloudDoc.id
        : makeSafeImplId(userUid, outlet, cleanStaff);
    const ref = doc(db, collectionName, docId);

    try {
      const existingSnap = await getDoc(ref);
      const createdAtVal = existingSnap.exists()
        ? existingSnap.data().createdAt
        : serverTimestamp();
      const observerUidVal = existingSnap.exists()
        ? existingSnap.data().observerUid
        : userUid;
      const observerNameVal = existingSnap.exists()
        ? existingSnap.data().observerName
        : (userDisplayName || (isCalib ? 'Auditor' : 'Monitoring SOS')).trim().slice(0, 100) ||
          'Monitoring SOS';

      await setDoc(ref, {
        observerUid: observerUidVal,
        observerName: observerNameVal,
        staffName: cleanStaff.slice(0, 100),
        staffRole: validRole,
        outlet,
        okSteps: nextOk.slice(0, 42),
        missSteps: nextMiss.slice(0, 42),
        missRemarks: encodeMissRemarks(nextRemarks, nextMiss),
        okCount: nextOkCount,
        missCount: nextMissCount,
        [scoreKey]: nextScore,
        observedDate: cleanDate,
        note: nextNote.trim().slice(0, 500),
        createdAt: createdAtVal,
        updatedAt: serverTimestamp(),
      });
      setSyncState('saved');
    } catch (error) {
      setSyncState('idle');
      handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${docId}`);
    }
  };

  const handleToggleStep = (step: FlatSosStep, targetStatus: 'ok' | 'miss') => {
    if (selectedStaff.trim().length < 2) return;

    if (targetStatus === 'ok') {
      // ✓ never asks for remark and clears any prior remark on this step
      let nextOk = [...okSteps];
      if (nextOk.includes(step.code)) {
        nextOk = nextOk.filter((c) => c !== step.code);
      } else {
        nextOk.push(step.code);
      }
      const nextMiss = missSteps.filter((c) => c !== step.code);
      const nextRemarks = { ...missRemarks };
      delete nextRemarks[step.code];

      setOkSteps(nextOk);
      setMissSteps(nextMiss);
      setMissRemarks(nextRemarks);
      persistLiveState(nextOk, nextMiss, nextRemarks, note);
      return;
    }

    // Clicking X: if already X, unset and clear remark; otherwise open mandatory Remark modal
    if (missSteps.includes(step.code)) {
      const nextMiss = missSteps.filter((c) => c !== step.code);
      const nextRemarks = { ...missRemarks };
      delete nextRemarks[step.code];
      setMissSteps(nextMiss);
      setMissRemarks(nextRemarks);
      persistLiveState(okSteps, nextMiss, nextRemarks, note);
      return;
    }

    setPendingMissStep(step);
    setPendingMissRemark(missRemarks[step.code] || '');
    setPendingMissError('');
  };

  const handleConfirmMissRemark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMissStep) return;
    const trimmed = pendingMissRemark.trim();
    if (trimmed.length < 2) {
      setPendingMissError('Remark wajib diisi minimal 2 karakter apabila langkah terlewat (X).');
      return;
    }

    const code = pendingMissStep.code;
    const nextMiss = missSteps.includes(code) ? [...missSteps] : [...missSteps, code];
    const nextOk = okSteps.filter((c) => c !== code);
    const nextRemarks = { ...missRemarks, [code]: trimmed.slice(0, 200) };

    setOkSteps(nextOk);
    setMissSteps(nextMiss);
    setMissRemarks(nextRemarks);
    setPendingMissStep(null);
    setPendingMissRemark('');
    setPendingMissError('');
    persistLiveState(nextOk, nextMiss, nextRemarks, note);
  };

  const handleEditMissRemark = (step: FlatSosStep) => {
    setPendingMissStep(step);
    setPendingMissRemark(missRemarks[step.code] || '');
    setPendingMissError('');
  };

  const handleFinishAndSend = async () => {
    if (selectedStaff.trim().length < 2) return;
    await persistLiveState(okSteps, missSteps, missRemarks, note);
    setFinishBanner(
      `${isCalib ? 'Calibrasi SOS' : 'Monitoring SOS'} untuk ${selectedStaff} (${observedDate}) — Nilai ${implScore}%, ${missCount} terlewat — tersimpan & terkirim ke Regional Manager.`
    );
  };

  const handleResetChecklist = () => {
    if (selectedStaff.trim().length < 2) return;
    setOkSteps([]);
    setMissSteps([]);
    setMissRemarks({});
    setNote('');
    setFinishBanner('');
    persistLiveState([], [], {}, '');
  };

  const handleAddOrSwitchStaff = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newStaffInput.trim();
    if (trimmed.length < 2) return;

    setSelectedStaff(trimmed);
    setSelectedRole(newStaffRole);
    setNewStaffInput('');
    setOkSteps([]);
    setMissSteps([]);
    setMissRemarks({});
    setNote('');
    persistLiveState([], [], {}, '', trimmed, newStaffRole);
  };

  const filteredSteps = useMemo(() => {
    const q = stepSearch.trim().toLowerCase();
    return ALL_SOS_STEPS.filter((step) => {
      if (babFilter !== 'ALL' && step.bab !== babFilter) return false;
      if (
        q &&
        !step.label.toLowerCase().includes(q) &&
        !step.babTitle.toLowerCase().includes(q) &&
        !step.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [babFilter, stepSearch]);

  const okCount = okSteps.length;
  const missCount = missSteps.length;
  const unassessedCount = ALL_SOS_STEPS.length - okCount - missCount;
  const implScore = Math.round((okCount / ALL_SOS_STEPS.length) * 100);
  const missedStepObjects = useMemo(
    () => ALL_SOS_STEPS.filter((s) => missSteps.includes(s.code)),
    [missSteps]
  );

  const handleExportPdf = () => {
    if (selectedStaff.trim().length < 2) return;
    const docPdf = new jsPDF({ orientation: 'portrait' });
    const titlePrefix = isCalib ? 'CALIBRASI SOS' : 'MONITORING SOS';
    docPdf.setFontSize(13);
    docPdf.text(`Justus Steakhouse — Laporan ${titlePrefix} (42 Langkah)`, 14, 15);
    docPdf.setFontSize(9);
    docPdf.text(
      `Staff: ${selectedStaff} (${selectedRole}) | Outlet: ${outlet} | Tanggal: ${observedDate}`,
      14,
      21
    );
    docPdf.text(
      `Sesuai (V): ${okCount}/42 | Terlewat (X): ${missCount}/42 | Skor: ${implScore}%`,
      14,
      27
    );

    autoTable(docPdf, {
      startY: 32,
      head: [['No', 'Kode', 'Bab', 'Langkah SOS', 'Status', 'Remark (Jika X)']],
      body: ALL_SOS_STEPS.map((s) => {
        const isOk = okSteps.includes(s.code);
        const isMiss = missSteps.includes(s.code);
        return [
          String(s.no),
          s.code,
          s.bab,
          s.label,
          isOk ? 'Sesuai (V)' : isMiss ? 'Terlewat (X)' : '-',
          isMiss ? missRemarks[s.code] || '-' : '-',
        ];
      }),
      styles: { fontSize: 7.5, cellPadding: 2 },
      headStyles: { fillColor: [180, 83, 9] },
      columnStyles: {
        0: { cellWidth: 10 },
        1: { cellWidth: 14 },
        2: { cellWidth: 12 },
        3: { cellWidth: 68 },
        4: { cellWidth: 24 },
      },
    });

    if (note.trim()) {
      const finalY = (docPdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 250;
      docPdf.setFontSize(8.5);
      docPdf.text(`Catatan: ${note.trim().slice(0, 200)}`, 14, Math.min(finalY + 8, 285));
    }

    const safeStaff = selectedStaff.trim().replace(/[^a-zA-Z0-9_-]+/g, '_');
    docPdf.save(`Justus_${titlePrefix}_${safeStaff}_${observedDate}.pdf`);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-stone-800 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-500">
            {isCalib ? <ClipboardList className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>
              {isCalib
                ? 'Input Calibrasi SOS · Nilai masuk ke ranking Best Employee Outlet'
                : 'Monitoring SOS · Pantau Implementasi SOS Live'}
            </span>
          </div>
          <h2 className="font-display text-3xl font-bold text-stone-100">
            {isCalib
              ? 'Input Calibrasi SOS'
              : 'MONITORING SOS — Pantau Implementasi SOS Live'}
          </h2>
          <p className="text-sm text-stone-400 max-w-2xl">
            Tandai setiap langkah pelayanan dengan <span className="text-emerald-400 font-semibold">✓</span> (sesuai standar) atau <span className="text-red-400 font-semibold">X</span> (terlewat, wajib isi remark). Skor dan remark langsung masuk ke Regional Manager.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!userUid && onSignIn ? (
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-stone-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Masuk Google untuk Sinkron Cloud Live
            </button>
          ) : (
            <span className="text-xs text-stone-400 font-mono">
              {syncState === 'saving'
                ? 'Menyimpan...'
                : syncState === 'saved'
                ? 'Tersimpan Live'
                : 'Siap Observasi Live'}
            </span>
          )}
        </div>
      </div>

      {/* Staff, Date & Outlet Selector + Quick Add */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 bg-[#181614] border border-stone-800 rounded-xl p-5">
        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-stone-400 mb-1.5">
            Tanggal
          </label>
          <input
            type="date"
            value={observedDate}
            onChange={(e) => {
              const nextDate = e.target.value;
              setObservedDate(nextDate);
              if (selectedStaff.trim().length >= 2) {
                persistLiveState(
                  okSteps,
                  missSteps,
                  missRemarks,
                  note,
                  selectedStaff,
                  selectedRole,
                  nextDate
                );
              }
            }}
            className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-xs font-medium text-stone-400 mb-1.5">
            Outlet Dipantau
          </label>
          <select
            value={outlet}
            onChange={(e) => {
              setOutlet(e.target.value as OutletName);
              setSelectedStaff('');
            }}
            className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          >
            {OUTLETS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-medium text-stone-400 mb-1.5">
            Pilih Staff ({outletStaffOptions.length} terdaftar)
          </label>
          <select
            value={selectedStaff}
            onChange={(e) => {
              const name = e.target.value;
              setSelectedStaff(name);
              const found = outletStaffOptions.find((s) => s.staffName === name);
              if (found) setSelectedRole(found.staffRole);
            }}
            disabled={outletStaffOptions.length === 0}
            className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
          >
            {outletStaffOptions.length === 0 ? (
              <option value="">Belum ada staff — tambahkan di kanan</option>
            ) : (
              outletStaffOptions.map((s) => (
                <option key={s.staffName} value={s.staffName}>
                  {s.staffName} ({s.staffRole})
                </option>
              ))
            )}
          </select>
        </div>

        <form onSubmit={handleAddOrSwitchStaff} className="lg:col-span-5">
          <label className="block text-xs font-medium text-stone-400 mb-1.5">
            Atau Pantau Staff Baru di {outlet}
          </label>
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <input
              type="text"
              minLength={2}
              maxLength={100}
              value={newStaffInput}
              onChange={(e) => setNewStaffInput(e.target.value)}
              placeholder="Nama staff..."
              className="flex-1 min-w-[130px] bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
            />
            <select
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value as StaffRole)}
              className="bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={newStaffInput.trim().length < 2}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Mulai</span>
            </button>
          </div>
        </form>
      </div>

      {selectedStaff.trim().length < 2 ? (
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm text-stone-200 font-medium">
            Pilih atau masukkan nama staff terlebih dahulu untuk memulai checklist SOS Live.
          </p>
          <p className="text-xs text-stone-400">
            Semua 42 langkah General Service Procedure (Bab A–L) siap dipantau per langkah.
          </p>
        </div>
      ) : (
        <>
          {/* Live KPI Strip */}
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
                <p className="text-xs text-stone-400">Staff Dipantau</p>
                <p className="text-base font-bold text-stone-100 mt-1 truncate">
                  {selectedStaff}
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  {selectedRole} · {outlet} · {observedDate}
                </p>
              </div>
              <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
                <p className="text-xs text-stone-400">Sesuai Standar (✓)</p>
                <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                  {okCount} <span className="text-sm text-stone-500">/ {ALL_SOS_STEPS.length}</span>
                </p>
              </div>
              <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
                <p className="text-xs text-stone-400">Terlewat (X)</p>
                <p className="font-mono text-2xl font-bold text-red-400 mt-1 tabular-nums">
                  {missCount} <span className="text-xs text-stone-500 font-sans">({unassessedCount} belum dinilai)</span>
                </p>
              </div>
              <div className="bg-[#181614] border border-amber-700/50 rounded-xl p-5">
                <p className="text-xs text-stone-400">
                  {isCalib ? 'Skor Calibrasi SOS Live' : 'Skor Implementasi Live'}
                </p>
                <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
                  {implScore}%
                </p>
              </div>
            </div>

            {/* Dual-color live progress bar */}
            <div className="h-2 w-full bg-stone-900 rounded-full overflow-hidden flex border border-stone-800">
              <div
                className="bg-emerald-500 transition-all duration-200"
                style={{ width: `${(okCount / ALL_SOS_STEPS.length) * 100}%` }}
              />
              <div
                className="bg-red-500 transition-all duration-200"
                style={{ width: `${(missCount / ALL_SOS_STEPS.length) * 100}%` }}
              />
            </div>
          </div>

          {/* Step Filters, PDF Export & Reset */}
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={stepSearch}
                  onChange={(e) => setStepSearch(e.target.value)}
                  placeholder="Cari langkah SOS..."
                  className="bg-[#12100e] border border-stone-700 rounded-lg pl-9 pr-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 w-56"
                />
              </div>

              <select
                value={babFilter}
                onChange={(e) => setBabFilter(e.target.value)}
                className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="ALL">Semua Bab (A–L · 42 Langkah)</option>
                {SOS_CHAPTERS.map((ch) => (
                  <option key={ch.bab} value={ch.bab}>
                    Bab {ch.bab} — {ch.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleFinishAndSend}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Selesai &amp; Kirim ke Regional Manager</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 text-xs text-stone-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-red-400" />
                <span>Laporan PDF</span>
              </button>
              <button
                type="button"
                onClick={handleResetChecklist}
                className="inline-flex items-center gap-1.5 px-3 py-2 border border-stone-700 hover:border-red-500 text-xs text-stone-300 hover:text-red-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Checklist</span>
              </button>
            </div>
          </div>

          {finishBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-700/70 text-xs text-emerald-200 flex items-center justify-between gap-3">
              <span>{finishBanner}</span>
              <button
                type="button"
                onClick={() => setFinishBanner('')}
                className="text-emerald-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 42-Step Live Checklist Table */}
          <div className="bg-[#181614] border border-stone-800 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-800 text-xs text-stone-400">
                  <th className="py-3 px-4 font-medium w-14">No</th>
                  <th className="py-3 px-4 font-medium w-20">Kode</th>
                  <th className="py-3 px-4 font-medium">Langkah SOS &amp; Bab</th>
                  <th className="py-3 px-4 font-medium w-32">Status</th>
                  <th className="py-3 px-4 font-medium text-right w-44">Checklist Live</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-xs">
                {filteredSteps.map((step) => {
                  const isOk = okSteps.includes(step.code);
                  const isMiss = missSteps.includes(step.code);
                  return (
                    <tr
                      key={step.code}
                      className={`transition-colors ${
                        isOk
                          ? 'bg-emerald-950/20'
                          : isMiss
                          ? 'bg-red-950/20'
                          : 'hover:bg-stone-900/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-mono tabular-nums text-stone-400">
                        {step.no}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-amber-400">
                        {step.code}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-stone-100">{step.label}</div>
                        <div className="text-[11px] text-stone-500">
                          Bab {step.bab} · {step.babTitle}
                        </div>
                        {isMiss && missRemarks[step.code] && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-red-300 mt-1">
                            <span>Remark: {missRemarks[step.code]}</span>
                            <button
                              type="button"
                              onClick={() => handleEditMissRemark(step)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 rounded cursor-pointer"
                            >
                              <Pencil className="w-2.5 h-2.5" />
                              <span>Edit</span>
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-semibold">
                        {isOk ? (
                          <span className="text-emerald-400">✓ Sesuai</span>
                        ) : isMiss ? (
                          <span className="text-red-400">X Terlewat</span>
                        ) : (
                          <span className="text-stone-500 font-normal">Belum Dinilai</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleToggleStep(step, 'ok')}
                            aria-label={`Tandai ${step.label} sesuai`}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                              isOk
                                ? 'bg-emerald-600 text-stone-950'
                                : 'bg-[#12100e] border border-stone-700 text-stone-300 hover:border-emerald-500 hover:text-emerald-400'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>✓</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStep(step, 'miss')}
                            aria-label={`Tandai ${step.label} terlewat`}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                              isMiss
                                ? 'bg-red-600 text-white'
                                : 'bg-[#12100e] border border-stone-700 text-stone-300 hover:border-red-500 hover:text-red-400'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>X</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Notes & Missed Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-stone-100">
                {isCalib ? 'Catatan Calibrasi SOS' : 'Catatan Lapangan Monitoring SOS'}
              </h3>
              <textarea
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => persistLiveState(okSteps, missSteps, missRemarks, note)}
                placeholder="Tambahkan catatan singkat saat observasi live (otomatis tersimpan)..."
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              />
              <button
                type="button"
                onClick={() => persistLiveState(okSteps, missSteps, missRemarks, note)}
                className="px-4 py-2 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Simpan Catatan Live
              </button>
            </div>

            <div className="lg:col-span-6 bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-stone-100">
                Daftar Pointer SOS Terlewat ({missedStepObjects.length})
              </h3>
              {missedStepObjects.length === 0 ? (
                <p className="text-xs text-stone-400">
                  Belum ada langkah yang ditandai X (terlewat) pada sesi observasi ini.
                </p>
              ) : (
                <ul className="space-y-2 max-h-48 overflow-y-auto text-xs">
                  {missedStepObjects.map((m) => (
                    <li key={m.code} className="text-red-300 space-y-0.5">
                      <div className="flex items-start gap-2">
                        <span className="font-mono text-red-400 shrink-0">
                          #{m.no} ({m.code})
                        </span>
                        <span>
                          {m.label} <span className="text-stone-500">· Bab {m.bab}</span>
                        </span>
                      </div>
                      {missRemarks[m.code] && (
                        <div className="text-[11px] text-stone-300 pl-6">
                          Remark: {missRemarks[m.code]}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}

      {/* Mandatory Remark Modal only when marking X (Terlewat) */}
      {pendingMissStep && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleConfirmMissRemark}
            className="bg-[#181614] border border-red-800/70 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-800 pb-3">
              <div>
                <p className="text-xs font-semibold text-red-400">
                  POINT {pendingMissStep.no} ({pendingMissStep.code}) TERLEWAT
                </p>
                <h3 className="font-display text-lg font-bold text-stone-100 mt-0.5">
                  {pendingMissStep.label}
                </h3>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  Bab {pendingMissStep.bab} · {pendingMissStep.babTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingMissStep(null);
                  setPendingMissError('');
                }}
                className="text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-200 mb-1.5">
                Remark Wajib (Alasan / Temuan Terlewat)
              </label>
              <textarea
                rows={3}
                autoFocus
                required
                maxLength={200}
                value={pendingMissRemark}
                onChange={(e) => {
                  setPendingMissRemark(e.target.value);
                  if (pendingMissError) setPendingMissError('');
                }}
                placeholder="Contoh: Lupa menawarkan dessert setelah clear up meja 4..."
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-red-500"
              />
              {pendingMissError && (
                <p className="text-xs text-red-400 mt-1">{pendingMissError}</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => {
                  setPendingMissStep(null);
                  setPendingMissError('');
                }}
                className="px-4 py-2 text-xs text-stone-300 hover:text-stone-100 border border-stone-700 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white font-semibold text-xs rounded-lg cursor-pointer"
              >
                Simpan X &amp; Remark
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
