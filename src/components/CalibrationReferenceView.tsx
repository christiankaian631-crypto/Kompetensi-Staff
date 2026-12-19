import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Award, Building2, CheckCircle2, ClipboardCheck, ShieldAlert, Trophy, Users } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SOS_CHAPTERS } from '../data/sosCurriculum';
import {
  ExamAttempt,
  ManPowerRecord,
  normalizeValidRole,
  OUTLETS,
  OutletName,
  StaffRole,
} from '../types';
import { MANPOWER_LOCAL_KEY } from './ManPowerPanel';

interface CalibrationReferenceViewProps {
  userUid: string | null;
  authReady: boolean;
  isAdmin: boolean;
  onStartExam: () => void;
  onSignIn: () => void;
}

interface BestEvalDoc {
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  calibChecks: string[];
  implChecks: string[];
  calibScore: number;
  implScore: number;
}

interface BestLiveDoc {
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  okCount: number;
  score: number;
  updatedAtMs: number;
}

export interface BestEmployeeCandidate {
  key: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  skorCalib: number;
  skorUji: number;
  skorImpl: number;
  total: number;
  calibOkCount: number | null;
  implOkCount: number | null;
  statusLabel: 'EXCELLENT' | 'LULUS' | 'PERBAIKAN' | 'BELUM DINILAI';
}

const TOTAL_SOS_STEPS = SOS_CHAPTERS.reduce((sum, ch) => sum + ch.items.length, 0) || 42;
const PRIMARY_OUTLETS: OutletName[] = ['SH Kemang', 'SH Cipete', 'SH Lebak Bulus', 'SH SMB'];

