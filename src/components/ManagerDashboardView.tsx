import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Download,
  FileText,
  Printer,
  Plus,
  Trash2,
  CheckCircle2,
  Search,
  Settings,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { ManagerSosScoringPanel } from './ManagerSosScoringPanel';
import { ManPowerPanel } from './ManPowerPanel';
import { SOS_CHAPTERS } from '../data/sosCurriculum';
import { generateOutletCategoryPdf, PdfLiveRemark } from '../utils/regionalPdfReport';
import {
  isKategoriDalamPeriode,
  kategoriAktif,
  kategoriById,
  KATEGORI_UJI_EVENT,
  KategoriUji,
  loadKategoriUji,
  saveKategoriUji,
} from '../data/kategoriUji';
import {
  deleteLocalPdfQuestion,
  loadPdfQuestions,
  PDF_QUESTIONS_EVENT,
  toggleLocalPdfQuestion,
} from '../data/pdfQuestions';
import {
  ExamAttempt,
  ManPowerRecord,
  normalizeValidRole,
  OutletName,
  OUTLETS,
  QuestionItem,
  ReviewStatus,
  STAFF_ROLES,
  StaffRole,
} from '../types';

interface ManagerDashboardViewProps {
  adminUid: string;
  adminEmail: string;
}

export const ManagerDashboardView: React.FC<ManagerDashboardViewProps> = ({
  adminUid,
  adminEmail,
}) => {
  const [subTab, setSubTab] = useState<'results' | 'sos_scoring' | 'manpower' | 'questions'>('results');
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [customQuestions, setCustomQuestions] = useState<QuestionItem[]>([]);
  const [localPdfQuestions, setLocalPdfQuestions] = useState<QuestionItem[]>(() =>
    loadPdfQuestions()
  );
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [outletFilter, setOutletFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [attemptKategoriFilter, setAttemptKategoriFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState<string>(() =>
    new Date().toISOString().slice(0, 7)
  );

  // Kategori Uji management (data remains intact even after period expires or deactivated)
  const [kategoriList, setKategoriList] = useState<KategoriUji[]>(() => loadKategoriUji());
  const [showKategoriManager, setShowKategoriManager] = useState(false);
  const [filterKategori, setFilterKategori] = useState('');
  const [newKatNama, setNewKatNama] = useState('');
  const [newKatStart, setNewKatStart] = useState('2026-01-01');
  const [newKatEnd, setNewKatEnd] = useState('2026-12-31');

  // Review drawer/modal
  const [selectedAttempt, setSelectedAttempt] = useState<ExamAttempt | null>(null);
  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('Verified');
  const [managerNote, setManagerNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);

  // Question builder form
  const activeKategoriList = useMemo(() => kategoriAktif(kategoriList), [kategoriList]);
  const [qCategory, setQCategory] = useState<'Plat Calibrasi' | 'Productions Knowledge'>('Plat Calibrasi');
  const [qKategori, setQKategori] = useState<string>(() => kategoriAktif(loadKategoriUji())[0]?.id || 'PK');
  const [qTopic, setQTopic] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qOpt0, setQOpt0] = useState('');
  const [qOpt1, setQOpt1] = useState('');
  const [qOpt2, setQOpt2] = useState('');
  const [qOpt3, setQOpt3] = useState('');
  const [qCorrect, setQCorrect] = useState(0);
  const [qExplanation, setQExplanation] = useState('');
  const [qTargetRole, setQTargetRole] = useState<'All' | StaffRole>('All');
  const [qError, setQError] = useState('');
  const [savingQ, setSavingQ] = useState(false);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    const syncKategori = () => setKategoriList(loadKategoriUji());
    window.addEventListener(KATEGORI_UJI_EVENT, syncKategori);
    return () => window.removeEventListener(KATEGORI_UJI_EVENT, syncKategori);
  }, []);

  useEffect(() => {
    const syncPdfQ = () => setLocalPdfQuestions(loadPdfQuestions());
    window.addEventListener(PDF_QUESTIONS_EVENT, syncPdfQ);
    return () => window.removeEventListener(PDF_QUESTIONS_EVENT, syncPdfQ);
  }, []);

  useEffect(() => {
    if (activeKategoriList.length > 0 && !activeKategoriList.some((k) => k.id === qKategori)) {
      setQKategori(activeKategoriList[0].id);
    }
  }, [activeKategoriList, qKategori]);

  useEffect(() => {
    const qAttempts = query(
      collection(db, 'exam_attempts'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubAttempts = onSnapshot(
      qAttempts,
      (snap) => {
        const list: ExamAttempt[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            userId: data.userId,
            staffName: data.staffName,
            staffRole: normalizeValidRole(data.staffRole),
            outlet: data.outlet,
            examCategory: data.examCategory,
            platCalibrasiScore: data.platCalibrasiScore,
            productionsScore: data.productionsScore,
            calibrationSimScore: data.calibrationSimScore,
            totalScore: data.totalScore,
            correctCount: data.correctCount,
            totalQuestions: data.totalQuestions,
            durationSeconds: data.durationSeconds,
            status: data.status,
            reviewStatus: data.reviewStatus,
            managerNote: data.managerNote || '',
            reviewedBy: data.reviewedBy || '',
            wrongTopics: data.wrongTopics || [],
            examDate: data.examDate || '',
            kategori: data.kategori || undefined,
            createdAt: data.createdAt || null,
            updatedAt: data.updatedAt || null,
          };
        });
        setAttempts(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'exam_attempts');
      }
    );

    const qCustom = query(
      collection(db, 'custom_questions'),
      orderBy('createdAt', 'desc'),
      limit(100)
    );

    const unsubQuestions = onSnapshot(
      qCustom,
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

    return () => {
      unsubAttempts();
      unsubQuestions();
    };
  }, []);

  const combinedQuestions = useMemo(() => {
    const firestoreIds = new Set(customQuestions.map((q) => q.id));
    return [...customQuestions, ...localPdfQuestions.filter((q) => !firestoreIds.has(q.id))];
  }, [customQuestions, localPdfQuestions]);

  const filteredQuestions = useMemo(() => {
    if (!filterKategori) return combinedQuestions;
    return combinedQuestions.filter((q) => (q.kategori || 'PK') === filterKategori);
  }, [combinedQuestions, filterKategori]);

  const filteredAttempts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return attempts.filter((a) => {
      if (outletFilter !== 'All' && a.outlet !== outletFilter) return false;
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (attemptKategoriFilter && (a.kategori || 'PK') !== attemptKategoriFilter) return false;
      if (monthFilter) {
        const aDate =
          a.examDate ||
          (a.createdAt?.toDate ? a.createdAt.toDate().toISOString().split('T')[0] : '');
        if (!aDate || !aDate.startsWith(monthFilter)) return false;
      }
      if (
        term &&
        !a.staffName.toLowerCase().includes(term) &&
        !a.staffRole.toLowerCase().includes(term) &&
        !a.outlet.toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [attempts, attemptKategoriFilter, monthFilter, outletFilter, searchTerm, statusFilter]);

  const metrics = useMemo(() => {
    const total = filteredAttempts.length;
    if (total === 0) {
      return { total: 0, avgScore: 0, passRate: 0, pendingCount: 0 };
    }
    const sum = filteredAttempts.reduce((acc, item) => acc + item.totalScore, 0);
    const passed = filteredAttempts.filter((item) => item.status === 'Lulus').length;
    const pending = filteredAttempts.filter((item) => item.reviewStatus === 'Pending Review').length;
    return {
      total,
      avgScore: Math.round(sum / total),
      passRate: Math.round((passed / total) * 100),
      pendingCount: pending,
    };
  }, [filteredAttempts]);

  const openReviewModal = (attempt: ExamAttempt) => {
    setSelectedAttempt(attempt);
    setReviewStatus(attempt.reviewStatus === 'Pending Review' ? 'Verified' : attempt.reviewStatus);
    setManagerNote(attempt.managerNote || '');
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAttempt) return;
    setSavingReview(true);
    try {
      await updateDoc(doc(db, 'exam_attempts', selectedAttempt.id), {
        reviewStatus,
        managerNote: managerNote.trim().slice(0, 500),
        reviewedBy: adminEmail.slice(0, 100),
        updatedAt: serverTimestamp(),
      });
      setSelectedAttempt(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `exam_attempts/${selectedAttempt.id}`);
    } finally {
      setSavingReview(false);
    }
  };

  const handleDeleteAttempt = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'exam_attempts', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `exam_attempts/${id}`);
    }
  };

  const handleExportExcel = () => {
    const rows = filteredAttempts.map((a) => ({
      Tanggal: a.createdAt?.toDate ? a.createdAt.toDate().toLocaleString('id-ID') : '-',
      'Nama Staff': a.staffName,
      Posisi: a.staffRole,
      Outlet: a.outlet,
      Kategori: a.examCategory,
      'Skor Plat Calibrasi (%)': a.platCalibrasiScore,
      'Skor Productions (%)': a.productionsScore,
      'Praktik Kalibrasi (%)': a.calibrationSimScore,
      'Skor Total (%)': a.totalScore,
      'Status Kompetensi': a.status,
      'Verifikasi Regional Manager': a.reviewStatus,
      'Catatan Regional Manager': a.managerNote || '-',
    }));
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Uji Kompetensi');
    XLSX.writeFile(workbook, `Justus_Uji_Kompetensi_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleExportPdf = async () => {
    const stepLookup: Record<string, { no: number; label: string }> = {};
    let counter = 1;
    SOS_CHAPTERS.forEach((ch) => {
      ch.items.forEach((it) => {
        stepLookup[it.code] = { no: counter++, label: it.title };
      });
    });

    const parseRemarks = (rawRemarks: unknown, missSteps: unknown): PdfLiveRemark[] => {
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
        const meta = stepLookup[code];
        return {
          no: meta ? meta.no : 0,
          code,
          label: meta ? meta.label : code,
          remark: remarkMap[code] || '-',
        };
      });
    };

    try {
      const [evalSnap, calibSnap, implSnap, mpSnap] = await Promise.all([
        getDocs(query(collection(db, 'sos_evaluations'), orderBy('updatedAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'sos_live_calibrations'), orderBy('updatedAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'sos_live_implementations'), orderBy('updatedAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'manpower'), where('isActive', '==', true), limit(150))),
      ]);

      const evaluations = evalSnap.docs.map((d) => {
        const data = d.data();
        return {
          staffName: String(data.staffName || ''),
          staffRole: normalizeValidRole(data.staffRole),
          outlet: (data.outlet || 'SH Kemang') as OutletName,
          calibChecks: Array.isArray(data.calibChecks) ? data.calibChecks : [],
          implChecks: Array.isArray(data.implChecks) ? data.implChecks : [],
          calibScore: Number(data.calibScore || 0),
          implScore: Number(data.implScore || 0),
          dateStr: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString().split('T')[0] : '',
        };
      });

      const liveCalibs = calibSnap.docs.map((d) => {
        const data = d.data();
        const fallbackDate = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString().split('T')[0] : '';
        return {
          staffName: String(data.staffName || ''),
          staffRole: normalizeValidRole(data.staffRole),
          outlet: (data.outlet || 'SH Kemang') as OutletName,
          score: Number(data.calibScore || 0),
          missRemarks: parseRemarks(data.missRemarks, data.missSteps),
          dateStr: String(data.observedDate || fallbackDate),
        };
      });

      const liveImpls = implSnap.docs.map((d) => {
        const data = d.data();
        const fallbackDate = data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString().split('T')[0] : '';
        return {
          staffName: String(data.staffName || ''),
          staffRole: normalizeValidRole(data.staffRole),
          outlet: (data.outlet || 'SH Kemang') as OutletName,
          score: Number(data.implScore || 0),
          missRemarks: parseRemarks(data.missRemarks, data.missSteps),
          dateStr: String(data.observedDate || fallbackDate),
        };
      });

      const manpowerList: ManPowerRecord[] = mpSnap.docs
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

      generateOutletCategoryPdf({
        attempts: filteredAttempts,
        evaluations,
        liveCalibs,
        liveImpls,
        manpowerList,
        outletFilter,
        monthFilter,
        searchTerm,
        kategoriList,
        fileNamePrefix: 'Justus_Laporan_Nilai_Per_Outlet',
      });
    } catch {
      // Fallback export from attempts only if secondary collections fail
      generateOutletCategoryPdf({
        attempts: filteredAttempts,
        evaluations: [],
        liveCalibs: [],
        liveImpls: [],
        manpowerList: [],
        outletFilter,
        monthFilter,
        searchTerm,
        kategoriList,
        fileNamePrefix: 'Justus_Laporan_Nilai_Per_Outlet',
      });
    }
  };

  const handleSeedDemo = async () => {
    if (seeding || attempts.length > 0) return;
    setSeeding(true);
    try {
      const samples = [
        {
          staffName: 'Rizky Pratama',
          staffRole: 'Restaurant Captain',
          outlet: 'SH Kemang',
          examCategory: 'Full Competency',
          platCalibrasiScore: 90,
          productionsScore: 88,
          calibrationSimScore: 100,
          totalScore: 92,
          correctCount: 14,
          totalQuestions: 16,
          durationSeconds: 312,
          status: 'Lulus',
          wrongTopics: ['Produksi Demi-Glace & Reduction'],
        },
        {
          staffName: 'Siti Rahmawati',
          staffRole: 'Restaurant Supervisor',
          outlet: 'SH Cipete',
          examCategory: 'Full Competency',
          platCalibrasiScore: 88,
          productionsScore: 75,
          calibrationSimScore: 80,
          totalScore: 81,
          correctCount: 13,
          totalQuestions: 16,
          durationSeconds: 285,
          status: 'Lulus',
          wrongTopics: ['Temperature Danger Zone'],
        },
        {
          staffName: 'Dimas Aditya',
          staffRole: 'Server',
          outlet: 'SH Alsut',
          examCategory: 'Plat Calibrasi',
          platCalibrasiScore: 75,
          productionsScore: 100,
          calibrationSimScore: 60,
          totalScore: 71,
          correctCount: 6,
          totalQuestions: 8,
          durationSeconds: 194,
          status: 'Perlu Kalibrasi',
          wrongTopics: ['Suhu Inti Steak (Doneness)', 'Takaran & Suhu Saus Pendamping'],
        },
      ];

      for (const sample of samples) {
        await addDoc(collection(db, 'exam_attempts'), {
          userId: adminUid,
          ...sample,
          reviewStatus: 'Pending Review',
          managerNote: '',
          reviewedBy: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'exam_attempts');
    } finally {
      setSeeding(false);
    }
  };

  const handleEditKategori = (id: string, field: 'periodeStart' | 'periodeEnd', value: string) => {
    const next = kategoriList.map((k) => (k.id === id ? { ...k, [field]: value } : k));
    setKategoriList(next);
    saveKategoriUji(next);
  };

  const handleToggleKategori = (id: string) => {
    const next = kategoriList.map((k) => (k.id === id ? { ...k, aktif: !k.aktif } : k));
    setKategoriList(next);
    saveKategoriUji(next);
  };

  const handleCreateKategori = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newKatNama.trim();
    if (cleanName.length < 2) return;
    const baseCode = cleanName
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '')
      .slice(0, 6) || 'KAT';
    let uniqueId = baseCode;
    let suffix = 1;
    while (kategoriList.some((k) => k.id === uniqueId)) {
      uniqueId = `${baseCode}${suffix++}`;
    }
    const next: KategoriUji[] = [
      ...kategoriList,
      {
        id: uniqueId,
        nama: cleanName.slice(0, 50),
        periodeStart: newKatStart || '2026-01-01',
        periodeEnd: newKatEnd || '2026-12-31',
        aktif: true,
      },
    ];
    setKategoriList(next);
    saveKategoriUji(next);
    setNewKatNama('');
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setQError('');
    const chosenKat = kategoriList.find((k) => k.id === qKategori);
    if (!chosenKat || !isKategoriDalamPeriode(chosenKat)) {
      setQError('Kategori nonaktif atau lewat periode tidak bisa dipakai untuk membuat soal baru.');
      return;
    }
    if (qTopic.trim().length < 2 || qPrompt.trim().length < 10 || qExplanation.trim().length < 5) {
      setQError('Pastikan topik (min 2 karakter), soal (min 10 karakter), dan pembahasan terisi.');
      return;
    }
    const opts = [qOpt0.trim(), qOpt1.trim(), qOpt2.trim(), qOpt3.trim()];
    if (opts.some((o) => o.length === 0)) {
      setQError('Keempat pilihan jawaban (A–D) wajib diisi.');
      return;
    }

    setSavingQ(true);
    try {
      await addDoc(collection(db, 'custom_questions'), {
        category: qCategory,
        kategori: (qKategori || 'PK').slice(0, 40),
        topic: qTopic.trim().slice(0, 80),
        question: qPrompt.trim().slice(0, 500),
        options: opts.map((o) => o.slice(0, 200)),
        correctIndex: qCorrect,
        explanation: qExplanation.trim().slice(0, 500),
        targetRole: qTargetRole,
        isActive: true,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setQTopic('');
      setQPrompt('');
      setQOpt0('');
      setQOpt1('');
      setQOpt2('');
      setQOpt3('');
      setQExplanation('');
      setQCorrect(0);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'custom_questions');
    } finally {
      setSavingQ(false);
    }
  };

  const handleToggleQuestionActive = async (q: QuestionItem) => {
    if (q.id.startsWith('pdf_q_')) {
      toggleLocalPdfQuestion(q.id);
      return;
    }
    try {
      await updateDoc(doc(db, 'custom_questions', q.id), {
        isActive: !q.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `custom_questions/${q.id}`);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    if (id.startsWith('pdf_q_')) {
      deleteLocalPdfQuestion(id);
      return;
    }
    try {
      await deleteDoc(doc(db, 'custom_questions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `custom_questions/${id}`);
    }
  };

  return (
    <div className="space-y-8">
      <div className="print-only text-center mb-6">
        <h1 className="text-2xl font-bold">JUSTUS STEAKHOUSE — REKAP UJI KOMPETENSI STAFF</h1>
        <p className="text-sm">Plat Calibrasi & Productions Knowledge</p>
      </div>

      {/* Header & Sub-tab Control */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-800 pb-5 no-print">
        <div>
          <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
            Regional Manager &amp; Quality Control
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
            Dashboard Kompetensi Outlet
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#181614] border border-stone-800 rounded-lg self-start md:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('results')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'results'
                ? 'bg-amber-600 text-stone-950 font-semibold'
                : 'text-stone-400 hover:text-stone-100'
            }`}
          >
            Rekap Nilai & Verifikasi
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sos_scoring')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'sos_scoring'
                ? 'bg-amber-600 text-stone-950 font-semibold'
                : 'text-stone-400 hover:text-stone-100'
            }`}
          >
            Penilaian SOS Staff
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manpower')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'manpower'
                ? 'bg-amber-600 text-stone-950 font-semibold'
                : 'text-stone-400 hover:text-stone-100'
            }`}
          >
            Input Man Power
          </button>
          <button
            type="button"
            onClick={() => setSubTab('questions')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === 'questions'
                ? 'bg-amber-600 text-stone-950 font-semibold'
                : 'text-stone-400 hover:text-stone-100'
            }`}
          >
            Bank Soal Tambahan ({combinedQuestions.length})
          </button>
        </div>
      </div>

      {subTab === 'results' ? (
        <div className="space-y-6">
          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 no-print">
            <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
              <p className="text-xs text-stone-400">Total Peserta</p>
              <p className="font-mono text-2xl font-bold text-stone-100 mt-1 tabular-nums">
                {metrics.total}
              </p>
            </div>
            <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
              <p className="text-xs text-stone-400">Rata-rata Skor</p>
              <p className="font-mono text-2xl font-bold text-amber-400 mt-1 tabular-nums">
                {metrics.avgScore}%
              </p>
            </div>
            <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
              <p className="text-xs text-stone-400">Tingkat Kelulusan</p>
              <p className="font-mono text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
                {metrics.passRate}%
              </p>
            </div>
            <div className="bg-[#181614] border border-stone-800 rounded-xl p-5">
              <p className="text-xs text-stone-400">Menunggu Verifikasi</p>
              <p className="font-mono text-2xl font-bold text-stone-100 mt-1 tabular-nums">
                {metrics.pendingCount}
              </p>
            </div>
          </div>

          {/* Filter & Export Toolbar */}
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Cari nama staff atau role..."
                  className="bg-[#12100e] border border-stone-700 rounded-lg pl-9 pr-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 w-56"
                />
              </div>

              <select
                value={outletFilter}
                onChange={(e) => setOutletFilter(e.target.value)}
                className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="All">Semua Outlet</option>
                {OUTLETS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5 bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-1.5">
                <span className="text-[11px] text-stone-400">Periode:</span>
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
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

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="All">Semua Status</option>
                <option value="Lulus">Lulus</option>
                <option value="Perlu Kalibrasi">Perlu Kalibrasi</option>
                <option value="Tidak Lulus">Tidak Lulus</option>
              </select>

              <select
                value={attemptKategoriFilter}
                onChange={(e) => setAttemptKategoriFilter(e.target.value)}
                className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="">Semua Kategori Soal</option>
                {kategoriList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama} ({k.periodeStart} s/d {k.periodeEnd}) {k.aktif ? '✅' : '⏸️'}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredAttempts.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 disabled:opacity-40 rounded-lg text-xs text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                <span>Excel</span>
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                disabled={filteredAttempts.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 disabled:opacity-40 rounded-lg text-xs text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-red-400" />
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={filteredAttempts.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 disabled:opacity-40 rounded-lg text-xs text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>Cetak</span>
              </button>
            </div>
          </div>

          {/* Data Table */}
          {loading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-[#181614] border border-stone-800 rounded-lg animate-pulse" />
              ))}
            </div>
          ) : filteredAttempts.length === 0 ? (
            <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-4">
              <p className="text-sm text-stone-300">
                Belum ada catatan uji kompetensi yang sesuai dengan filter.
              </p>
              {attempts.length === 0 && (
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedDemo}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                >
                  {seeding ? 'Memuat Contoh Data...' : 'Muat 3 Data Contoh Outlet'}
                </button>
              )}
            </div>
          ) : (
            <div className="bg-[#181614] border border-stone-800 rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-stone-800 text-xs text-stone-400">
                    <th className="py-3 px-4 font-medium">Staff & Role</th>
                    <th className="py-3 px-4 font-medium">Outlet</th>
                    <th className="py-3 px-4 font-medium">Kategori</th>
                    <th className="py-3 px-4 font-medium text-right">Plat</th>
                    <th className="py-3 px-4 font-medium text-right">Prod</th>
                    <th className="py-3 px-4 font-medium text-right">Total</th>
                    <th className="py-3 px-4 font-medium">Kualifikasi</th>
                    <th className="py-3 px-4 font-medium">Verifikasi</th>
                    <th className="py-3 px-4 font-medium text-right no-print">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/70 text-xs">
                  {filteredAttempts.map((a) => (
                    <tr key={a.id} className="hover:bg-stone-900/50 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-medium text-stone-100">{a.staffName}</div>
                        <div className="text-stone-400">{a.staffRole}</div>
                      </td>
                      <td className="py-3 px-4 text-stone-300 whitespace-nowrap">{a.outlet}</td>
                      <td className="py-3 px-4 text-stone-300 whitespace-nowrap">
                        <div>{a.examCategory}</div>
                        {a.kategori && (
                          <div className="text-[11px] text-amber-400">
                            {kategoriById(a.kategori, kategoriList).nama}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-200">
                        {a.platCalibrasiScore}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-200">
                        {a.productionsScore}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-amber-400">
                        {a.totalScore}%
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            a.status === 'Lulus'
                              ? 'text-emerald-400'
                              : a.status === 'Perlu Kalibrasi'
                              ? 'text-amber-400'
                              : 'text-red-400'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-stone-300">
                        {a.reviewStatus}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openReviewModal(a)}
                            className="px-2.5 py-1 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 rounded transition-colors cursor-pointer"
                          >
                            Evaluasi
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAttempt(a.id)}
                            aria-label="Hapus catatan"
                            className="p-1 text-stone-500 hover:text-red-400 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : subTab === 'sos_scoring' ? (
        <div className="space-y-4">
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-wrap items-center gap-3 no-print">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama staff atau role..."
                className="bg-[#12100e] border border-stone-700 rounded-lg pl-9 pr-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 w-56"
              />
            </div>

            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
            >
              <option value="All">Semua Outlet</option>
              {OUTLETS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <ManagerSosScoringPanel
            attempts={attempts}
            adminEmail={adminEmail}
            outletFilter={outletFilter}
            searchTerm={searchTerm}
          />
        </div>
      ) : subTab === 'manpower' ? (
        <ManPowerPanel userUid={adminUid} isAdmin={true} />
      ) : (
        /* SubTab: Custom Question Bank & Kategori Uji */
        <div className="space-y-6">
          {/* Toggleable Kelola Kategori Uji Panel */}
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-stone-100">
                  Kategori Soal Uji Kompetensi
                </h3>
                <p className="text-xs text-stone-400 mt-0.5">
                  Kategori nonaktif atau lewat periode tidak bisa dipakai untuk membuat soal baru, namun soal &amp; nilai riwayat lama tetap tersimpan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowKategoriManager((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#12100e] border border-stone-700 hover:border-amber-500 text-xs font-medium text-stone-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5 text-amber-500" />
                <span>{showKategoriManager ? 'Tutup Kelola Kategori Uji' : 'Kelola Kategori Uji'}</span>
              </button>
            </div>

            {showKategoriManager && (
              <div id="kategoriBox" className="space-y-3 pt-3 border-t border-stone-800">
                {kategoriList.map((k) => {
                  const inPeriod = isKategoriDalamPeriode(k);
                  return (
                    <div
                      key={k.id}
                      className="flex flex-wrap items-center justify-between gap-3 bg-[#12100e] border border-stone-800 p-3.5 rounded-xl text-xs"
                    >
                      <div className="space-y-0.5 min-w-[200px]">
                        <div className="font-semibold text-stone-100 flex items-center gap-2">
                          <span>{k.nama}</span>
                          <span className="font-mono text-[10px] text-stone-500">({k.id})</span>
                        </div>
                        <div className="text-stone-400 font-mono text-[11px]">
                          {k.periodeStart} s/d {k.periodeEnd}
                          <span className="mx-1.5">·</span>
                          <span className={inPeriod ? 'text-emerald-400' : 'text-amber-400'}>
                            {k.aktif ? (inPeriod ? '✅ Aktif' : '⏸️ Di Luar Periode') : '⏸️ Nonaktif'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="date"
                          value={k.periodeStart}
                          onChange={(e) => handleEditKategori(k.id, 'periodeStart', e.target.value)}
                          aria-label={`Periode mulai ${k.nama}`}
                          className="bg-[#181614] border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100"
                        />
                        <span className="text-stone-500">s/d</span>
                        <input
                          type="date"
                          value={k.periodeEnd}
                          onChange={(e) => handleEditKategori(k.id, 'periodeEnd', e.target.value)}
                          aria-label={`Periode selesai ${k.nama}`}
                          className="bg-[#181614] border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleToggleKategori(k.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                            k.aktif
                              ? 'bg-stone-800 hover:bg-red-950/60 text-stone-200 border border-stone-700'
                              : 'bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-700/60'
                          }`}
                        >
                          {k.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </div>
                  );
                })}

                <form
                  onSubmit={handleCreateKategori}
                  className="flex flex-wrap items-end gap-2 pt-2 border-t border-stone-800/80"
                >
                  <div className="flex-1 min-w-[180px]">
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Tambah Kategori Baru
                    </label>
                    <input
                      type="text"
                      value={newKatNama}
                      onChange={(e) => setNewKatNama(e.target.value)}
                      placeholder="Contoh: Seasonal Steak Menu"
                      maxLength={50}
                      className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Mulai</label>
                    <input
                      type="date"
                      value={newKatStart}
                      onChange={(e) => setNewKatStart(e.target.value)}
                      className="bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Selesai</label>
                    <input
                      type="date"
                      value={newKatEnd}
                      onChange={(e) => setNewKatEnd(e.target.value)}
                      className="bg-[#12100e] border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                </form>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleAddQuestion}
              className="lg:col-span-5 bg-[#181614] border border-stone-800 rounded-xl p-6 space-y-4"
            >
              <h3 className="text-base font-semibold text-stone-100">
                Tambah Soal Kompetensi Baru
              </h3>

              <div>
                <label htmlFor="soal-kategori" className="block text-xs text-stone-400 mb-1">
                  Kategori Soal (Aktif dalam Periode)
                </label>
                <select
                  id="soal-kategori"
                  value={qKategori}
                  onChange={(e) => setQKategori(e.target.value)}
                  disabled={activeKategoriList.length === 0}
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 disabled:opacity-50"
                >
                  {activeKategoriList.length === 0 ? (
                    <option value="">Tidak ada kategori aktif pada periode hari ini</option>
                  ) : (
                    activeKategoriList.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.nama}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Pilar</label>
                  <select
                    value={qCategory}
                    onChange={(e) =>
                      setQCategory(e.target.value as 'Plat Calibrasi' | 'Productions Knowledge')
                    }
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                  >
                    <option value="Plat Calibrasi">Plat Calibrasi</option>
                    <option value="Productions Knowledge">Productions Knowledge</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-stone-400 mb-1">Target Role</label>
                  <select
                    value={qTargetRole}
                    onChange={(e) => setQTargetRole(e.target.value as 'All' | StaffRole)}
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                  >
                    <option value="All">Semua Role</option>
                    {STAFF_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1">Topik SOP</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={qTopic}
                  onChange={(e) => setQTopic(e.target.value)}
                  placeholder="Contoh: Kalibrasi Garnish & Saus"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1">Pertanyaan</label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Tuliskan skenario atau pertanyaan uji kompetensi..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs text-stone-400">Pilihan Jawaban (A–D)</label>
                {[
                  { label: 'A', val: qOpt0, set: setQOpt0 },
                  { label: 'B', val: qOpt1, set: setQOpt1 },
                  { label: 'C', val: qOpt2, set: setQOpt2 },
                  { label: 'D', val: qOpt3, set: setQOpt3 },
                ].map((item, idx) => (
                  <div key={item.label} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctIdx"
                      checked={qCorrect === idx}
                      onChange={() => setQCorrect(idx)}
                      aria-label={`Tandai opsi ${item.label} benar`}
                      className="accent-amber-500 cursor-pointer"
                    />
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={item.val}
                      onChange={(e) => item.set(e.target.value)}
                      placeholder={`Opsi ${item.label}`}
                      className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3 py-1.5 text-xs text-stone-100"
                    />
                  </div>
                ))}
                <p className="text-[11px] text-stone-500">
                  Pilih tombol radio di kiri untuk menandai kunci jawaban benar.
                </p>
              </div>

              <div>
                <label className="block text-xs text-stone-400 mb-1">Pembahasan SOP</label>
                <textarea
                  rows={2}
                  required
                  maxLength={500}
                  value={qExplanation}
                  onChange={(e) => setQExplanation(e.target.value)}
                  placeholder="Alasan standar operasional yang benar..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
                />
              </div>

              {qError && <p className="text-xs text-red-400">{qError}</p>}

              <button
                type="submit"
                disabled={savingQ || activeKategoriList.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{savingQ ? 'Menyimpan...' : 'Simpan ke Bank Soal'}</span>
              </button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h3 className="text-base font-semibold text-stone-100">
                  Daftar Soal Tambahan Outlet ({filteredQuestions.length})
                </h3>
                <select
                  id="filter-kategori"
                  value={filterKategori}
                  onChange={(e) => setFilterKategori(e.target.value)}
                  className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                >
                  <option value="">Semua Kategori</option>
                  {kategoriList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama} ({k.periodeStart} s/d {k.periodeEnd}) {k.aktif ? '✅' : '⏸️'}
                    </option>
                  ))}
                </select>
              </div>

              {filteredQuestions.length === 0 ? (
                <div className="bg-[#181614] border border-stone-800 rounded-xl p-8 text-center text-xs text-stone-400">
                  {customQuestions.length === 0
                    ? 'Belum ada soal tambahan. Soal bawaan (42 soal SOS) tetap aktif digunakan dalam ujian.'
                    : 'Tidak ada soal pada kategori filter ini.'}
                </div>
              ) : (
                filteredQuestions.map((q) => {
                  const katInfo = kategoriById(q.kategori || 'PK', kategoriList);
                  return (
                    <div
                      key={q.id}
                      className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
                            <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                              {katInfo.nama}
                            </span>
                            {(q.type === 'essay' || (q.explanation || '').startsWith('[ESSAY_REF]')) && (
                              <span className="px-2 py-0.5 rounded bg-purple-950/60 border border-purple-700/60 text-purple-200 font-medium">
                                Essay · AI
                              </span>
                            )}
                            <span>·</span>
                            <span className="text-amber-500">{q.category}</span>
                            <span>·</span>
                            <span>{q.topic}</span>
                            <span>·</span>
                            <span>Target: {q.targetRole}</span>
                          </div>
                          <p className="text-sm font-medium text-stone-100 mt-1.5">{q.question}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleQuestionActive(q)}
                            className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                              q.isActive
                                ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60'
                                : 'bg-stone-800 text-stone-400 border border-stone-700'
                            }`}
                          >
                            {q.isActive ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(q.id)}
                            className="p-1 text-stone-500 hover:text-red-400 cursor-pointer"
                            aria-label="Hapus soal"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-stone-400">
                        Kunci: <span className="text-stone-200">{q.options[q.correctIndex]}</span>
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Manager Evaluation Modal */}
      {selectedAttempt && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <form
            onSubmit={handleSaveReview}
            className="bg-[#181614] border border-stone-700 rounded-xl max-w-lg w-full p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-800 pb-4">
              <div>
                <h3 className="font-display text-xl font-bold text-stone-100">
                  Verifikasi Kompetensi Staff
                </h3>
                <p className="text-xs text-stone-400 mt-1">
                  {selectedAttempt.staffName} · {selectedAttempt.staffRole} · {selectedAttempt.outlet}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttempt(null)}
                className="text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">Plat Calibrasi</span>
                <span className="font-mono text-base font-bold text-stone-100 tabular-nums">
                  {selectedAttempt.platCalibrasiScore}%
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">Productions</span>
                <span className="font-mono text-base font-bold text-stone-100 tabular-nums">
                  {selectedAttempt.productionsScore}%
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800">
                <span className="text-[11px] text-stone-400 block">Total Skor</span>
                <span className="font-mono text-base font-bold text-amber-400 tabular-nums">
                  {selectedAttempt.totalScore}%
                </span>
              </div>
            </div>

            {selectedAttempt.wrongTopics.length > 0 && (
              <div className="text-xs text-stone-300 bg-[#12100e] border border-stone-800 p-3 rounded-lg">
                <span className="font-semibold text-amber-400">Area Evaluasi: </span>
                {selectedAttempt.wrongTopics.join(' · ')}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1.5">
                Keputusan Verifikasi
              </label>
              <select
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              >
                <option value="Verified">Verified (Tersertifikasi)</option>
                <option value="Remedial Required">Remedial Required (Wajib Kalibrasi Ulang)</option>
                <option value="Pending Review">Pending Review</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1.5">
                Catatan Coaching / Kalibrasi Regional Manager
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={managerNote}
                onChange={(e) => setManagerNote(e.target.value)}
                placeholder="Contoh: Pastikan ulang suhu probe Medium Rare sebelum resting di shift dinner..."
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => setSelectedAttempt(null)}
                className="px-4 py-2 text-xs text-stone-300 hover:text-stone-100 border border-stone-700 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingReview}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savingReview ? 'Menyimpan...' : 'Simpan Verifikasi'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
