import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Award,
  ArrowRight,
  Play,
  Save,
  Sparkles,
  Trash2,
  Share2,
  Copy,
  Check,
  Link2,
  MessageCircle,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SOAL_SOS_QUESTIONS } from '../data/sosQuestions';
import { loadPdfQuestions, PDF_QUESTIONS_EVENT } from '../data/pdfQuestions';
import { MANPOWER_LOCAL_KEY } from './ManPowerPanel';
import {
  ambilProgress,
  ambilProgressByKey,
  EXAM_PROGRESS_EVENT,
  ExamProgressDraft,
  hapusProgress,
  listAllProgress,
  simpanProgress,
} from '../data/examProgress';
import {
  kategoriAktif,
  kategoriById,
  KATEGORI_UJI_EVENT,
  KategoriUji,
  loadKategoriUji,
} from '../data/kategoriUji';
import {
  CompetencyStatus,
  EssayAnalysisResult,
  ExamAttempt,
  ExamCategory,
  isValidJabatan,
  ManPowerRecord,
  normalizeValidRole,
  OutletName,
  OUTLETS,
  QuestionItem,
  SharedExamLink,
  STAFF_ROLES,
  StaffProfile,
  StaffRole,
} from '../types';

const isEssayQuestion = (q: QuestionItem): boolean =>
  q.type === 'essay' || (q.explanation || '').startsWith('[ESSAY_REF]');

const getEssayReference = (q: QuestionItem): string =>
  q.referenceText || (q.explanation || '').replace(/^\[ESSAY_REF\]\s*/, '');

interface CompetencyExamViewProps {
  uid: string;
  userEmail: string;
  isAdmin?: boolean;
  profile: StaffProfile | null;
  onSaveProfile: (data: {
    fullName: string;
    staffRole: StaffRole;
    outlet: OutletName;
    employeeCode?: string;
  }) => Promise<void>;
  onExamCompleted: () => void;
  sharedExamId?: string | null;
  onSharedExamConsumed?: () => void;
  resumeProgressKey?: string | null;
  onResumeConsumed?: () => void;
}

type ExamStage = 'setup' | 'running' | 'result';

const buildShareUrl = (shareId: string): string => {
  if (typeof window === 'undefined') return `?ujian=${encodeURIComponent(shareId)}`;
  return `${window.location.origin}${window.location.pathname}?ujian=${encodeURIComponent(shareId)}`;
};

const copyTextSafe = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe clipboard permissions
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
};

const sanitizeQuestionForShare = (q: QuestionItem): Record<string, unknown> => {
  const opts = Array.isArray(q.options) ? q.options.slice(0, 4) : ['-', '-', '-', '-'];
  while (opts.length < 4) opts.push('-');
  const cleanOpts: [string, string, string, string] = [
    String(opts[0] || '-').slice(0, 300),
    String(opts[1] || '-').slice(0, 300),
    String(opts[2] || '-').slice(0, 300),
    String(opts[3] || '-').slice(0, 300),
  ];
  const rawCorrect = Number.isInteger(q.correctIndex) ? q.correctIndex : 0;
  const clampedCorrect = Math.min(Math.max(rawCorrect, 0), 3);
  const base: Record<string, unknown> = {
    id: String(q.id || `q_${Date.now()}`).slice(0, 128),
    category: q.category || 'Productions Knowledge',
    kategori: String(q.kategori || 'PK').slice(0, 40),
    type: isEssayQuestion(q) ? 'essay' : 'mc',
    topic: String(q.topic || 'Umum').slice(0, 120),
    question: String(q.question || '').slice(0, 1000),
    options: cleanOpts,
    correctIndex: clampedCorrect,
    explanation: String(q.explanation || '').slice(0, 2000),
    targetRole: q.targetRole || 'All',
    isCustom: Boolean(q.isCustom),
  };
  if (q.referenceText) {
    base.referenceText = String(q.referenceText).slice(0, 2000);
  }
  return base;
};

const pickQuestions = (
  pool: QuestionItem[],
  count: number,
  forceShuffle = false
): QuestionItem[] => {
  const cap = Math.min(50, Math.max(0, count), pool.length);
  if (cap === 0) return [];
  if (!forceShuffle && cap === pool.length) {
    return pool.slice(0, cap);
  }
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, cap);
};