export const CalibrationReferenceView: React.FC<CalibrationReferenceViewProps> = ({
  userUid,
  authReady,
  isAdmin,
  onStartExam,
  onSignIn,
}) => {
  const [showAllOutlets, setShowAllOutlets] = useState(false);
  const [manpowerList, setManpowerList] = useState<ManPowerRecord[]>([]);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [evaluations, setEvaluations] = useState<BestEvalDoc[]>([]);
  const [liveCalibs, setLiveCalibs] = useState<BestLiveDoc[]>([]);
  const [liveImpls, setLiveImpls] = useState<BestLiveDoc[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (!authReady) return;

    if (!userUid) {
      // Offline / signed-out preview mode: read from localStorage only (zero Firestore calls)
      try {
        const rawMp = localStorage.getItem(MANPOWER_LOCAL_KEY);
        const parsedMp = rawMp ? JSON.parse(rawMp) : [];
        const localMp: ManPowerRecord[] = Array.isArray(parsedMp)
          ? parsedMp
              .map((m) => ({
                id: String(m?.id || m?.fullName || ''),
                fullName: String(m?.fullName || '').trim(),
                staffRole: normalizeValidRole(m?.staffRole),
                outlet: (m?.outlet || 'SH Kemang') as OutletName,
                isActive: true,
                createdBy: 'local',
              }))
              .filter((m) => m.fullName.length >= 2)
          : [];
        setManpowerList(localMp);

        const readLocalLive = (prefix: string): BestLiveDoc[] => {
          const collected: BestLiveDoc[] = [];
          OUTLETS.forEach((out) => {
            try {
              const rawIdx = localStorage.getItem(`${prefix}${out}`);
              const idxList = rawIdx ? JSON.parse(rawIdx) : [];
              if (!Array.isArray(idxList)) return;
              idxList.forEach((entry) => {
                const staffName = String(entry?.staffName || '').trim();
                if (staffName.length < 2) return;
                const detailRaw = localStorage.getItem(`${prefix}${out}_${staffName}`);
                if (!detailRaw) return;
                const detail = JSON.parse(detailRaw);
                const okArr = Array.isArray(detail?.okSteps) ? detail.okSteps : [];
                const okCount = okArr.length;
                const score = Math.round((okCount / TOTAL_SOS_STEPS) * 100);
                collected.push({
                  staffName,
                  staffRole: normalizeValidRole(detail?.staffRole || entry?.staffRole),
                  outlet: out,
                  okCount,
                  score,
                  updatedAtMs: 0,
                });
              });
            } catch {
              // ignore malformed local cache
            }
          });
          return collected;
        };

        setLiveCalibs(readLocalLive('sos_calib_live_'));
        setLiveImpls(readLocalLive('sos_impl_live_'));
      } catch {
        setManpowerList([]);
        setLiveCalibs([]);
        setLiveImpls([]);
      }
      setAttempts([]);
      setEvaluations([]);
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: Array<() => void> = [];

    // 1. Active Man Power (accessible to all verified users)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'manpower'), where('isActive', '==', true), limit(150)),
        (snap) => {
          const list: ManPowerRecord[] = snap.docs
            .map((d) => {
              const data = d.data();
              return {
                id: d.id,
                fullName: String(data.fullName || '').trim(),
                staffRole: normalizeValidRole(data.staffRole),
                outlet: (data.outlet || 'SH Kemang') as OutletName,
                isActive: Boolean(data.isActive),
                createdBy: String(data.createdBy || ''),
              };
            })
            .filter((m) => m.fullName.length >= 2);
          setManpowerList(list);
          setLoadingData(false);
        },
        (error) => {
          setLoadingData(false);
          handleFirestoreError(error, OperationType.LIST, 'manpower');
        }
      )
    );

    // 2. Exam Attempts (all for admin, own attempts for regular staff)
    const attemptsQuery = isAdmin
      ? query(collection(db, 'exam_attempts'), orderBy('createdAt', 'desc'), limit(150))
      : query(collection(db, 'exam_attempts'), where('userId', '==', userUid), limit(50));

    unsubs.push(
      onSnapshot(
        attemptsQuery,
        (snap) => {
          const list: ExamAttempt[] = snap.docs.map((d) => {
            const data = d.data();
            const createdAtMs = data.createdAt?.toMillis ? data.createdAt.toMillis() : 0;
            return {
              id: d.id,
              userId: data.userId,
              staffName: String(data.staffName || '').trim(),
              staffRole: normalizeValidRole(data.staffRole),
              outlet: data.outlet as OutletName,
              examCategory: data.examCategory,
              platCalibrasiScore: Number(data.platCalibrasiScore || 0),
              productionsScore: Number(data.productionsScore || 0),
              calibrationSimScore: Number(data.calibrationSimScore || 0),
              totalScore: Number(data.totalScore || 0),
              correctCount: Number(data.correctCount || 0),
              totalQuestions: Number(data.totalQuestions || 0),
              durationSeconds: Number(data.durationSeconds || 0),
              status: data.status,
              reviewStatus: data.reviewStatus,
              wrongTopics: Array.isArray(data.wrongTopics) ? data.wrongTopics : [],
              examDate: data.examDate || '',
              createdAtMs,
              createdAt: data.createdAt || null,
            };
          });
          list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
          setAttempts(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'exam_attempts');
        }
      )
    );

    // 3. Live Calibrations (all for admin, observer's own for regular staff)
    const liveCalibQuery = isAdmin
      ? query(collection(db, 'sos_live_calibrations'), orderBy('updatedAt', 'desc'), limit(150))
      : query(
          collection(db, 'sos_live_calibrations'),
          where('observerUid', '==', userUid),
          limit(100)
        );

    unsubs.push(
      onSnapshot(
        liveCalibQuery,
        (snap) => {
          const list: BestLiveDoc[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              staffName: String(data.staffName || '').trim(),
              staffRole: normalizeValidRole(data.staffRole),
              outlet: (data.outlet || 'SH Kemang') as OutletName,
              okCount: Number(data.okCount || 0),
              score: Number(data.calibScore || 0),
              updatedAtMs: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : 0,
            };
          });
          list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
          setLiveCalibs(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'sos_live_calibrations');
        }
      )
    );

    // 4. Live Implementations (all for admin, observer's own for regular staff)
    const liveImplQuery = isAdmin
      ? query(collection(db, 'sos_live_implementations'), orderBy('updatedAt', 'desc'), limit(150))
      : query(
          collection(db, 'sos_live_implementations'),
          where('observerUid', '==', userUid),
          limit(100)
        );

    unsubs.push(
      onSnapshot(
        liveImplQuery,
        (snap) => {
          const list: BestLiveDoc[] = snap.docs.map((d) => {
            const data = d.data();
            return {
              staffName: String(data.staffName || '').trim(),
              staffRole: normalizeValidRole(data.staffRole),
              outlet: (data.outlet || 'SH Kemang') as OutletName,
              okCount: Number(data.okCount || 0),
              score: Number(data.implScore || 0),
              updatedAtMs: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : 0,
            };
          });
          list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
          setLiveImpls(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'sos_live_implementations');
        }
      )
    );

    // 5. Manager SOS Evaluations (Admin-only collection per security rules)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'sos_evaluations'), orderBy('updatedAt', 'desc'), limit(100)),
          (snap) => {
            const list: BestEvalDoc[] = snap.docs.map((d) => {
              const data = d.data();
              return {
                staffName: String(data.staffName || '').trim(),
                staffRole: normalizeValidRole(data.staffRole),
                outlet: (data.outlet || 'SH Kemang') as OutletName,
                calibChecks: Array.isArray(data.calibChecks) ? data.calibChecks : [],
                implChecks: Array.isArray(data.implChecks) ? data.implChecks : [],
                calibScore: Number(data.calibScore || 0),
                implScore: Number(data.implScore || 0),
              };
            });
            setEvaluations(list);
          },
          (error) => {
            handleFirestoreError(error, OperationType.LIST, 'sos_evaluations');
          }
        )
      );
    } else {
      setEvaluations([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, userUid, isAdmin]);

  // Combine scores using identical weighting as Regional Manager panel:
  // Total = round(Calibrasi 30% + Uji Kompetensi 30% + Monitoring SOS 40%)
  const rankedByOutlet = useMemo(() => {
    const staffMap = new Map<
      string,
      {
        staffName: string;
        staffRole: StaffRole;
        outlet: OutletName;
        skorUji: number;
      }
    >();

    attempts.forEach((a) => {
      if (!a.staffName) return;
      const key = `${a.outlet}::${a.staffName.trim().toLowerCase()}`;
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: a.staffName.trim(),
          staffRole: normalizeValidRole(a.staffRole),
          outlet: a.outlet,
          skorUji: a.totalScore,
        });
      }
    });

    const evalMap = new Map<string, BestEvalDoc>();
    evaluations.forEach((ev) => {
      if (!ev.staffName) return;
      const key = `${ev.outlet}::${ev.staffName.trim().toLowerCase()}`;
      evalMap.set(key, ev);
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: ev.staffName.trim(),
          staffRole: normalizeValidRole(ev.staffRole),
          outlet: ev.outlet,
          skorUji: 0,
        });
      }
    });

    const liveCalibMap = new Map<string, BestLiveDoc>();
    liveCalibs.forEach((lc) => {
      if (!lc.staffName) return;
      const key = `${lc.outlet}::${lc.staffName.trim().toLowerCase()}`;
      if (!liveCalibMap.has(key)) {
        liveCalibMap.set(key, lc);
      }
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: lc.staffName.trim(),
          staffRole: normalizeValidRole(lc.staffRole),
          outlet: lc.outlet,
          skorUji: 0,
        });
      }
    });

    const liveImplMap = new Map<string, BestLiveDoc>();
    liveImpls.forEach((lv) => {
      if (!lv.staffName) return;
      const key = `${lv.outlet}::${lv.staffName.trim().toLowerCase()}`;
      if (!liveImplMap.has(key)) {
        liveImplMap.set(key, lv);
      }
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: lv.staffName.trim(),
          staffRole: normalizeValidRole(lv.staffRole),
          outlet: lv.outlet,
          skorUji: 0,
        });
      }
    });

    manpowerList.forEach((mp) => {
      const key = `${mp.outlet}::${mp.fullName.trim().toLowerCase()}`;
      if (!staffMap.has(key)) {
        staffMap.set(key, {
          staffName: mp.fullName.trim(),
          staffRole: normalizeValidRole(mp.staffRole),
          outlet: mp.outlet,
          skorUji: 0,
        });
      }
    });

    const perOutlet = new Map<OutletName, BestEmployeeCandidate[]>();
    OUTLETS.forEach((out) => perOutlet.set(out, []));

    staffMap.forEach((info, key) => {
      const ev = evalMap.get(key);
      const lc = liveCalibMap.get(key);
      const lv = liveImplMap.get(key);

      const hasManualCalib = Boolean(ev && ev.calibChecks.length > 0);
      const skorCalib = hasManualCalib && ev ? ev.calibScore : lc ? lc.score : 0;

      const hasManualImpl = Boolean(ev && ev.implChecks.length > 0);
      const skorImpl = hasManualImpl && ev ? ev.implScore : lv ? lv.score : 0;

      const skorUji = info.skorUji;
      const total = Math.round(skorCalib * 0.3 + skorUji * 0.3 + skorImpl * 0.4);

      let statusLabel: BestEmployeeCandidate['statusLabel'] = 'BELUM DINILAI';
      if (total >= 85) statusLabel = 'EXCELLENT';
      else if (total >= 70) statusLabel = 'LULUS';
      else if (total > 0) statusLabel = 'PERBAIKAN';

      const list = perOutlet.get(info.outlet) || [];
      list.push({
        key,
        staffName: info.staffName,
        staffRole: info.staffRole,
        outlet: info.outlet,
        skorCalib,
        skorUji,
        skorImpl,
        total,
        calibOkCount: lc ? lc.okCount : null,
        implOkCount: lv ? lv.okCount : null,
        statusLabel,
      });
      perOutlet.set(info.outlet, list);
    });

    perOutlet.forEach((list, out) => {
      list.sort(
        (a, b) =>
          b.total - a.total ||
          b.skorImpl - a.skorImpl ||
          b.skorUji - a.skorUji ||
          b.skorCalib - a.skorCalib ||
          a.staffName.localeCompare(b.staffName)
      );
      perOutlet.set(out, list);
    });

    return perOutlet;
  }, [attempts, evaluations, liveCalibs, liveImpls, manpowerList]);

  const displayedOutlets = useMemo(() => {
    if (showAllOutlets) return OUTLETS;
    // Always display the 4 core outlets, plus any secondary outlet that already has scored candidates
    const extraWithScores = OUTLETS.filter(
      (out) =>
        !PRIMARY_OUTLETS.includes(out) &&
        (rankedByOutlet.get(out)?.some((c) => c.total > 0) || false)
    );
    return [...PRIMARY_OUTLETS, ...extraWithScores];
  }, [showAllOutlets, rankedByOutlet]);

  const totalWinnersCount = useMemo(
    () =>
      displayedOutlets.filter((out) => {
        const top = rankedByOutlet.get(out)?.[0];
        return Boolean(top && top.total > 0);
      }).length,
    [displayedOutlets, rankedByOutlet]
  );

  return (
    <div className="space-y-8">
      {/* Banner Foto Tema Server Wanita Cantik & Rapi */}
      <div className="overflow-hidden rounded-[14px] border border-stone-800 bg-stone-900">
        <img
          src="/src/assets/images/server_wanita_steakhouse_1796827389200.jpg"
          alt="Standar penampilan dan keramahan server Justus Steakhouse"
          referrerPolicy="no-referrer"
          className="w-full max-h-[220px] object-cover object-[center_20%]"
        />
      </div>

      {/* Section Header & Toggle */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-800 pb-5">
          <div>
            <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
              Standar Apresiasi Performa · Nilai Tertinggi per Outlet
            </p>
            <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
              Best Employee Outlet
            </h2>
            <p className="text-sm text-stone-400 mt-1 max-w-2xl">
              Staff dengan nilai tertinggi di masing-masing outlet berdasarkan bobot Calibrasi SOS (30%), Uji Kompetensi (30%), dan Monitoring SOS (40%).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-[#181614] border border-stone-800 rounded-lg">
              <button
                type="button"
                onClick={() => setShowAllOutlets(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  !showAllOutlets
                    ? 'bg-amber-600 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-stone-100'
                }`}
              >
                4 Outlet Utama
              </button>
              <button
                type="button"
                onClick={() => setShowAllOutlets(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  showAllOutlets
                    ? 'bg-amber-600 text-stone-950 font-semibold'
                    : 'text-stone-400 hover:text-stone-100'
                }`}
              >
                Semua Outlet ({OUTLETS.length})
              </button>
            </div>
          </div>
        </div>

        {/* Auth context banner when signed out or non-admin */}
        {!userUid && (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="text-xs text-stone-300 leading-relaxed">
                <span className="font-semibold text-stone-100">Mode Penyimpanan Lokal.</span>{' '}
                Data menampilkan daftar Man Power dan draft Calibrasi/Monitoring dari perangkat ini. Masuk dengan akun Google untuk memuat peringkat resmi seluruh outlet dari server.
              </div>
            </div>
            <button
              type="button"
              onClick={onSignIn}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk Akun Staff
            </button>
          </div>
        )}

        {userUid && !isAdmin && (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex items-start gap-3">
            <Users className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-xs text-stone-300 leading-relaxed">
              Menampilkan daftar Man Power outlet beserta hasil Uji Kompetensi dan observasi SOS yang tercatat melalui akun Anda. Rekap penuh lintas seluruh evaluator tersedia di akun Regional Manager.
            </p>
          </div>
        )}

        {/* Quick Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4">
            <p className="text-xs text-stone-400">Outlet Ditampilkan</p>
            <p className="font-mono text-2xl font-bold text-stone-100 tabular-nums mt-1">
              {displayedOutlets.length}
            </p>
          </div>
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4">
            <p className="text-xs text-stone-400">Outlet Memiliki Kandidat</p>
            <p className="font-mono text-2xl font-bold text-amber-400 tabular-nums mt-1">
              {totalWinnersCount}
            </p>
          </div>
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4">
            <p className="text-xs text-stone-400">Total Staff Terdaftar</p>
            <p className="font-mono text-2xl font-bold text-stone-100 tabular-nums mt-1">
              {Array.from(rankedByOutlet.values()).reduce((sum, arr) => sum + arr.length, 0)}
            </p>
          </div>
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-col justify-between">
            <p className="text-xs text-stone-400">Target Predikat</p>
            <p className="font-mono text-sm font-semibold text-emerald-400 tabular-nums mt-1">
              EXCELLENT ≥ 85%
            </p>
          </div>
        </div>

        {/* Outlet Best Employee Grid */}
        {loadingData ? (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-12 text-center text-sm text-stone-400">
            Menghitung peringkat Best Employee per outlet...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {displayedOutlets.map((outletName) => {
              const candidates = rankedByOutlet.get(outletName) || [];
              const scoredCandidates = candidates.filter((c) => c.total > 0);
              const winner = scoredCandidates[0] || null;
              const fallbackStaff = !winner && candidates.length > 0 ? candidates[0] : null;

              return (
                <div
                  key={outletName}
                  className="bg-[#181614] border border-stone-800 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  {/* Outlet Top Bar */}
                  <div className="px-6 py-4 bg-[#141210] border-b border-stone-800 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Building2 className="w-4 h-4 text-amber-500 shrink-0" />
                      <h3 className="font-display text-lg font-bold text-stone-100">
                        {outletName}
                      </h3>
                    </div>
                    <span className="font-mono text-xs text-stone-400 tabular-nums">
                      {candidates.length} staff terdata
                    </span>
                  </div>

                  {/* Winner Spotlight or Empty State */}
                  <div className="p-6 space-y-5 flex-1">
                    {winner ? (
                      <>
                        <div className="bg-[#12100e] border border-amber-600/40 rounded-xl p-5 space-y-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-400">
                                <Trophy className="w-3.5 h-3.5" />
                                <span>Best Employee · Nilai Tertinggi</span>
                              </div>
                              <p className="font-display text-2xl font-bold text-stone-100 leading-tight">
                                {winner.staffName}
                              </p>
                              <p className="text-xs text-stone-400">{winner.staffRole}</p>
                            </div>

                            <div className="text-right shrink-0">
                              <p className="font-mono text-3xl font-bold text-amber-400 tabular-nums leading-none">
                                {winner.total}%
                              </p>
                              <p
                                className={`text-[11px] font-semibold mt-1.5 ${
                                  winner.statusLabel === 'EXCELLENT'
                                    ? 'text-emerald-400'
                                    : winner.statusLabel === 'LULUS'
                                      ? 'text-amber-400'
                                      : 'text-red-400'
                                }`}
                              >
                                {winner.statusLabel}
                              </p>
                            </div>
                          </div>

                          {/* Weighted Score Breakdown */}
                          <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-stone-800/80">
                            <div className="bg-[#181614] border border-stone-800/80 rounded-lg p-2.5">
                              <p className="text-[11px] text-stone-400">Calibrasi (30%)</p>
                              <p className="font-mono text-sm font-semibold text-stone-100 tabular-nums mt-0.5">
                                {winner.skorCalib}%
                              </p>
                              {winner.calibOkCount !== null && (
                                <p className="font-mono text-[10px] text-stone-500 tabular-nums">
                                  {winner.calibOkCount}/{TOTAL_SOS_STEPS} ✓
                                </p>
                              )}
                            </div>
                            <div className="bg-[#181614] border border-stone-800/80 rounded-lg p-2.5">
                              <p className="text-[11px] text-stone-400">Uji Komp. (30%)</p>
                              <p className="font-mono text-sm font-semibold text-stone-100 tabular-nums mt-0.5">
                                {winner.skorUji}%
                              </p>
                            </div>
                            <div className="bg-[#181614] border border-stone-800/80 rounded-lg p-2.5">
                              <p className="text-[11px] text-stone-400">Monitoring (40%)</p>
                              <p className="font-mono text-sm font-semibold text-stone-100 tabular-nums mt-0.5">
                                {winner.skorImpl}%
                              </p>
                              {winner.implOkCount !== null && (
                                <p className="font-mono text-[10px] text-stone-500 tabular-nums">
                                  {winner.implOkCount}/{TOTAL_SOS_STEPS} ✓
                                </p>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Outlet Top 5 Leaderboard */}
                        {candidates.length > 1 && (
                          <div className="space-y-2">
                            <p className="text-xs font-medium text-stone-400">
                              Peringkat Outlet ({Math.min(candidates.length, 5)} Teratas)
                            </p>
                            <div className="overflow-x-auto border border-stone-800 rounded-lg">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                  <tr className="bg-[#141210] border-b border-stone-800 text-stone-400">
                                    <th className="py-2 px-3 font-medium">#</th>
                                    <th className="py-2 px-3 font-medium">Nama</th>
                                    <th className="py-2 px-3 font-medium">Jabatan</th>
                                    <th className="py-2 px-2 text-right font-medium">Calib</th>
                                    <th className="py-2 px-2 text-right font-medium">Uji</th>
                                    <th className="py-2 px-2 text-right font-medium">Mon</th>
                                    <th className="py-2 px-3 text-right font-medium">Total</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-stone-800/70">
                                  {candidates.slice(0, 5).map((item, idx) => (
                                    <tr
                                      key={item.key}
                                      className={
                                        idx === 0
                                          ? 'bg-amber-950/20 text-stone-100'
                                          : 'hover:bg-stone-900/40 text-stone-300'
                                      }
                                    >
                                      <td className="py-2 px-3 font-mono tabular-nums text-amber-400 font-semibold">
                                        {idx + 1}
                                      </td>
                                      <td className="py-2 px-3 font-medium text-stone-100">
                                        {item.staffName}
                                      </td>
                                      <td className="py-2 px-3 text-stone-400 whitespace-nowrap">
                                        {item.staffRole}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                                        {item.skorCalib}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                                        {item.skorUji}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                                        {item.skorImpl}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono font-bold tabular-nums text-amber-400">
                                        {item.total}%
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="bg-[#12100e] border border-dashed border-stone-800 rounded-xl p-6 text-center space-y-3">
                        <Award className="w-8 h-8 text-stone-600 mx-auto" />
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-stone-200">
                            {fallbackStaff
                              ? `${candidates.length} staff terdaftar — belum ada skor penilaian`
                              : 'Belum ada data penilaian di outlet ini'}
                          </p>
                          <p className="text-xs text-stone-400 max-w-sm mx-auto">
                            Lakukan Calibrasi SOS, Uji Kompetensi, atau Monitoring SOS untuk menampilkan Best Employee {outletName}.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={onStartExam}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                        >
                          <ClipboardCheck className="w-3.5 h-3.5" />
                          <span>Mulai Uji Kompetensi</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Bottom Action Footnote */}
      <section className="bg-[#181614] border border-stone-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs text-stone-300">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            Skor diperbarui secara real-time saat staff menyelesaikan Uji Kompetensi maupun saat supervisor mengisi Calibrasi SOS &amp; Monitoring SOS.
          </span>
        </div>
        <button
          type="button"
          onClick={onStartExam}
          className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Ikuti Uji Kompetensi
        </button>
      </section>
    </div>
  );
};