export const CompetencyExamView: React.FC<CompetencyExamViewProps> = ({
  uid,
  userEmail,
  isAdmin = false,
  profile,
  onSaveProfile,
  onExamCompleted,
  sharedExamId,
  onSharedExamConsumed,
  resumeProgressKey,
  onResumeConsumed,
}) => {
  const [stage, setStage] = useState<ExamStage>('setup');
  const [sosSelection, setSosSelection] = useState<string>('SOS');
  const [kategoriList, setKategoriList] = useState<KategoriUji[]>(() => loadKategoriUji());
  const [customQuestions, setCustomQuestions] = useState<QuestionItem[]>([]);
  const [localPdfQuestions, setLocalPdfQuestions] = useState<QuestionItem[]>(() =>
    loadPdfQuestions()
  );
  const [manpowerRoster, setManpowerRoster] = useState<ManPowerRecord[]>([]);

  // Staff form fields (Dipilih dari Man Power per outlet)
  const [fullName, setFullName] = useState('');
  const [staffRole, setStaffRole] = useState<StaffRole>(() => normalizeValidRole(profile?.staffRole));
  const [outlet, setOutlet] = useState<OutletName>(profile?.outlet || 'SH Kemang');
  const [examDate, setExamDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [employeeCode, setEmployeeCode] = useState(profile?.employeeCode || '');

  // Exam config (all-materials filter, question count, duration timer)
  const [excludedAllSources, setExcludedAllSources] = useState<string[]>([]);
  const [desiredQuestionCount, setDesiredQuestionCount] = useState<number>(20);
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [sessionQuestions, setSessionQuestions] = useState<QuestionItem[]>([]);
  const [activeDurationSec, setActiveDurationSec] = useState<number>(20 * 60);
  const [remainingSec, setRemainingSec] = useState<number>(20 * 60);
  const [timeExpiredAutoSubmit, setTimeExpiredAutoSubmit] = useState(false);
  const timeoutSubmittedRef = useRef(false);

  // Active exam state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [essayAnswers, setEssayAnswers] = useState<Record<string, string>>({});
  const [essayEvaluations, setEssayEvaluations] = useState<Record<string, EssayAnalysisResult>>({});
  const [analyzingEssayId, setAnalyzingEssayId] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [lastQuestionIdx, setLastQuestionIdx] = useState(0);
  const [pendingScrollIdx, setPendingScrollIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [partialNotice, setPartialNotice] = useState('');
  const [resumeBanner, setResumeBanner] = useState('');
  const [confirmPartialFinal, setConfirmPartialFinal] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<ExamProgressDraft[]>(() => listAllProgress(uid));
  const [lastResult, setLastResult] = useState<ExamAttempt | null>(null);

  // Shareable exam link state
  const [sharedLinks, setSharedLinks] = useState<SharedExamLink[]>([]);
  const [creatingLink, setCreatingLink] = useState(false);
  const [createdShareMeta, setCreatedShareMeta] = useState<{
    id: string;
    url: string;
    staffName: string;
    staffRole: StaffRole;
    outlet: OutletName;
    examDate: string;
    examCategory: string;
    count: number;
    durationMinutes: number;
  } | null>(null);
  const [shareError, setShareError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeSharedExam, setActiveSharedExam] = useState<SharedExamLink | null>(null);
  const [loadingSharedExam, setLoadingSharedExam] = useState(false);
  const [sharedExamLoadError, setSharedExamLoadError] = useState('');

  useEffect(() => {
    const syncKat = () => setKategoriList(loadKategoriUji());
    window.addEventListener(KATEGORI_UJI_EVENT, syncKat);
    return () => window.removeEventListener(KATEGORI_UJI_EVENT, syncKat);
  }, []);

  useEffect(() => {
    const syncPdfQ = () => setLocalPdfQuestions(loadPdfQuestions());
    window.addEventListener(PDF_QUESTIONS_EVENT, syncPdfQ);
    return () => window.removeEventListener(PDF_QUESTIONS_EVENT, syncPdfQ);
  }, []);

  useEffect(() => {
    const syncDrafts = () => setSavedDrafts(listAllProgress(uid));
    syncDrafts();
    window.addEventListener(EXAM_PROGRESS_EVENT, syncDrafts);
    return () => window.removeEventListener(EXAM_PROGRESS_EVENT, syncDrafts);
  }, [uid]);

  useEffect(() => {
    const q = query(
      collection(db, 'custom_questions'),
      where('isActive', '==', true),
      limit(100)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: QuestionItem[] = snap.docs.map((d) => {
          const data = d.data();
          const rawExp = String(data.explanation || '');
          const isEssay = rawExp.startsWith('[ESSAY_REF]');
          return {
            id: d.id,
            category: data.category,
            kategori: data.kategori || 'PK',
            type: isEssay ? 'essay' : 'mc',
            topic: data.topic,
            question: data.question,
            options: data.options,
            correctIndex: data.correctIndex,
            explanation: rawExp,
            referenceText: isEssay ? rawExp.replace(/^\[ESSAY_REF\]\s*/, '') : undefined,
            targetRole: data.targetRole,
            isCustom: true,
            isActive: data.isActive,
            createdBy: data.createdBy,
          };
        });
        setCustomQuestions(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'custom_questions');
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    const readLocalManpower = (): ManPowerRecord[] => {
      try {
        const raw = localStorage.getItem(MANPOWER_LOCAL_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) return [];
        return parsed
          .map((m) => ({
            id: String(m?.id || m?.fullName || ''),
            fullName: String(m?.fullName || '').trim(),
            staffRole: normalizeValidRole(m?.staffRole),
            outlet: (m?.outlet || 'SH Kemang') as OutletName,
            isActive: m?.isActive !== false,
            createdBy: String(m?.createdBy || 'local'),
          }))
          .filter((m) => m.fullName.length >= 2 && m.isActive);
      } catch {
        return [];
      }
    };

    if (!uid) {
      setManpowerRoster(readLocalManpower());
      return;
    }

    const qMp = query(
      collection(db, 'manpower'),
      where('isActive', '==', true),
      limit(150)
    );
    const unsubMp = onSnapshot(
      qMp,
      (snap) => {
        const cloudList: ManPowerRecord[] = snap.docs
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

        const merged = [...cloudList];
        const seen = new Set(
          cloudList.map((m) => `${m.outlet}::${m.fullName.toLowerCase()}`)
        );
        for (const loc of readLocalManpower()) {
          const key = `${loc.outlet}::${loc.fullName.toLowerCase()}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(loc);
          }
        }
        setManpowerRoster(merged);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'manpower');
      }
    );
    return unsubMp;
  }, [uid]);

  useEffect(() => {
    if (profile) {
      setOutlet((prev) => prev || profile.outlet);
      setEmployeeCode(profile.employeeCode || '');
    }
  }, [profile]);

  const manpowerStaffForOutlet = useMemo(
    () =>
      manpowerRoster
        .filter((m) => m.outlet === outlet && m.isActive !== false)
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [manpowerRoster, outlet]
  );

  // Load shared exam packet when opened via ?ujian=<shareId>
  useEffect(() => {
    if (!sharedExamId) return;
    let cancelled = false;
    setLoadingSharedExam(true);
    setSharedExamLoadError('');

    const loadShared = async () => {
      try {
        const snap = await getDoc(doc(db, 'shared_exams', sharedExamId));
        if (cancelled) return;
        if (!snap.exists()) {
          setActiveSharedExam(null);
          setSharedExamLoadError('Link soal uji kompetensi tidak ditemukan atau sudah dihapus.');
          return;
        }
        const data = snap.data();
        const loaded: SharedExamLink = {
          id: snap.id,
          createdBy: String(data.createdBy || ''),
          creatorName: String(data.creatorName || 'Manajer'),
          staffName: String(data.staffName || ''),
          staffRole: normalizeValidRole(data.staffRole),
          outlet: (data.outlet || 'SH Kemang') as OutletName,
          examDate: String(data.examDate || new Date().toISOString().split('T')[0]),
          sosSelection: String(data.sosSelection || 'SOS'),
          kategoriId: String(data.kategoriId || 'SOS'),
          examCategory: (data.examCategory || 'SOS General Service') as ExamCategory,
          questions: Array.isArray(data.questions) ? (data.questions as QuestionItem[]) : [],
          questionCount: Number(data.questionCount || 0),
          durationMinutes:
            typeof data.durationMinutes === 'number' ? data.durationMinutes : undefined,
          status: data.status === 'Selesai' ? 'Selesai' : 'Aktif',
          completedByUid: data.completedByUid ? String(data.completedByUid) : undefined,
          completedScore:
            typeof data.completedScore === 'number' ? data.completedScore : undefined,
          createdAt: data.createdAt || null,
          updatedAt: data.updatedAt || null,
        };
        setActiveSharedExam(loaded);
        setOutlet(loaded.outlet);
        setFullName(loaded.staffName);
        setStaffRole(loaded.staffRole);
        setExamDate(loaded.examDate);
        setSosSelection(loaded.sosSelection);
        setDurationMinutes(
          loaded.durationMinutes
            ? Math.min(Math.max(Math.round(loaded.durationMinutes), 1), 180)
            : 20
        );
        setDesiredQuestionCount(Math.min(50, Math.max(1, loaded.questions.length || 20)));
        setSessionQuestions([]);
        setTimeExpiredAutoSubmit(false);
        timeoutSubmittedRef.current = false;
        setStage('setup');
      } catch (error) {
        if (!cancelled) {
          setActiveSharedExam(null);
          setSharedExamLoadError(
            error instanceof Error
              ? `Gagal memuat link soal ujian: ${error.message}`
              : 'Gagal memuat link soal uji kompetensi.'
          );
        }
      } finally {
        if (!cancelled) setLoadingSharedExam(false);
      }
    };

    loadShared();
    return () => {
      cancelled = true;
    };
  }, [sharedExamId]);

  // Listen to shared links created by current user (or all for admin)
  useEffect(() => {
    if (!uid) return;
    const qShared = isAdmin
      ? query(collection(db, 'shared_exams'), limit(20))
      : query(collection(db, 'shared_exams'), where('createdBy', '==', uid), limit(20));

    const unsubShared = onSnapshot(
      qShared,
      (snap) => {
        const list: SharedExamLink[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              createdBy: String(data.createdBy || ''),
              creatorName: String(data.creatorName || 'User'),
              staffName: String(data.staffName || ''),
              staffRole: normalizeValidRole(data.staffRole),
              outlet: (data.outlet || 'SH Kemang') as OutletName,
              examDate: String(data.examDate || ''),
              sosSelection: String(data.sosSelection || 'SOS'),
              kategoriId: String(data.kategoriId || 'SOS'),
              examCategory: (data.examCategory || 'SOS General Service') as ExamCategory,
              questions: Array.isArray(data.questions) ? (data.questions as QuestionItem[]) : [],
              questionCount: Number(data.questionCount || 0),
              durationMinutes:
                typeof data.durationMinutes === 'number' ? data.durationMinutes : undefined,
              status: (data.status === 'Selesai' ? 'Selesai' : 'Aktif') as SharedExamLink['status'],
              completedByUid: data.completedByUid ? String(data.completedByUid) : undefined,
              completedScore:
                typeof data.completedScore === 'number' ? data.completedScore : undefined,
              createdAt: data.createdAt || null,
              updatedAt: data.updatedAt || null,
            };
          })
          .sort((a, b) => {
            const tA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
            const tB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
            return tB - tA;
          });
        setSharedLinks(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'shared_exams');
      }
    );
    return unsubShared;
  }, [uid, isAdmin]);

  useEffect(() => {
    if (stage !== 'setup' || activeSharedExam || loadingSharedExam) return;
    if (manpowerStaffForOutlet.length === 0) {
      setFullName('');
      return;
    }
    const currentMatch = manpowerStaffForOutlet.find(
      (m) => m.fullName.toLowerCase() === fullName.trim().toLowerCase()
    );
    if (currentMatch) {
      if (currentMatch.staffRole !== staffRole) {
        setStaffRole(currentMatch.staffRole);
      }
      return;
    }
    if (fullName) {
      setFullName('');
      return;
    }
    const profileMatch =
      profile?.outlet === outlet && profile?.fullName
        ? manpowerStaffForOutlet.find(
            (m) => m.fullName.toLowerCase() === profile.fullName.trim().toLowerCase()
          )
        : undefined;
    if (profileMatch) {
      setFullName(profileMatch.fullName);
      setStaffRole(profileMatch.staffRole);
    }
  }, [stage, outlet, manpowerStaffForOutlet, activeSharedExam, loadingSharedExam]);

  useEffect(() => {
    if (stage !== 'running') return;
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [stage]);

  const activeKategoriList = useMemo(() => kategoriAktif(kategoriList), [kategoriList]);

  const allExtraQuestions = useMemo(() => {
    const ids = new Set(customQuestions.map((q) => q.id));
    const activeLocal = localPdfQuestions.filter(
      (q) => q.isActive !== false && !ids.has(q.id)
    );
    return [...customQuestions, ...activeLocal];
  }, [customQuestions, localPdfQuestions]);

  const allAvailableSources = useMemo(() => {
    const sosSource = {
      id: 'SOS',
      label: 'SOS General Service Procedure',
      count: SOAL_SOS_QUESTIONS.length,
    };
    const catSources = activeKategoriList.map((k) => ({
      id: k.id,
      label: k.nama,
      count: allExtraQuestions.filter(
        (q) =>
          (q.kategori || 'PK') === k.id &&
          (q.targetRole === 'All' || q.targetRole === staffRole)
      ).length,
    }));
    return [sosSource, ...catSources];
  }, [activeKategoriList, allExtraQuestions, staffRole]);

  const includedAllSources = useMemo(
    () =>
      allAvailableSources
        .map((s) => s.id)
        .filter((id) => !excludedAllSources.includes(id)),
    [allAvailableSources, excludedAllSources]
  );

  const toggleAllSource = (sourceId: string) => {
    setExcludedAllSources((prev) =>
      prev.includes(sourceId) ? prev.filter((id) => id !== sourceId) : [...prev, sourceId]
    );
    setSubmitError('');
    setShareError('');
  };

  const poolQuestions = useMemo(() => {
    if (activeSharedExam && activeSharedExam.questions.length > 0) {
      return activeSharedExam.questions;
    }
    if (sosSelection === 'ALL') {
      const includedSet = new Set(includedAllSources);
      const sosPart = includedSet.has('SOS') ? SOAL_SOS_QUESTIONS : [];
      const extraPart = allExtraQuestions.filter(
        (q) =>
          includedSet.has(q.kategori || 'PK') &&
          (q.targetRole === 'All' || q.targetRole === staffRole)
      );
      return [...sosPart, ...extraPart];
    }
    if (sosSelection.startsWith('CAT:')) {
      const katId = sosSelection.slice(4);
      return allExtraQuestions.filter(
        (q) =>
          (q.kategori || 'PK') === katId &&
          (q.targetRole === 'All' || q.targetRole === staffRole)
      );
    }
    if (sosSelection === 'SOS') return SOAL_SOS_QUESTIONS;
    return SOAL_SOS_QUESTIONS.filter((q) => q.topic.startsWith(`${sosSelection} -`));
  }, [activeSharedExam, sosSelection, includedAllSources, allExtraQuestions, staffRole]);

  const maxSelectableCount = Math.min(50, poolQuestions.length);

  const effectiveQuestionCount = activeSharedExam
    ? Math.min(50, activeSharedExam.questions.length)
    : maxSelectableCount > 0
      ? Math.min(Math.max(1, Math.round(desiredQuestionCount) || 1), maxSelectableCount)
      : 0;

  const clampedDurationMinutes = activeSharedExam?.durationMinutes
    ? Math.min(Math.max(Math.round(activeSharedExam.durationMinutes), 1), 180)
    : Math.min(Math.max(Math.round(durationMinutes) || 20, 1), 180);

  const activeQuestions = useMemo(() => {
    if ((stage === 'running' || stage === 'result') && sessionQuestions.length > 0) {
      return sessionQuestions;
    }
    return poolQuestions.slice(0, effectiveQuestionCount);
  }, [stage, sessionQuestions, poolQuestions, effectiveQuestionCount]);

  const selectedKategoriId = activeSharedExam
    ? activeSharedExam.kategoriId
    : sosSelection === 'ALL'
      ? 'ALL'
      : sosSelection.startsWith('CAT:')
        ? sosSelection.slice(4)
        : 'SOS';

  const examCategory: ExamCategory = useMemo(() => {
    if (activeSharedExam) return activeSharedExam.examCategory;
    if (sosSelection === 'ALL') return 'Full Competency';
    if (sosSelection.startsWith('CAT:')) {
      const nama = kategoriById(sosSelection.slice(4), kategoriList).nama;
      if (
        nama === 'Product Knowledge' ||
        nama === 'Promotion' ||
        nama === 'New Productions Development' ||
        nama === 'Enchancment Menu'
      ) {
        return nama;
      }
      return 'Kategori Khusus';
    }
    return sosSelection === 'SOS'
      ? 'SOS General Service'
      : (`SOS - Bab ${sosSelection}` as ExamCategory);
  }, [activeSharedExam, sosSelection, kategoriList]);

  const computeProvisionalStats = (
    nextAnswers: Record<string, number>,
    nextEssayAnswers: Record<string, string> = essayAnswers
  ) => {
    const total = activeQuestions.length;
    const dijawab = activeQuestions.filter((q) =>
      isEssayQuestion(q)
        ? Boolean((nextEssayAnswers[q.id] || '').trim())
        : nextAnswers[q.id] !== undefined
    ).length;
    const benar = activeQuestions.filter((q) =>
      isEssayQuestion(q)
        ? (essayEvaluations[q.id]?.accuracyScore ?? 0) >= 70
        : nextAnswers[q.id] === q.correctIndex
    ).length;
    const skorSementara = total > 0 ? Math.round((benar / total) * 100) : 0;
    return { dijawab, total, benar, skorSementara };
  };

  const applyResumeDraft = (draft: ExamProgressDraft) => {
    const draftRole = normalizeValidRole(draft.staffRole);
    const draftSel = draft.sosSelection || 'SOS';
    let draftPool: QuestionItem[] = [];
    if (draftSel === 'ALL') {
      draftPool = [
        ...SOAL_SOS_QUESTIONS,
        ...allExtraQuestions.filter(
          (q) => q.targetRole === 'All' || q.targetRole === draftRole
        ),
      ];
    } else if (draftSel.startsWith('CAT:')) {
      const katId = draftSel.slice(4);
      draftPool = allExtraQuestions.filter(
        (q) =>
          (q.kategori || 'PK') === katId &&
          (q.targetRole === 'All' || q.targetRole === draftRole)
      );
    } else if (draftSel === 'SOS') {
      draftPool = SOAL_SOS_QUESTIONS;
    } else {
      draftPool = SOAL_SOS_QUESTIONS.filter((q) => q.topic.startsWith(`${draftSel} -`));
    }
    const frozenCount = Math.min(
      50,
      draft.totalQuestions > 0 ? draft.totalQuestions : draftPool.length,
      draftPool.length
    );
    const totalSec = Math.max(60, clampedDurationMinutes * 60);

    setFullName(draft.staffName);
    setStaffRole(draftRole);
    setOutlet(draft.outlet);
    setExamDate(draft.examDate || new Date().toISOString().split('T')[0]);
    setSosSelection(draftSel);
    setSessionQuestions(draftPool.slice(0, frozenCount));
    setAnswers(draft.answers || {});
    setEssayAnswers(draft.essayAnswers || {});
    setEssayEvaluations({});
    setElapsedSec(draft.elapsedSec || 0);
    setActiveDurationSec(totalSec);
    setRemainingSec(Math.max(60, totalSec - (draft.elapsedSec || 0)));
    setTimeExpiredAutoSubmit(false);
    timeoutSubmittedRef.current = false;
    const targetIdx = Math.max(0, draft.lastIndex || 0);
    setLastQuestionIdx(targetIdx);
    setPendingScrollIdx(targetIdx);
    setSubmitError('');
    setPartialNotice('');
    setConfirmPartialFinal(false);
    setResumeBanner(
      `Melanjutkan ujian "${draft.kategoriLabel}" — Terakhir pada soal ke-${targetIdx + 1} (${draft.answeredCount}/${draft.totalQuestions} terjawab).`
    );
    setStage('running');
  };

  useEffect(() => {
    if (stage !== 'running' || pendingScrollIdx === null) return;
    if (activeQuestions.length <= pendingScrollIdx) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`soal-card-${pendingScrollIdx}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setPendingScrollIdx(null);
    }, 80);
    return () => clearTimeout(timer);
  }, [stage, pendingScrollIdx, activeQuestions.length]);

  useEffect(() => {
    if (!resumeProgressKey) return;
    const draft = ambilProgressByKey(resumeProgressKey);
    if (draft) {
      applyResumeDraft(draft);
    }
    onResumeConsumed?.();
  }, [resumeProgressKey]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setPartialNotice('');
    setConfirmPartialFinal(false);
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setSubmitError('Pilih Nama Staff sesuai Man Power outlet terlebih dahulu.');
      return;
    }
    if (!isValidJabatan(staffRole)) {
      setSubmitError(`Jabatan tidak valid! Hanya boleh: ${STAFF_ROLES.join(', ')}`);
      return;
    }
    if (!activeSharedExam && sosSelection === 'ALL' && includedAllSources.length === 0) {
      setSubmitError('Pilih minimal satu materi pada daftar Gabungan Semua Materi.');
      return;
    }
    if (poolQuestions.length === 0) {
      setSubmitError(
        'Belum ada soal aktif pada kategori dan jabatan ini. Tambahkan soal di Regional Manager atau pilih kategori lain.'
      );
      return;
    }

    if (!activeSharedExam) {
      try {
        await onSaveProfile({
          fullName: trimmedName,
          staffRole,
          outlet,
          employeeCode: employeeCode.trim(),
        });
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Gagal menyimpan profil staff.');
        return;
      }
    }

    if (!activeSharedExam && sosSelection !== 'ALL') {
      const existing = ambilProgress(trimmedName, sosSelection);
      if (
        existing &&
        (Object.keys(existing.answers || {}).length > 0 ||
          Object.keys(existing.essayAnswers || {}).length > 0)
      ) {
        applyResumeDraft(existing);
        return;
      }
    }

    const picked = activeSharedExam
      ? activeSharedExam.questions.slice(0, 50)
      : pickQuestions(
          poolQuestions,
          effectiveQuestionCount,
          sosSelection === 'ALL' || effectiveQuestionCount < poolQuestions.length
        );
    const totalSec = clampedDurationMinutes * 60;

    setSessionQuestions(picked);
    setAnswers({});
    setEssayAnswers({});
    setEssayEvaluations({});
    setElapsedSec(0);
    setActiveDurationSec(totalSec);
    setRemainingSec(totalSec);
    setTimeExpiredAutoSubmit(false);
    timeoutSubmittedRef.current = false;
    setLastQuestionIdx(0);
    setResumeBanner('');
    setStage('running');
  };

  const handleCopyShareText = async (key: string, text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    }
  };

  const buildWhatsappMessage = (meta: {
    staffName: string;
    staffRole: StaffRole;
    outlet: OutletName;
    examCategory: string;
    examDate: string;
    count: number;
    durationMinutes?: number;
    url: string;
  }) =>
    [
      `Halo ${meta.staffName},`,
      `Silakan kerjakan *Uji Kompetensi Justus Steakhouse* berikut:`,
      `• Outlet: ${meta.outlet}`,
      `• Jabatan: ${meta.staffRole}`,
      `• Materi: ${meta.examCategory} (${meta.count} soal)`,
      `• Durasi: ${meta.durationMinutes || 20} menit`,
      `• Tanggal Uji: ${meta.examDate}`,
      ``,
      `Link Soal Uji Kompetensi:`,
      meta.url,
    ].join('\n');

  const handleCreateShareLink = async () => {
    setShareError('');
    setSubmitError('');
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      setShareError('Pilih Nama Staff sesuai Man Power outlet terlebih dahulu sebelum membuat link.');
      return;
    }
    if (!isValidJabatan(staffRole)) {
      setShareError(`Jabatan tidak valid! Hanya boleh: ${STAFF_ROLES.join(', ')}`);
      return;
    }
    if (sosSelection === 'ALL' && includedAllSources.length === 0) {
      setShareError('Pilih minimal satu materi pada daftar Gabungan Semua Materi.');
      return;
    }
    if (poolQuestions.length === 0) {
      setShareError('Belum ada soal aktif pada kategori dan jabatan ini untuk dibagikan.');
      return;
    }

    setCreatingLink(true);
    try {
      const picked = pickQuestions(
        poolQuestions,
        effectiveQuestionCount,
        sosSelection === 'ALL' || effectiveQuestionCount < poolQuestions.length
      );
      const cappedQuestions = picked.slice(0, 50).map(sanitizeQuestionForShare);
      const creatorName = (profile?.fullName || userEmail.split('@')[0] || 'User').slice(0, 100);
      const payload = {
        createdBy: uid,
        creatorName,
        staffName: trimmedName.slice(0, 100),
        staffRole,
        outlet,
        examDate: (examDate || new Date().toISOString().split('T')[0]).slice(0, 20),
        sosSelection: sosSelection.slice(0, 60),
        kategoriId: selectedKategoriId.slice(0, 40),
        examCategory,
        questions: cappedQuestions,
        questionCount: cappedQuestions.length,
        durationMinutes: clampedDurationMinutes,
        status: 'Aktif' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, 'shared_exams'), payload);
      const url = buildShareUrl(docRef.id);
      setCreatedShareMeta({
        id: docRef.id,
        url,
        staffName: payload.staffName,
        staffRole,
        outlet,
        examDate: payload.examDate,
        examCategory,
        count: cappedQuestions.length,
        durationMinutes: clampedDurationMinutes,
      });
      await handleCopyShareText('created_link', url);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'shared_exams');
      setShareError('Gagal membuat link soal uji kompetensi. Silakan coba lagi.');
    } finally {
      setCreatingLink(false);
    }
  };

  const handleDeleteShareLink = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'shared_exams', id));
      if (createdShareMeta?.id === id) {
        setCreatedShareMeta(null);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `shared_exams/${id}`);
    }
  };

  const handleDismissSharedInvite = () => {
    setActiveSharedExam(null);
    setSharedExamLoadError('');
    setFullName('');
    onSharedExamConsumed?.();
  };

  const callAiAnalyzeEssays = async (
    itemsToEval: QuestionItem[],
    currentEssayMap: Record<string, string>
  ): Promise<Record<string, EssayAnalysisResult>> => {
    const res = await fetch('/api/analyze-essay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: itemsToEval.map((q) => ({
          id: q.id,
          topic: q.topic,
          question: q.question,
          referenceText: getEssayReference(q),
          userAnswer: currentEssayMap[q.id] || '',
        })),
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error || `Gagal menganalisa jawaban essay (HTTP ${res.status}).`);
    }

    const mapped: Record<string, EssayAnalysisResult> = {};
    if (Array.isArray(data?.results)) {
      for (const r of data.results as EssayAnalysisResult[]) {
        mapped[r.id] = r;
      }
    }
    return mapped;
  };

  const handleAnalyzeSingleEssay = async (q: QuestionItem) => {
    setSubmitError('');
    setAnalyzingEssayId(q.id);
    try {
      const mapped = await callAiAnalyzeEssays([q], essayAnswers);
      setEssayEvaluations((prev) => ({ ...prev, ...mapped }));
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Gagal menghubungi AI untuk analisa.');
    } finally {
      setAnalyzingEssayId(null);
    }
  };

  const handleSavePartial = () => {
    const { dijawab, total, skorSementara } = computeProvisionalStats(answers, essayAnswers);
    simpanProgress({
      uid,
      staffName: fullName.trim() || profile?.fullName || 'Staff',
      staffRole,
      outlet,
      examDate,
      sosSelection,
      kategoriLabel: examCategory,
      answers,
      essayAnswers,
      lastIndex: lastQuestionIdx,
      elapsedSec,
      answeredCount: dijawab,
      totalQuestions: total,
      provisionalScore: skorSementara,
    });
    setConfirmPartialFinal(false);
    setSubmitError('');
    setPartialNotice(
      `Tersimpan! ${dijawab}/${total} soal terjawab. Anda dapat menutup atau melanjutkan nanti dari halaman Setup Ujian maupun Riwayat Saya.`
    );
  };

  const handleSubmitExam = async (bypassPartialConfirm = false) => {
    const unanswered = activeQuestions.filter((q) =>
      isEssayQuestion(q)
        ? !(essayAnswers[q.id] || '').trim()
        : answers[q.id] === undefined
    );
    if (unanswered.length > 0 && !bypassPartialConfirm) {
      setConfirmPartialFinal(true);
      setPartialNotice('');
      setSubmitError('');
      return;
    }

    if (!isValidJabatan(staffRole)) {
      setSubmitError(`Jabatan tidak valid! Hanya boleh: ${STAFF_ROLES.join(', ')}`);
      return;
    }

    setConfirmPartialFinal(false);
    setSubmitError('');
    setPartialNotice('');
    setSubmitting(true);

    try {
      const essayQuestions = activeQuestions.filter((q) => isEssayQuestion(q));
      let mergedEssayResults = { ...essayEvaluations };

      if (essayQuestions.length > 0) {
        const aiMapped = await callAiAnalyzeEssays(essayQuestions, essayAnswers);
        mergedEssayResults = { ...mergedEssayResults, ...aiMapped };
        setEssayEvaluations(mergedEssayResults);
      }

      let correctCount = 0;
      let scoreSum = 0;
      const wrongTopicsSet = new Set<string>();

      activeQuestions.forEach((q) => {
        if (isEssayQuestion(q)) {
          const ev = mergedEssayResults[q.id];
          const acc = ev ? ev.accuracyScore : 0;
          scoreSum += acc;
          if (acc >= 70) {
            correctCount += 1;
          } else if (wrongTopicsSet.size < 20) {
            wrongTopicsSet.add(`Essay (${acc}%): ${q.topic}`.slice(0, 100));
          }
        } else {
          const isCorrect = answers[q.id] === q.correctIndex;
          if (isCorrect) {
            correctCount += 1;
            scoreSum += 100;
          } else if (wrongTopicsSet.size < 20) {
            const stepLabel = q.question.replace('Langkah ', '').split(':')[0];
            const prefix = answers[q.id] === undefined ? '[Kosong] ' : '';
            wrongTopicsSet.add(`${prefix}${stepLabel} - ${q.topic}`.slice(0, 100));
          }
        }
      });

      const totalQuestions = activeQuestions.length;
      const totalScore = totalQuestions > 0 ? Math.round(scoreSum / totalQuestions) : 0;

      const status: CompetencyStatus = totalScore >= 70 ? 'Lulus' : 'Tidak Lulus';

      const wrongTopics = Array.from(wrongTopicsSet).slice(0, 20);
      const boundedDuration = Math.min(Math.max(elapsedSec, 1), 7200);

      const payload = {
        userId: uid,
        staffName: fullName.trim().slice(0, 100),
        staffRole,
        outlet,
        examCategory,
        platCalibrasiScore: 0,
        productionsScore: 0,
        calibrationSimScore: 0,
        totalScore,
        correctCount,
        totalQuestions,
        durationSeconds: boundedDuration,
        status,
        reviewStatus: 'Pending Review' as const,
        managerNote: '',
        reviewedBy: '',
        wrongTopics,
        examDate: examDate || new Date().toISOString().split('T')[0],
        kategori: selectedKategoriId.slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const docRef = await addDoc(collection(db, 'exam_attempts'), payload);

      if (activeSharedExam && activeSharedExam.status === 'Aktif') {
        try {
          await updateDoc(doc(db, 'shared_exams', activeSharedExam.id), {
            status: 'Selesai',
            completedByUid: uid,
            completedScore: totalScore,
            updatedAt: serverTimestamp(),
          });
          setActiveSharedExam((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'Selesai',
                  completedByUid: uid,
                  completedScore: totalScore,
                }
              : prev
          );
        } catch {
          // Non-blocking if the invite was already marked completed by another submission
        }
      }

      hapusProgress(fullName.trim() || profile?.fullName || 'Staff', sosSelection);

      setLastResult({
        id: docRef.id,
        ...payload,
        createdAtMs: Date.now(),
        createdAt: null,
        updatedAt: null,
      });
      setStage('result');
      onExamCompleted();
    } catch (error) {
      if (error instanceof Error && !error.message.includes('Firebase')) {
        setSubmitError(error.message);
      } else {
        handleFirestoreError(error, OperationType.CREATE, 'exam_attempts');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Auto-submit cleanly when countdown reaches zero (uses ref guard to prevent duplicate submits)
  useEffect(() => {
    if (
      stage === 'running' &&
      activeDurationSec > 0 &&
      remainingSec === 0 &&
      !timeoutSubmittedRef.current &&
      !submitting
    ) {
      timeoutSubmittedRef.current = true;
      setTimeExpiredAutoSubmit(true);
      void handleSubmitExam(true);
    }
  }, [stage, activeDurationSec, remainingSec, submitting]);

  const formatTimer = (sec: number) => {
    const safe = Math.max(0, Math.floor(sec));
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = safe % 60;
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  if (stage === 'setup') {
    return (
      <div className="max-w-4xl mx-auto space-y-8">
        <div className="border-b border-stone-800 pb-5">
          <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
            Sertifikasi Kompetensi Operasional
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
            {activeSharedExam ? 'Undangan Uji Kompetensi Staff' : 'Mulai Uji Kompetensi Staff'}
          </h2>
          <p className="text-sm text-stone-400 mt-1">
            {activeSharedExam
              ? 'Soal telah disiapkan khusus sesuai nama, outlet, dan kategori yang dibagikan kepada Anda.'
              : 'Pilih outlet, nama staff, dan kategori soal — Anda dapat langsung mengerjakan ujian atau membuat Link Soal Uji Kompetensi untuk dibagikan.'}
          </p>
        </div>

        {loadingSharedExam && (
          <div className="bg-[#181614] border border-amber-800/60 rounded-xl p-6 text-center text-sm text-amber-200">
            Memuat paket soal uji kompetensi dari link...
          </div>
        )}

        {sharedExamLoadError && (
          <div className="bg-red-950/40 border border-red-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{sharedExamLoadError}</span>
            </div>
            <button
              type="button"
              onClick={handleDismissSharedInvite}
              className="px-3 py-1.5 border border-red-700 hover:bg-red-900/50 rounded-md text-xs text-red-100 shrink-0 cursor-pointer"
            >
              Gunakan Form Biasa
            </button>
          </div>
        )}

        {activeSharedExam && (
          <div className="bg-[#181614] border-2 border-amber-500/80 rounded-xl p-6 md:p-8 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-800 pb-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-amber-400">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Link Soal Uji Kompetensi · Dibagikan oleh {activeSharedExam.creatorName}</span>
                </div>
                <h3 className="text-xl font-bold text-stone-100">
                  {activeSharedExam.staffName} · {activeSharedExam.outlet}
                </h3>
              </div>
              <span
                className={`px-3 py-1 rounded-md text-xs font-semibold border ${
                  activeSharedExam.status === 'Selesai'
                    ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                    : 'bg-amber-950/60 border-amber-700 text-amber-300'
                }`}
              >
                {activeSharedExam.status === 'Selesai'
                  ? `Sudah Dikerjakan${typeof activeSharedExam.completedScore === 'number' ? ` · Skor ${activeSharedExam.completedScore}` : ''}`
                  : 'Siap Dikerjakan'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="bg-[#12100e] border border-stone-800 rounded-lg p-3">
                <span className="text-stone-500 block">Nama Staff</span>
                <span className="text-stone-100 font-semibold mt-0.5 block">
                  {activeSharedExam.staffName}
                </span>
              </div>
              <div className="bg-[#12100e] border border-stone-800 rounded-lg p-3">
                <span className="text-stone-500 block">Outlet &amp; Jabatan</span>
                <span className="text-stone-100 font-semibold mt-0.5 block">
                  {activeSharedExam.outlet} · {activeSharedExam.staffRole}
                </span>
              </div>
              <div className="bg-[#12100e] border border-stone-800 rounded-lg p-3">
                <span className="text-stone-500 block">Kategori Soal</span>
                <span className="text-amber-300 font-semibold mt-0.5 block">
                  {activeSharedExam.examCategory}
                </span>
              </div>
              <div className="bg-[#12100e] border border-stone-800 rounded-lg p-3">
                <span className="text-stone-500 block">Tanggal, Jumlah &amp; Durasi</span>
                <span className="text-stone-100 font-mono font-semibold mt-0.5 block">
                  {activeSharedExam.examDate} · {activeSharedExam.questions.length} Soal ·{' '}
                  {activeSharedExam.durationMinutes || 20} mnt
                </span>
              </div>
            </div>

            {submitError && (
              <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={handleDismissSharedInvite}
                className="px-4 py-2.5 text-xs text-stone-400 hover:text-stone-100 border border-stone-700 rounded-lg transition-colors cursor-pointer"
              >
                Kembali ke Form Biasa
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-sm rounded-lg transition-colors cursor-pointer"
              >
                <span>
                  {activeSharedExam.status === 'Selesai'
                    ? 'Kerjakan Ulang Soal'
                    : 'Mulai Kerjakan Ujian Sekarang'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {!activeSharedExam && (
        <form
          onSubmit={handleStart}
          className="bg-[#181614] border border-stone-800 rounded-xl p-6 md:p-8 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label htmlFor="uji-outlet" className="block text-xs font-medium text-stone-300 mb-1.5">
                Outlet Justus Steakhouse
              </label>
              <select
                id="uji-outlet"
                value={outlet}
                onChange={(e) => {
                  const nextOutlet = e.target.value as OutletName;
                  setOutlet(nextOutlet);
                  setFullName('');
                  setSubmitError('');
                }}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {OUTLETS.map((o) => {
                  const count = manpowerRoster.filter(
                    (m) => m.outlet === o && m.isActive !== false
                  ).length;
                  return (
                    <option key={o} value={o}>
                      {count > 0 ? `${o} (${count} staff)` : o}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="uji-nama" className="block text-xs font-medium text-stone-300 mb-1.5">
                Nama Staff (Dari Man Power · {outlet})
              </label>
              <select
                id="uji-nama"
                value={fullName}
                onChange={(e) => {
                  const chosenName = e.target.value;
                  setFullName(chosenName);
                  const found = manpowerStaffForOutlet.find((m) => m.fullName === chosenName);
                  if (found) {
                    setStaffRole(found.staffRole);
                  }
                  setSubmitError('');
                }}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="">
                  {manpowerStaffForOutlet.length > 0
                    ? `-- Pilih Staff ${outlet} (${manpowerStaffForOutlet.length} orang) --`
                    : `-- Belum ada Man Power di ${outlet} --`}
                </option>
                {manpowerStaffForOutlet.map((m) => (
                  <option key={m.id} value={m.fullName}>
                    {m.fullName} — {m.staffRole}
                  </option>
                ))}
              </select>
              {manpowerStaffForOutlet.length === 0 && (
                <p className="text-[11px] text-amber-400/90 mt-1">
                  Tambahkan data staff pada outlet {outlet} di tab Input Man Power terlebih dahulu.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="uji-jabatan" className="block text-xs font-medium text-stone-300 mb-1.5">
                Jabatan (Otomatis dari Man Power)
              </label>
              <select
                id="uji-jabatan"
                value={staffRole}
                disabled={Boolean(fullName)}
                onChange={(e) => setStaffRole(e.target.value as StaffRole)}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-80 disabled:cursor-not-allowed"
              >
                {STAFF_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="staff-email" className="block text-xs font-medium text-stone-300 mb-1.5">
                Akun Terverifikasi
              </label>
              <input
                id="staff-email"
                type="text"
                disabled
                value={userEmail}
                className="w-full bg-[#12100e]/60 border border-stone-800 rounded-lg px-3.5 py-2.5 text-sm text-stone-400 cursor-not-allowed"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-stone-800">
            <div>
              <label htmlFor="tgl-uji" className="block text-xs font-medium text-stone-300 mb-1.5">
                Tanggal Uji Kompetensi
              </label>
              <input
                id="tgl-uji"
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label htmlFor="uji-kategori" className="block text-xs font-medium text-stone-300 mb-1.5">
                Pilih Kategori Uji Kompetensi (Materi SOS)
              </label>
              <select
                id="uji-kategori"
                value={sosSelection}
                onChange={(e) => {
                  setSosSelection(e.target.value);
                  setSubmitError('');
                }}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <optgroup label="Gabungan Semua Materi">
                  <option value="ALL">
                    Semua Materi — Gabungan (SOS + Semua Kategori Aktif)
                  </option>
                </optgroup>
                <optgroup label="Kategori Soal Tambahan (Periode Aktif)">
                  {activeKategoriList.map((k) => {
                    const count = allExtraQuestions.filter(
                      (q) =>
                        (q.kategori || 'PK') === k.id &&
                        (q.targetRole === 'All' || q.targetRole === staffRole)
                    ).length;
                    return (
                      <option key={k.id} value={`CAT:${k.id}`}>
                        {k.nama} ({count} Soal)
                      </option>
                    );
                  })}
                </optgroup>
                <optgroup label="Materi SOS - General Service Procedure">
                  <option value="SOS">SOS - General Service Procedure (42 Soal)</option>
                  <option value="A">A - Kedatangan &amp; Penyambutan Tamu</option>
                  <option value="B">B - Membership &amp; Promo</option>
                  <option value="C">C - Pesanan &amp; Penjualan</option>
                  <option value="D">D - Member &amp; Konfirmasi</option>
                  <option value="E">E - POS &amp; Set Up</option>
                  <option value="F">F - Minuman</option>
                  <option value="G">G - Pembuka</option>
                  <option value="H">H - Utama</option>
                  <option value="I">I - Pengalaman Tamu</option>
                  <option value="J">J - Clear Up &amp; Dessert</option>
                  <option value="K">K - Feedback</option>
                  <option value="L">L - Pembayaran</option>
                </optgroup>
              </select>
            </div>
          </div>

          {sosSelection === 'ALL' && (
            <div className="bg-[#12100e] border border-amber-800/50 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-amber-300">
                    Pilih Materi yang Digabungkan ({includedAllSources.length}/
                    {allAvailableSources.length} materi · {poolQuestions.length} soal tersedia)
                  </h4>
                  <p className="text-[11px] text-stone-400 mt-0.5">
                    Centang atau hilangkan centang materi yang ingin diujikan. Soal akan diacak otomatis saat ujian dimulai.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setExcludedAllSources([])}
                    className="px-2.5 py-1 text-[11px] font-medium bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded-md cursor-pointer"
                  >
                    Pilih Semua
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setExcludedAllSources(
                        allAvailableSources.filter((s) => s.id !== 'SOS').map((s) => s.id)
                      )
                    }
                    className="px-2.5 py-1 text-[11px] font-medium bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 rounded-md cursor-pointer"
                  >
                    Hanya SOS
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {allAvailableSources.map((src) => {
                  const checked = !excludedAllSources.includes(src.id);
                  return (
                    <label
                      key={src.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-amber-950/30 border-amber-700/70 text-stone-100'
                          : 'bg-[#181614] border-stone-800 text-stone-500'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAllSource(src.id)}
                          className="accent-amber-500 w-3.5 h-3.5 shrink-0"
                        />
                        <span className="truncate">{src.label}</span>
                      </span>
                      <span
                        className={`font-mono text-[11px] shrink-0 ${
                          src.count > 0 ? 'text-amber-400' : 'text-stone-600'
                        }`}
                      >
                        {src.count}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pengaturan Jumlah Soal & Waktu Pengerjaan */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-stone-800">
            <div className="bg-[#12100e] border border-stone-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="uji-jumlah" className="text-xs font-medium text-stone-200">
                  Jumlah Soal Ujian
                </label>
                <span className="text-[11px] font-mono text-stone-400">
                  Tersedia {poolQuestions.length} · maks 50
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="uji-jumlah"
                  type="number"
                  min={1}
                  max={Math.max(1, maxSelectableCount)}
                  disabled={maxSelectableCount === 0}
                  value={maxSelectableCount === 0 ? 0 : effectiveQuestionCount}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isNaN(v)) {
                      setDesiredQuestionCount(1);
                    } else {
                      setDesiredQuestionCount(
                        Math.min(Math.max(1, v), Math.max(1, maxSelectableCount))
                      );
                    }
                  }}
                  className="w-24 bg-[#181614] border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono text-stone-100 focus:outline-none focus:border-amber-500 disabled:opacity-50"
                />
                {[10, 20, 30].map((preset) => {
                  const disabled = maxSelectableCount === 0 || preset > maxSelectableCount;
                  const active =
                    !disabled && effectiveQuestionCount === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      disabled={disabled}
                      onClick={() => setDesiredQuestionCount(preset)}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-amber-600 border-amber-500 text-stone-950 font-bold'
                          : 'bg-[#181614] border-stone-700 text-stone-300 hover:border-amber-600'
                      }`}
                    >
                      {preset}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={maxSelectableCount === 0}
                  onClick={() => setDesiredQuestionCount(maxSelectableCount)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                    maxSelectableCount > 0 && effectiveQuestionCount === maxSelectableCount
                      ? 'bg-amber-600 border-amber-500 text-stone-950 font-bold'
                      : 'bg-[#181614] border-stone-700 text-stone-300 hover:border-amber-600'
                  }`}
                >
                  Maks ({maxSelectableCount})
                </button>
              </div>
              <p className="text-[11px] text-stone-500">
                {sosSelection === 'ALL' || effectiveQuestionCount < poolQuestions.length
                  ? 'Soal dipilih secara acak dari bank soal yang tersedia.'
                  : 'Seluruh soal pada kategori ini akan ditampilkan.'}
              </p>
            </div>

            <div className="bg-[#12100e] border border-stone-800 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="uji-durasi" className="text-xs font-medium text-stone-200">
                  Waktu Pengerjaan (Menit)
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-amber-400">
                  <Clock className="w-3 h-3" />
                  <span>{clampedDurationMinutes} mnt</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="uji-durasi"
                  type="number"
                  min={1}
                  max={180}
                  value={clampedDurationMinutes}
                  onChange={(e) => {
                    const v = parseInt(e.target.value, 10);
                    if (Number.isNaN(v)) {
                      setDurationMinutes(1);
                    } else {
                      setDurationMinutes(Math.min(Math.max(1, v), 180));
                    }
                  }}
                  className="w-24 bg-[#181614] border border-stone-700 rounded-lg px-3 py-2 text-sm font-mono text-stone-100 focus:outline-none focus:border-amber-500"
                />
                {[10, 15, 30, 45, 60].map((mnt) => {
                  const active = clampedDurationMinutes === mnt;
                  return (
                    <button
                      key={mnt}
                      type="button"
                      onClick={() => setDurationMinutes(mnt)}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-600 border-amber-500 text-stone-950 font-bold'
                          : 'bg-[#181614] border-stone-700 text-stone-300 hover:border-amber-600'
                      }`}
                    >
                      {mnt}m
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-stone-500">
                Hitung mundur tampil selama ujian · otomatis dikumpulkan saat waktu habis.
              </p>
            </div>
          </div>

          {submitError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {shareError && (
            <div className="p-3 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{shareError}</span>
            </div>
          )}

          {(() => {
            const matchingDraft =
              fullName.trim() && sosSelection !== 'ALL'
                ? ambilProgress(fullName.trim(), sosSelection)
                : null;
            return (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-stone-800">
                <div className="text-xs text-stone-400">
                  Total Evaluasi:{' '}
                  <span className="font-mono text-stone-200 tabular-nums">
                    {effectiveQuestionCount} soal
                  </span>
                  <span className="mx-2 text-stone-600">·</span>
                  <span>
                    Waktu:{' '}
                    <span className="font-mono text-amber-400 tabular-nums">
                      {clampedDurationMinutes} menit
                    </span>
                  </span>
                  <span className="mx-2 text-stone-600">·</span>
                  <span>Batas Lulus: 70%</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={creatingLink}
                    onClick={handleCreateShareLink}
                    className="inline-flex items-center justify-center gap-2 px-4 py-3 bg-[#12100e] hover:bg-stone-800 disabled:opacity-50 border border-amber-600/80 text-amber-300 font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>
                      {creatingLink ? 'Membuat Link...' : 'Buat & Bagikan Link'}
                    </span>
                  </button>
                  {matchingDraft && (
                    <button
                      type="button"
                      onClick={() => applyResumeDraft(matchingDraft)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-4 h-4" />
                      <span>
                        Lanjutkan Soal ({matchingDraft.answeredCount}/{matchingDraft.totalQuestions})
                      </span>
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>{matchingDraft ? 'Lanjutkan / Mulai Ujian' : 'Mulai Ujian Sekarang'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })()}

          {createdShareMeta && (
            <div className="bg-emerald-950/35 border border-emerald-700/80 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold text-emerald-300 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4" />
                    <span>Link Soal Uji Kompetensi Siap Dibagikan</span>
                  </div>
                  <p className="text-xs text-stone-300">
                    Untuk <span className="font-semibold text-white">{createdShareMeta.staffName}</span>{' '}
                    ({createdShareMeta.staffRole} · {createdShareMeta.outlet}) —{' '}
                    {createdShareMeta.examCategory} ({createdShareMeta.count} soal ·{' '}
                    {createdShareMeta.durationMinutes} mnt · {createdShareMeta.examDate})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCreatedShareMeta(null)}
                  className="text-stone-400 hover:text-white p-1 cursor-pointer"
                  aria-label="Tutup panel link"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  readOnly
                  value={createdShareMeta.url}
                  onFocus={(e) => e.currentTarget.select()}
                  className="flex-1 bg-[#12100e] border border-emerald-800/70 rounded-lg px-3 py-2 text-xs font-mono text-emerald-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopyShareText('created_link', createdShareMeta.url)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'created_link' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Link Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Salin Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyShareText('created_wa', buildWhatsappMessage(createdShareMeta))
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copiedKey === 'created_wa' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Pesan WA Tersalin!</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Salin Pesan WA</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </form>
        )}

        {!activeSharedExam && sharedLinks.length > 0 && (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-stone-100">
                  Daftar Link Soal Uji Kompetensi Dibagikan
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Salin ulang link atau pesan WhatsApp untuk dikirim ke staff terkait sesuai nama &amp; outlet.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-stone-300">
                {sharedLinks.length} Link
              </span>
            </div>

            <div className="space-y-2.5">
              {sharedLinks.map((item) => {
                const url = buildShareUrl(item.id);
                const msg = buildWhatsappMessage({
                  staffName: item.staffName,
                  staffRole: item.staffRole,
                  outlet: item.outlet,
                  examCategory: item.examCategory,
                  examDate: item.examDate,
                  count: item.questionCount,
                  durationMinutes: item.durationMinutes || 20,
                  url,
                });
                const isDone = item.status === 'Selesai';
                return (
                  <div
                    key={item.id}
                    className="bg-[#12100e] border border-stone-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-stone-100">
                          {item.staffName}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                            isDone
                              ? 'bg-emerald-950/60 border-emerald-700 text-emerald-300'
                              : 'bg-amber-950/50 border-amber-700/70 text-amber-300'
                          }`}
                        >
                          {isDone
                            ? `Selesai${typeof item.completedScore === 'number' ? ` · ${item.completedScore}` : ''}`
                            : 'Menunggu Dikerjakan'}
                        </span>
                      </div>
                      <div className="text-xs text-stone-400">
                        {item.outlet} · {item.staffRole} · {item.examCategory} ({item.questionCount} soal ·{' '}
                        {item.durationMinutes || 20} mnt)
                      </div>
                      <div className="text-[11px] font-mono text-stone-500">
                        Tanggal Uji: {item.examDate}
                        {isAdmin && item.creatorName ? ` · Dibuat oleh ${item.creatorName}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyShareText(`link_${item.id}`, url)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600/20 hover:bg-amber-600/30 border border-amber-600/60 text-amber-300 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        {copiedKey === `link_${item.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyShareText(`wa_${item.id}`, msg)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                      >
                        {copiedKey === `wa_${item.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Tersalin</span>
                          </>
                        ) : (
                          <>
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                            <span>WA</span>
                          </>
                        )}
                      </button>
                      {(isAdmin || item.createdBy === uid) && (
                        <button
                          type="button"
                          title="Hapus link ujian"
                          onClick={() => handleDeleteShareLink(item.id)}
                          className="p-1.5 text-stone-400 hover:text-red-400 border border-stone-800 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {savedDrafts.length > 0 && (
          <div className="bg-[#181614] border border-amber-800/60 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-amber-300">
                  Progress Ujian Tersimpan (Belum Selesai)
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Jawaban tersimpan otomatis — klik Lanjutkan Soal untuk meneruskan dari soal terakhir.
                </p>
              </div>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300">
                {savedDrafts.length} Draft
              </span>
            </div>

            <div className="space-y-2.5">
              {savedDrafts.map((draft) => (
                <div
                  key={draft.key}
                  className="bg-[#12100e] border border-stone-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-stone-100">
                      {draft.kategoriLabel}
                    </div>
                    <div className="text-xs text-stone-400">
                      {draft.staffName} · {draft.staffRole} ({draft.outlet})
                    </div>
                    <div className="text-[11px] font-mono text-amber-400">
                      ⏳ {draft.answeredCount}/{draft.totalQuestions} soal terjawab · Skor sementara:{' '}
                      {draft.provisionalScore}/100 · {draft.status}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => applyResumeDraft(draft)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Lanjutkan Soal</span>
                    </button>
                    <button
                      type="button"
                      title="Hapus draft progress"
                      onClick={() => hapusProgress(draft.staffName, draft.sosSelection)}
                      className="p-2 text-stone-400 hover:text-red-400 border border-stone-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (stage === 'result' && lastResult) {
    const isPass = lastResult.totalScore >= 70;
    const benarList = activeQuestions.filter((q) =>
      isEssayQuestion(q)
        ? (essayEvaluations[q.id]?.accuracyScore ?? 0) >= 70
        : answers[q.id] === q.correctIndex
    );
    const salahList = activeQuestions.filter((q) =>
      isEssayQuestion(q)
        ? (essayEvaluations[q.id]?.accuracyScore ?? 0) < 70
        : answers[q.id] !== q.correctIndex
    );

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-6 md:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-800 pb-5">
            <div>
              <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
                Rekap Hasil Evaluasi Materi SOS &amp; Promotion AI
              </p>
              <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
                Nilai Kompetensi Staff
              </h2>
            </div>

            <div
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-sm font-semibold whitespace-nowrap ${
                isPass
                  ? 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                  : 'bg-red-950/50 border-red-700 text-red-300'
              }`}
            >
              <Award className="w-4 h-4" />
              <span>{isPass ? 'LULUS' : 'GAGAL'}</span>
            </div>
          </div>

          {timeExpiredAutoSubmit && (
            <div className="p-3.5 rounded-lg bg-amber-950/50 border border-amber-700/80 text-xs text-amber-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Waktu ujian telah habis — seluruh jawaban Anda telah otomatis dikumpulkan.
              </span>
            </div>
          )}

          {timeExpiredAutoSubmit && (
            <div className="p-3.5 rounded-lg bg-amber-950/50 border border-amber-700/80 text-xs text-amber-200 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Waktu ujian telah habis — seluruh jawaban Anda telah otomatis dikumpulkan.
              </span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <tbody className="divide-y divide-stone-800/80">
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400 w-44">Nama</td>
                  <td className="py-2.5 font-semibold text-stone-100">{lastResult.staffName}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Outlet</td>
                  <td className="py-2.5 font-semibold text-stone-100">{lastResult.outlet}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Jabatan</td>
                  <td className="py-2.5 font-semibold text-stone-100">{lastResult.staffRole}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Tanggal Uji</td>
                  <td className="py-2.5 font-mono text-stone-200">{lastResult.examDate || examDate}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Kategori</td>
                  <td className="py-2.5 text-stone-200">{lastResult.examCategory}</td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Skor</td>
                  <td className="py-2.5">
                    <span className="font-mono text-xl font-bold text-amber-400 tabular-nums">
                      {lastResult.totalScore} / 100
                    </span>
                    <span className="mx-2 text-stone-600">·</span>
                    <span className={`font-semibold ${isPass ? 'text-emerald-400' : 'text-red-400'}`}>
                      {isPass ? 'LULUS' : 'GAGAL'}
                    </span>
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 text-stone-400">Tepat / Perlu Penguatan</td>
                  <td className="py-2.5 font-mono text-xs text-stone-200 tabular-nums">
                    {lastResult.correctCount} Tepat / {lastResult.totalQuestions - lastResult.correctCount} Perlu Penguatan dari {lastResult.totalQuestions} Soal
                    <span className="mx-2 text-stone-600">·</span>
                    Waktu: {formatTimer(lastResult.durationSeconds)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex justify-end pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => {
                if (activeSharedExam) {
                  setActiveSharedExam(null);
                  setFullName('');
                  onSharedExamConsumed?.();
                }
                setSessionQuestions([]);
                setTimeExpiredAutoSubmit(false);
                timeoutSubmittedRef.current = false;
                setStage('setup');
              }}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
            >
              Ambil Uji Kompetensi Lainnya
            </button>
          </div>
        </div>

        {/* Review Pembahasan & Analisa Ketepatan AI */}
        <div className="space-y-4">
          <h3 className="text-lg font-semibold text-stone-100">
            Pembahasan &amp; Analisa Ketepatan Jawaban
          </h3>
          {activeQuestions.map((q, idx) => {
            if (isEssayQuestion(q)) {
              const ev = essayEvaluations[q.id];
              const acc = ev?.accuracyScore ?? 0;
              const essayPass = acc >= 70;
              return (
                <div
                  key={q.id}
                  className="bg-[#181614] border border-amber-700/50 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400 mb-1">
                        <span>Soal {idx + 1}</span>
                        <span>·</span>
                        <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                          Essay AI
                        </span>
                        <span>·</span>
                        <span>{q.topic}</span>
                      </div>
                      <p className="text-sm font-medium text-stone-100">{q.question}</p>
                    </div>
                    <span
                      className={`text-xs font-mono font-bold shrink-0 px-2.5 py-1 rounded border ${
                        essayPass
                          ? 'bg-emerald-950/50 border-emerald-700 text-emerald-300'
                          : 'bg-red-950/50 border-red-700 text-red-300'
                      }`}
                    >
                      {acc}% ({ev?.verdict || 'Belum Dinilai'})
                    </span>
                  </div>

                  <div className="bg-[#12100e] border border-stone-800 rounded-lg p-3 text-xs text-stone-300">
                    <span className="text-stone-400 block mb-1">Jawaban Anda:</span>
                    <span className="whitespace-pre-wrap">
                      {essayAnswers[q.id]?.trim() || '(Tidak diisi)'}
                    </span>
                  </div>

                  {ev && (
                    <div className="space-y-2 text-xs">
                      <p className="text-stone-200 leading-relaxed">
                        <span className="font-semibold text-amber-400">Analisa AI: </span>
                        {ev.analysis}
                      </p>
                      {ev.matchedPoints.length > 0 && (
                        <p className="text-emerald-300">
                          <span className="font-semibold">Sudah Tepat: </span>
                          {ev.matchedPoints.join(' · ')}
                        </p>
                      )}
                      {ev.missingPoints.length > 0 && (
                        <p className="text-red-300">
                          <span className="font-semibold">Perlu Dilengkapi: </span>
                          {ev.missingPoints.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}

                  <p className="text-xs text-amber-300/90 pt-1 border-t border-stone-800">
                    Referensi Resmi: {getEssayReference(q)}
                  </p>
                </div>
              );
            }

            const chosen = answers[q.id];
            const isCorrect = chosen === q.correctIndex;
            return (
              <div
                key={q.id}
                className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs text-stone-400 mb-1">
                      <span>Soal {idx + 1}</span>
                      <span className="mx-1.5">·</span>
                      <span>{q.category}</span>
                      <span className="mx-1.5">·</span>
                      <span>{q.topic}</span>
                    </div>
                    <p className="text-sm font-medium text-stone-100">{q.question}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      isCorrect ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {isCorrect ? 'Benar' : 'Keliru'}
                  </span>
                </div>
                <p className="text-xs text-amber-300">
                  Kunci SOP: {q.options[q.correctIndex]}
                </p>
                <p className="text-xs text-stone-400 leading-relaxed">{q.explanation}</p>
              </div>
            );
          })}
        </div>

        {/* Summary of mastered vs missed */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-red-950/35 border border-red-800/70 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-red-200">
              Materi Yang Perlu Diperkuat ({salahList.length})
            </h3>
            {salahList.length === 0 ? (
              <p className="text-xs text-emerald-300">Semua materi dikuasai dengan baik!</p>
            ) : (
              <div className="space-y-1 text-xs text-red-200/90">
                {salahList.map((s) => (
                  <div key={s.id}>• {s.topic}</div>
                ))}
              </div>
            )}
          </div>
          <div className="bg-emerald-950/30 border border-emerald-800/60 rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-emerald-200">
              Materi Yang Dikuasai ({benarList.length})
            </h3>
            {benarList.length === 0 ? (
              <p className="text-xs text-stone-400">Belum ada materi yang mencapai batas lulus.</p>
            ) : (
              <div className="space-y-1 text-xs text-emerald-200/90">
                {benarList.map((s) => (
                  <div key={s.id}>• {s.topic}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Stage: running
  const answeredCount = activeQuestions.filter((q) =>
    isEssayQuestion(q)
      ? Boolean((essayAnswers[q.id] || '').trim())
      : answers[q.id] !== undefined
  ).length;

  const timeRatio =
    activeDurationSec > 0
      ? Math.max(0, Math.min(100, (remainingSec / activeDurationSec) * 100))
      : 0;
  const isCriticalTime = activeDurationSec > 0 && remainingSec <= 60;
  const isWarningTime =
    activeDurationSec > 0 &&
    !isCriticalTime &&
    (remainingSec <= 300 || remainingSec <= activeDurationSec * 0.2);

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* Sticky Exam Progress Bar with Countdown Timer */}
      <div className="sticky top-3 z-30 bg-[#181614]/95 backdrop-blur-sm border border-stone-800 rounded-xl shadow-lg shadow-black/40 overflow-hidden">
        <div className="p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-stone-100 truncate">
              {fullName} · {staffRole} ({outlet})
            </div>
            <div className="text-xs text-stone-400 mt-0.5">
              Kategori: {examCategory} · Terjawab{' '}
              <span className="font-mono text-amber-400 tabular-nums">
                {answeredCount}/{activeQuestions.length}
              </span>
              <span className="mx-1.5 text-stone-600">·</span>
              <span className="text-emerald-400">Auto-save aktif</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-2 border rounded-lg font-mono text-sm font-bold tabular-nums transition-colors ${
                isCriticalTime
                  ? 'bg-red-950/80 border-red-500 text-red-200 animate-pulse'
                  : isWarningTime
                    ? 'bg-amber-950/70 border-amber-500 text-amber-300'
                    : 'bg-[#12100e] border-stone-700 text-stone-100'
              }`}
            >
              <Clock
                className={`w-4 h-4 ${
                  isCriticalTime
                    ? 'text-red-400'
                    : isWarningTime
                      ? 'text-amber-400'
                      : 'text-amber-500'
                }`}
              />
              <div className="flex items-baseline gap-1.5">
                <span className="text-[10px] font-sans font-medium uppercase tracking-wide opacity-80">
                  {isCriticalTime ? 'Hampir habis!' : 'Sisa Waktu'}
                </span>
                <span>{formatTimer(remainingSec)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                timeoutSubmittedRef.current = false;
                setSessionQuestions([]);
                setStage('setup');
              }}
              className="px-3 py-2 text-xs text-stone-400 hover:text-stone-100 border border-stone-700 rounded-lg transition-colors cursor-pointer"
            >
              Batal
            </button>
          </div>
        </div>
        <div className="h-1 w-full bg-stone-900">
          <div
            className={`h-full transition-all duration-1000 linear ${
              isCriticalTime
                ? 'bg-red-500'
                : isWarningTime
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
            }`}
            style={{ width: `${timeRatio}%` }}
          />
        </div>
      </div>

      {resumeBanner && (
        <div className="p-3.5 rounded-lg bg-emerald-950/40 border border-emerald-700/70 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span>{resumeBanner}</span>
          <button
            type="button"
            onClick={() => setResumeBanner('')}
            className="text-emerald-300 hover:text-white text-[11px] shrink-0 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Questions Section (MC & Promotion Essay) */}
      <div className="space-y-5">
        {activeQuestions.map((q, idx) => {
          const essayMode = isEssayQuestion(q);
          const essayVal = essayAnswers[q.id] || '';
          const essayEval = essayEvaluations[q.id];
          const isAnalyzing = analyzingEssayId === q.id;

          return (
            <div
              id={`soal-card-${idx}`}
              key={q.id}
              className="bg-[#181614] border border-stone-800 rounded-xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
                  <span>Soal {idx + 1}</span>
                  <span>·</span>
                  <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                    {q.isCustom
                      ? kategoriById(q.kategori || 'PK', kategoriList).nama
                      : 'SOS General Service'}
                  </span>
                  {essayMode && (
                    <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-700/60 text-purple-200 font-medium">
                      Essay · Analisa AI
                    </span>
                  )}
                  <span>·</span>
                  <span className="text-amber-500">{q.category}</span>
                  <span>·</span>
                  <span>{q.topic}</span>
                </div>
                <h3 className="text-base font-medium text-stone-100 leading-relaxed">
                  {q.question}
                </h3>
              </div>

              {essayMode ? (
                <div className="space-y-3">
                  <textarea
                    rows={4}
                    maxLength={2000}
                    value={essayVal}
                    onChange={(e) => {
                      const val = e.target.value;
                      const nextEssay = { ...essayAnswers, [q.id]: val };
                      setEssayAnswers(nextEssay);
                      setLastQuestionIdx(idx);
                      setSubmitError('');
                      setPartialNotice('');
                      setConfirmPartialFinal(false);
                      const { dijawab, total, skorSementara } = computeProvisionalStats(
                        answers,
                        nextEssay
                      );
                      simpanProgress({
                        uid,
                        staffName: fullName.trim() || profile?.fullName || 'Staff',
                        staffRole,
                        outlet,
                        examDate,
                        sosSelection,
                        kategoriLabel: examCategory,
                        answers,
                        essayAnswers: nextEssay,
                        lastIndex: idx,
                        elapsedSec,
                        answeredCount: dijawab,
                        totalQuestions: total,
                        provisionalScore: skorSementara,
                      });
                    }}
                    placeholder="Tulis jawaban essay Anda di sini (sebutkan Nama Promo, benefit Description, serta Term & Condition yang berlaku)..."
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-4 py-3 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-stone-500 font-mono">
                      {essayVal.trim().length} karakter · Auto-save aktif
                    </span>
                    <button
                      type="button"
                      disabled={isAnalyzing || !essayVal.trim() || submitting}
                      onClick={() => handleAnalyzeSingleEssay(q)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-purple-950/60 hover:bg-purple-900/70 disabled:opacity-40 border border-purple-700/70 text-purple-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-purple-300" />
                      <span>
                        {isAnalyzing ? 'AI sedang menganalisa...' : 'Analisa Ketepatan Jawaban (AI)'}
                      </span>
                    </button>
                  </div>

                  {essayEval && (
                    <div className="p-4 rounded-lg bg-[#12100e] border border-purple-700/60 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-purple-200">
                          Hasil Analisa AI: {essayEval.verdict}
                        </span>
                        <span
                          className={`font-mono font-bold px-2 py-0.5 rounded ${
                            essayEval.accuracyScore >= 70
                              ? 'bg-emerald-950/60 text-emerald-300'
                              : 'bg-amber-950/60 text-amber-300'
                          }`}
                        >
                          Ketepatan {essayEval.accuracyScore}/100
                        </span>
                      </div>
                      <p className="text-stone-300 leading-relaxed">{essayEval.analysis}</p>
                      {essayEval.matchedPoints.length > 0 && (
                        <p className="text-emerald-300">
                          <span className="font-semibold">Poin Tepat: </span>
                          {essayEval.matchedPoints.join(' · ')}
                        </p>
                      )}
                      {essayEval.missingPoints.length > 0 && (
                        <p className="text-amber-300">
                          <span className="font-semibold">Perlu Dilengkapi: </span>
                          {essayEval.missingPoints.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = answers[q.id] === optIdx;
                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => {
                          const nextAnswers = { ...answers, [q.id]: optIdx };
                          setAnswers(nextAnswers);
                          setLastQuestionIdx(idx);
                          setSubmitError('');
                          setPartialNotice('');
                          setConfirmPartialFinal(false);
                          const { dijawab, total, skorSementara } = computeProvisionalStats(
                            nextAnswers,
                            essayAnswers
                          );
                          simpanProgress({
                            uid,
                            staffName: fullName.trim() || profile?.fullName || 'Staff',
                            staffRole,
                            outlet,
                            examDate,
                            sosSelection,
                            kategoriLabel: examCategory,
                            answers: nextAnswers,
                            essayAnswers,
                            lastIndex: idx,
                            elapsedSec,
                            answeredCount: dijawab,
                            totalQuestions: total,
                            provisionalScore: skorSementara,
                          });
                        }}
                        className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-start gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-amber-600/15 border-amber-500 text-stone-100'
                            : 'bg-[#12100e] border-stone-800 text-stone-300 hover:border-stone-700'
                        }`}
                      >
                        <span
                          className={`font-mono text-xs mt-0.5 w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-amber-500 text-stone-950 font-bold'
                              : 'bg-stone-800 text-stone-400'
                          }`}
                        >
                          {String.fromCharCode(65 + optIdx)}
                        </span>
                        <span className="leading-relaxed">{opt}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {partialNotice && (
        <div className="p-4 rounded-lg bg-emerald-950/45 border border-emerald-700 text-xs text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>{partialNotice}</span>
          <button
            type="button"
            onClick={() => setStage('setup')}
            className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold rounded-md text-xs shrink-0 cursor-pointer"
          >
            Kembali ke Setup
          </button>
        </div>
      )}

      {confirmPartialFinal && (
        <div className="p-4 rounded-lg bg-amber-950/50 border border-amber-700 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>
            Masih ada {activeQuestions.length - answeredCount} soal yang belum dijawab (akan
            dihitung 0 saat Submit Final). Tetap kirim hasil final sekarang?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setConfirmPartialFinal(false)}
              className="px-3 py-1.5 border border-stone-600 text-stone-200 hover:text-white rounded-md text-xs cursor-pointer"
            >
              Lanjutkan Soal
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitExam(true)}
              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold rounded-md text-xs cursor-pointer"
            >
              {submitting ? 'AI Menilai & Menyimpan...' : 'Ya, Submit Final'}
            </button>
          </div>
        </div>
      )}

      {submitError && (
        <div className="p-3.5 rounded-lg bg-red-950/50 border border-red-800 text-xs text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 pb-6">
        <button
          type="button"
          disabled={submitting}
          onClick={handleSavePartial}
          className="inline-flex items-center gap-2 px-5 py-3 bg-stone-800 hover:bg-stone-700 border border-stone-600 text-stone-100 font-semibold text-sm rounded-lg transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4 text-amber-400" />
          <span>Simpan &amp; Lanjut Nanti</span>
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => handleSubmitExam(false)}
          className="inline-flex items-center gap-2 px-6 py-3 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-sm rounded-lg transition-colors cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>
            {submitting
              ? activeQuestions.some((q) => isEssayQuestion(q))
                ? 'AI Menganalisa Essay...'
                : 'Menyimpan Hasil...'
              : 'Submit Final'}
          </span>
        </button>
      </div>
    </div>
  );
};
