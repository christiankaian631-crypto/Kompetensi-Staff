import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ClipboardCheck,
  FileQuestion,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { SOAL_SOS_QUESTIONS } from '../data/sosQuestions';
import {
  kategoriAktif,
  kategoriById,
  KATEGORI_UJI_EVENT,
  KategoriUji,
  loadKategoriUji,
} from '../data/kategoriUji';
import {
  addLocalPdfQuestions,
  buildNpdCompetencyQuestions,
  buildPromoCompetencyQuestions,
  buildQualityCheckQuestions,
  deleteLocalPdfQuestion,
  loadPdfQuestions,
  PDF_QUESTIONS_EVENT,
  toggleLocalPdfQuestion,
} from '../data/pdfQuestions';
import { QuestionItem, STAFF_ROLES, StaffRole } from '../types';

const ESSAY_PLACEHOLDER_OPTIONS: [string, string, string, string] = [
  'Jawaban Essay (Dinilai AI)',
  'Sebutkan Nama Promo',
  'Jelaskan Description / Benefit',
  'Sebutkan Term & Condition',
];

interface SoalUjiPanelProps {
  userUid: string | null;
  isAdmin: boolean;
  onStartExam: () => void;
}

export const SoalUjiPanel: React.FC<SoalUjiPanelProps> = ({
  userUid,
  isAdmin,
  onStartExam,
}) => {
  const [kategoriList, setKategoriList] = useState<KategoriUji[]>(() => loadKategoriUji());
  const [customQuestions, setCustomQuestions] = useState<QuestionItem[]>([]);
  const [localPdfQuestions, setLocalPdfQuestions] = useState<QuestionItem[]>(() =>
    loadPdfQuestions()
  );

  const [filterKategori, setFilterKategori] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Toggleable "+ Input Soal" form
  const [showInputForm, setShowInputForm] = useState(false);
  const activeKategoriList = useMemo(() => kategoriAktif(kategoriList), [kategoriList]);
  const [qKategori, setQKategori] = useState<string>(
    () => kategoriAktif(loadKategoriUji())[0]?.id || 'PK'
  );
  const [qType, setQType] = useState<'mc' | 'essay'>('mc');
  const [npdMode, setNpdMode] = useState(false);
  const [qCategory, setQCategory] = useState<'Plat Calibrasi' | 'Productions Knowledge'>(
    'Productions Knowledge'
  );
  const [qTargetRole, setQTargetRole] = useState<'All' | StaffRole>('All');
  const [qTopic, setQTopic] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qOpt0, setQOpt0] = useState('');
  const [qOpt1, setQOpt1] = useState('');
  const [qOpt2, setQOpt2] = useState('');
  const [qOpt3, setQOpt3] = useState('');
  const [qCorrect, setQCorrect] = useState(0);
  const [qExplanation, setQExplanation] = useState('');
  const [qReference, setQReference] = useState('');
  const [promoMode, setPromoMode] = useState(false);
  const [qcMode, setQcMode] = useState(false);
  // 8 Bahan Kompetensi NPD & Enchancment Menu (EM)
  const [npdNamaMenu, setNpdNamaMenu] = useState('');
  const [npdDescriptionMenu, setNpdDescriptionMenu] = useState('');
  const [npdAlatSaji, setNpdAlatSaji] = useState('');
  const [npdServingMethode, setNpdServingMethode] = useState('');
  const [npdBahanBakuList, setNpdBahanBakuList] = useState<string[]>(['']);
  const [npdGarnishList, setNpdGarnishList] = useState<string[]>(['']);
  const [npdSideDish, setNpdSideDish] = useState('');
  const [npdCriticalPointList, setNpdCriticalPointList] = useState<string[]>(['']);
  // Promotion structured inputs
  const [promoNama, setPromoNama] = useState('');
  const [promoDescription, setPromoDescription] = useState('');
  const [promoTermsList, setPromoTermsList] = useState<string[]>(['']);
  // Quality Check structured inputs
  const [qcJudul, setQcJudul] = useState('');
  const [qcPenjelasanList, setQcPenjelasanList] = useState<string[]>(['']);
  const [qcDetailList, setQcDetailList] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formSuccess, setFormSuccess] = useState('');

  useEffect(() => {
    const syncKat = () => setKategoriList(loadKategoriUji());
    window.addEventListener(KATEGORI_UJI_EVENT, syncKat);
    return () => window.removeEventListener(KATEGORI_UJI_EVENT, syncKat);
  }, []);

  useEffect(() => {
    const syncLocalQ = () => setLocalPdfQuestions(loadPdfQuestions());
    window.addEventListener(PDF_QUESTIONS_EVENT, syncLocalQ);
    return () => window.removeEventListener(PDF_QUESTIONS_EVENT, syncLocalQ);
  }, []);

  useEffect(() => {
    if (activeKategoriList.length > 0 && !activeKategoriList.some((k) => k.id === qKategori)) {
      setQKategori(activeKategoriList[0].id);
    }
  }, [activeKategoriList, qKategori]);

  useEffect(() => {
    if (!userUid) {
      setCustomQuestions([]);
      return;
    }

    const qCustom = query(
      collection(db, 'custom_questions'),
      where('isActive', '==', true),
      limit(100)
    );
    const unsub = onSnapshot(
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
    return unsub;
  }, [userUid]);

  const allExtraQuestions = useMemo(() => {
    const cloudIds = new Set(customQuestions.map((q) => q.id));
    return [...customQuestions, ...localPdfQuestions.filter((q) => !cloudIds.has(q.id))];
  }, [customQuestions, localPdfQuestions]);

  const allQuestions = useMemo(
    () => [...allExtraQuestions, ...SOAL_SOS_QUESTIONS],
    [allExtraQuestions]
  );

  const filteredQuestions = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return allQuestions.filter((q) => {
      if (filterKategori === 'SOS_CORE') {
        if (q.isCustom) return false;
      } else if (filterKategori !== 'ALL') {
        if (!q.isCustom || (q.kategori || 'PK') !== filterKategori) return false;
      }

      if (
        term &&
        !q.question.toLowerCase().includes(term) &&
        !q.topic.toLowerCase().includes(term) &&
        !(q.explanation || '').toLowerCase().includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [allQuestions, filterKategori, searchTerm]);

  const isPromoCategory = (katId: string) => {
    const katNama = kategoriById(katId, kategoriList).nama.toLowerCase();
    return katId === 'PR' || katId === 'PROMO' || katNama.includes('promo');
  };

  const isQcCategory = (katId: string) => {
    const katNama = kategoriById(katId, kategoriList).nama.toLowerCase();
    return katId === 'QC4' || katNama.includes('quality check');
  };

  const handleKategoriChange = (nextKatId: string) => {
    setQKategori(nextKatId);
    const katNama = kategoriById(nextKatId, kategoriList).nama.toLowerCase();
    if (isPromoCategory(nextKatId)) {
      setQType('essay');
      setNpdMode(false);
      setPromoMode(true);
      setQcMode(false);
    } else if (isQcCategory(nextKatId)) {
      setQType('mc');
      setQCategory('Plat Calibrasi');
      setNpdMode(false);
      setPromoMode(false);
      setQcMode(true);
    } else if (
      nextKatId === 'NPD' ||
      nextKatId === 'EM' ||
      katNama.includes('new product') ||
      katNama.includes('enchancment') ||
      katNama.includes('enhancement')
    ) {
      setQType('mc');
      setNpdMode(true);
      setPromoMode(false);
      setQcMode(false);
    } else {
      setNpdMode(false);
      setPromoMode(false);
      setQcMode(false);
    }
  };

  const handleSubmitInputSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    if (activeKategoriList.length === 0) {
      setFormError('Tidak ada kategori aktif dalam periode hari ini.');
      return;
    }

    if (isQcCategory(qKategori) && qcMode) {
      const cleanJudul = qcJudul.trim();
      if (cleanJudul.length < 2) {
        setFormError('Judul Quality Check minimal 2 karakter.');
        return;
      }
      const penjelasanClean = qcPenjelasanList.map((s) => s.trim()).filter(Boolean);
      const detailClean = qcDetailList.map((s) => s.trim()).filter(Boolean);
      if (penjelasanClean.length === 0 && detailClean.length === 0) {
        setFormError('Isi minimal satu Penjelasan atau satu Detail Quality Check.');
        return;
      }

      setSaving(true);
      try {
        const generated = buildQualityCheckQuestions(
          {
            judul: cleanJudul,
            penjelasanList: penjelasanClean,
            detailList: detailClean,
          },
          {
            examKategoriId: qKategori,
            createdBy: userUid || 'local_staff',
            targetRole: qTargetRole,
          }
        );

        if (isAdmin && userUid) {
          const localFallback: QuestionItem[] = [];
          for (const q of generated) {
            try {
              await addDoc(collection(db, 'custom_questions'), {
                category: q.category,
                kategori: qKategori,
                topic: q.topic.slice(0, 80),
                question: q.question.slice(0, 500),
                options: q.options.map((o) => (o.trim() || '-').slice(0, 200)),
                correctIndex: q.correctIndex,
                explanation: q.explanation.slice(0, 500),
                targetRole: q.targetRole,
                isActive: true,
                createdBy: userUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch {
              localFallback.push(q);
            }
          }
          if (localFallback.length > 0) addLocalPdfQuestions(localFallback);
        } else {
          addLocalPdfQuestions(generated);
        }

        setQcJudul('');
        setQcPenjelasanList(['']);
        setQcDetailList(['']);
        setFormSuccess(
          `${generated.length} soal Quality Check "${cleanJudul}" berhasil ditambahkan!`
        );
        setShowInputForm(false);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan soal Quality Check.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (isPromoCategory(qKategori) && promoMode) {
      const cleanPromo = promoNama.trim();
      if (cleanPromo.length < 2) {
        setFormError('Nama Promo minimal 2 karakter.');
        return;
      }
      const cleanDesc = promoDescription.trim();
      const termsClean = promoTermsList.map((t) => t.trim()).filter(Boolean);
      if (!cleanDesc && termsClean.length === 0) {
        setFormError('Isi minimal Description atau satu Term & Condition.');
        return;
      }

      setSaving(true);
      try {
        const generated = buildPromoCompetencyQuestions(
          {
            namaPromo: cleanPromo,
            description: cleanDesc,
            terms: termsClean,
          },
          {
            examKategoriId: qKategori,
            createdBy: userUid || 'local_staff',
            targetRole: qTargetRole,
          }
        );

        if (isAdmin && userUid) {
          const localFallback: QuestionItem[] = [];
          for (const q of generated) {
            try {
              await addDoc(collection(db, 'custom_questions'), {
                category: q.category,
                kategori: qKategori,
                topic: q.topic.slice(0, 80),
                question: q.question.slice(0, 500),
                options: q.options.map((o) => (o.trim() || '-').slice(0, 200)),
                correctIndex: q.correctIndex,
                explanation: q.explanation.slice(0, 500),
                targetRole: q.targetRole,
                isActive: true,
                createdBy: userUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch {
              localFallback.push(q);
            }
          }
          if (localFallback.length > 0) addLocalPdfQuestions(localFallback);
        } else {
          addLocalPdfQuestions(generated);
        }

        setPromoNama('');
        setPromoDescription('');
        setPromoTermsList(['']);
        setFormSuccess(
          `${generated.length} soal Essay AI Promotion "${cleanPromo}" berhasil ditambahkan!`
        );
        setShowInputForm(false);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan soal Promotion.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const isStructuredMenuKat = qKategori === 'NPD' || qKategori === 'EM';
    if (isStructuredMenuKat && npdMode) {
      const cleanMenu = npdNamaMenu.trim();
      if (cleanMenu.length < 2) {
        setFormError('Nama Menu minimal 2 karakter.');
        return;
      }
      const joinedBahan = npdBahanBakuList.map((s) => s.trim()).filter(Boolean).join(', ');
      const joinedGarnish = npdGarnishList.map((s) => s.trim()).filter(Boolean).join(', ');
      const joinedCritical = npdCriticalPointList.map((s) => s.trim()).filter(Boolean).join('; ');
      if (
        !npdDescriptionMenu.trim() &&
        !npdAlatSaji.trim() &&
        !npdServingMethode.trim() &&
        !joinedBahan &&
        !joinedGarnish &&
        !npdSideDish.trim() &&
        !joinedCritical
      ) {
        setFormError(
          'Isi minimal satu komponen bahan kompetensi (Description Menu, Alat Saji, Serving Methode, Bahan Baku, Garnish, Side Dish, atau Critical Point).'
        );
        return;
      }

      setSaving(true);
      try {
        const generated = buildNpdCompetencyQuestions(
          [
            {
              namaMenu: cleanMenu,
              descriptionMenu: npdDescriptionMenu.trim(),
              alatSaji: npdAlatSaji.trim(),
              servingMethode: npdServingMethode.trim(),
              bahanBaku: joinedBahan,
              garnish: joinedGarnish,
              sideDish: npdSideDish.trim(),
              criticalPoint: joinedCritical,
            },
          ],
          {
            examKategoriId: qKategori,
            createdBy: userUid || 'local_staff',
            targetRole: qTargetRole,
          }
        );

        if (isAdmin && userUid) {
          const localFallback: QuestionItem[] = [];
          for (const q of generated) {
            try {
              await addDoc(collection(db, 'custom_questions'), {
                category: q.category,
                kategori: qKategori,
                topic: q.topic.slice(0, 80),
                question: q.question.slice(0, 500),
                options: q.options.map((o) => (o.trim() || '-').slice(0, 200)),
                correctIndex: q.correctIndex,
                explanation: q.explanation.slice(0, 500),
                targetRole: q.targetRole,
                isActive: true,
                createdBy: userUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } catch {
              localFallback.push(q);
            }
          }
          if (localFallback.length > 0) addLocalPdfQuestions(localFallback);
        } else {
          addLocalPdfQuestions(generated);
        }

        setNpdNamaMenu('');
        setNpdDescriptionMenu('');
        setNpdAlatSaji('');
        setNpdServingMethode('');
        setNpdBahanBakuList(['']);
        setNpdGarnishList(['']);
        setNpdSideDish('');
        setNpdCriticalPointList(['']);
        setFormSuccess(
          `${generated.length} soal bahan kompetensi ${qKategori === 'EM' ? 'Enchancment Menu' : 'NPD'} "${cleanMenu}" berhasil ditambahkan!`
        );
        setShowInputForm(false);
      } catch (err) {
        setFormError(err instanceof Error ? err.message : 'Gagal menyimpan soal.');
      } finally {
        setSaving(false);
      }
      return;
    }

    const cleanTopic = qTopic.trim();
    const cleanQuestion = qPrompt.trim();
    if (cleanTopic.length < 2) {
      setFormError('Topik soal minimal 2 karakter.');
      return;
    }
    if (cleanQuestion.length < 10) {
      setFormError('Pertanyaan minimal 10 karakter.');
      return;
    }

    let options: [string, string, string, string];
    let correctIndex = 0;
    let explanation = '';

    if (qType === 'essay') {
      const cleanRef = qReference.trim();
      if (cleanRef.length < 10) {
        setFormError('Referensi jawaban resmi untuk analisa AI minimal 10 karakter.');
        return;
      }
      options = ESSAY_PLACEHOLDER_OPTIONS;
      correctIndex = 0;
      explanation = `[ESSAY_REF]${cleanRef}`.slice(0, 500);
    } else {
      const opts = [qOpt0.trim(), qOpt1.trim(), qOpt2.trim(), qOpt3.trim()];
      if (opts.some((o) => o.length < 1)) {
        setFormError('Keempat pilihan jawaban (A–D) wajib diisi.');
        return;
      }
      const cleanExp = qExplanation.trim();
      if (cleanExp.length < 5) {
        setFormError('Pembahasan SOP minimal 5 karakter.');
        return;
      }
      options = [
        opts[0].slice(0, 200),
        opts[1].slice(0, 200),
        opts[2].slice(0, 200),
        opts[3].slice(0, 200),
      ];
      correctIndex = qCorrect;
      explanation = cleanExp.slice(0, 500);
    }

    setSaving(true);
    try {
      const newLocalId = `soal_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (isAdmin && userUid) {
        await addDoc(collection(db, 'custom_questions'), {
          category: qCategory,
          kategori: (qKategori || 'PK').slice(0, 40),
          topic: cleanTopic.slice(0, 80),
          question: cleanQuestion.slice(0, 500),
          options,
          correctIndex,
          explanation,
          targetRole: qTargetRole,
          isActive: true,
          createdBy: userUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        addLocalPdfQuestions([
          {
            id: newLocalId,
            category: qCategory,
            kategori: qKategori || 'PK',
            type: qType,
            topic: cleanTopic.slice(0, 80),
            question: cleanQuestion.slice(0, 500),
            options,
            correctIndex,
            explanation,
            referenceText: qType === 'essay' ? qReference.trim().slice(0, 480) : undefined,
            targetRole: qTargetRole,
            isCustom: true,
            isActive: true,
            createdBy: userUid || 'local_staff',
          },
        ]);
      }

      setQTopic('');
      setQPrompt('');
      setQOpt0('');
      setQOpt1('');
      setQOpt2('');
      setQOpt3('');
      setQCorrect(0);
      setQExplanation('');
      setQReference('');
      setFormSuccess('Soal berhasil ditambahkan ke Bank Soal Uji Kompetensi!');
      setShowInputForm(false);
    } catch (err) {
      if (err instanceof Error) {
        setFormError(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, 'custom_questions');
      }
    } finally {
      setSaving(false);
    }
  };

  const isLocalOnlyQuestion = (id: string) =>
    localPdfQuestions.some((lq) => lq.id === id) &&
    !customQuestions.some((cq) => cq.id === id);

  const handleToggleActive = async (q: QuestionItem) => {
    if (isLocalOnlyQuestion(q.id)) {
      toggleLocalPdfQuestion(q.id);
      return;
    }
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'custom_questions', q.id), {
        isActive: !q.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `custom_questions/${q.id}`);
    }
  };

  const handleDelete = async (q: QuestionItem) => {
    if (isLocalOnlyQuestion(q.id)) {
      deleteLocalPdfQuestion(q.id);
      return;
    }
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'custom_questions', q.id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `custom_questions/${q.id}`);
    }
  };

  return (
    <div id="p-soal" className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-800 pb-5">
        <div>
          <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
            Justus Steakhouse · Bank Soal Aktif ({allQuestions.length} Soal)
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
            📝 Soal Uji Kompetensi
          </h2>
          <p className="text-sm text-stone-400 mt-1 max-w-2xl">
            Daftar soal uji kompetensi dari 42 langkah SOS maupun kategori tambahan (termasuk Promotion Essay AI). Tambahkan soal baru melalui tombol Input Soal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            id="btn-input-soal"
            onClick={() => {
              setShowInputForm((prev) => !prev);
              setFormError('');
              setFormSuccess('');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            {showInputForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showInputForm ? 'Tutup Input Soal' : 'Input Soal'}</span>
          </button>

          <button
            type="button"
            onClick={onStartExam}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#181614] border border-stone-700 hover:border-amber-500 text-stone-100 font-medium text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-amber-400" />
            <span>Mulai Uji Kompetensi</span>
          </button>
        </div>
      </div>

      {formSuccess && (
        <div className="p-3.5 rounded-lg bg-emerald-950/45 border border-emerald-700 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <span>{formSuccess}</span>
          <button
            type="button"
            onClick={() => setFormSuccess('')}
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toggleable Input Soal Form */}
      {showInputForm && (
        <form
          onSubmit={handleSubmitInputSoal}
          className="bg-[#181614] border border-amber-600/50 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-stone-800 pb-3">
            <h3 className="text-base font-semibold text-stone-100">
              Input Soal Uji Kompetensi Baru
            </h3>
            <button
              type="button"
              onClick={() => setShowInputForm(false)}
              className="text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label htmlFor="input-soal-kategori" className="block text-xs text-stone-400 mb-1">
                Kategori Soal
              </label>
              <select
                id="input-soal-kategori"
                value={qKategori}
                onChange={(e) => handleKategoriChange(e.target.value)}
                disabled={activeKategoriList.length === 0}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              >
                {activeKategoriList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="input-soal-tipe" className="block text-xs text-stone-400 mb-1">
                Tipe Soal
              </label>
              <select
                id="input-soal-tipe"
                value={qType}
                onChange={(e) => setQType(e.target.value as 'mc' | 'essay')}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              >
                <option value="mc">Pilihan Ganda (A–D)</option>
                <option value="essay">Essay (Analisa AI)</option>
              </select>
            </div>

            <div>
              <label htmlFor="input-soal-pilar" className="block text-xs text-stone-400 mb-1">
                Pilar
              </label>
              <select
                id="input-soal-pilar"
                value={qCategory}
                onChange={(e) =>
                  setQCategory(e.target.value as 'Plat Calibrasi' | 'Productions Knowledge')
                }
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100"
              >
                <option value="Productions Knowledge">Productions Knowledge</option>
                <option value="Plat Calibrasi">Plat Calibrasi</option>
              </select>
            </div>

            <div>
              <label htmlFor="input-soal-role" className="block text-xs text-stone-400 mb-1">
                Target Jabatan
              </label>
              <select
                id="input-soal-role"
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

          {isQcCategory(qKategori) && (
            <div className="flex flex-wrap items-center gap-2 bg-[#12100e] border border-stone-800 rounded-lg p-2">
              <button
                type="button"
                onClick={() => setQcMode(true)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  qcMode ? 'bg-emerald-600 text-white' : 'text-stone-300 hover:text-white'
                }`}
              >
                Input Quality Check (Multi Penjelasan &amp; Detail)
              </button>
              <button
                type="button"
                onClick={() => setQcMode(false)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  !qcMode ? 'bg-amber-600 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                Soal Satuan Manual
              </button>
            </div>
          )}

          {isPromoCategory(qKategori) && (
            <div className="flex flex-wrap items-center gap-2 bg-[#12100e] border border-stone-800 rounded-lg p-2">
              <button
                type="button"
                onClick={() => setPromoMode(true)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  promoMode ? 'bg-purple-600 text-white' : 'text-stone-300 hover:text-white'
                }`}
              >
                Input Promotion (Description &amp; Term &amp; Condition)
              </button>
              <button
                type="button"
                onClick={() => setPromoMode(false)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  !promoMode ? 'bg-amber-600 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                Soal Satuan Manual
              </button>
            </div>
          )}

          {(qKategori === 'NPD' || qKategori === 'EM') && (
            <div className="flex flex-wrap items-center gap-2 bg-[#12100e] border border-stone-800 rounded-lg p-2">
              <button
                type="button"
                onClick={() => setNpdMode(true)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  npdMode ? 'bg-amber-600 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                Input Bahan Kompetensi {qKategori === 'EM' ? 'Enchancment Menu' : 'NPD'} (8 Komponen)
              </button>
              <button
                type="button"
                onClick={() => setNpdMode(false)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  !npdMode ? 'bg-amber-600 text-stone-950' : 'text-stone-300 hover:text-white'
                }`}
              >
                Soal Satuan Manual
              </button>
            </div>
          )}

          {isQcCategory(qKategori) && qcMode ? (
            <div className="space-y-4 bg-[#12100e]/60 border border-emerald-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-emerald-300">
                Isi detail Quality Check berikut — Anda dapat menambahkan lebih dari 1 Penjelasan dan lebih dari 1 Detail:
              </p>

              <div>
                <label htmlFor="soal-qc-judul" className="block text-xs text-stone-300 mb-1">
                  Judul Quality Check
                </label>
                <input
                  id="soal-qc-judul"
                  type="text"
                  required
                  maxLength={120}
                  value={qcJudul}
                  onChange={(e) => setQcJudul(e.target.value)}
                  placeholder="Contoh: 4 Quality Check Sebelum Penyajian"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Multiple Penjelasan */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs text-stone-300">
                    Penjelasan ({qcPenjelasanList.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setQcPenjelasanList((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-emerald-600 hover:text-white text-emerald-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Penjelasan</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {qcPenjelasanList.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={250}
                        value={val}
                        onChange={(e) =>
                          setQcPenjelasanList((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`Penjelasan ${idx + 1}...`}
                        className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
                      />
                      {qcPenjelasanList.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQcPenjelasanList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus penjelasan ${idx + 1}`}
                          className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Multiple Detail */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs text-stone-300">
                    Detail ({qcDetailList.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setQcDetailList((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-emerald-600 hover:text-white text-emerald-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Detail</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {qcDetailList.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={250}
                        value={val}
                        onChange={(e) =>
                          setQcDetailList((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`Detail ${idx + 1}...`}
                        className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-emerald-500"
                      />
                      {qcDetailList.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setQcDetailList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus detail ${idx + 1}`}
                          className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : isPromoCategory(qKategori) && promoMode ? (
            <div className="space-y-3 bg-[#12100e]/60 border border-purple-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-purple-300">
                Isi detail Promotion berikut untuk otomatis membuat soal Essay Uji Kompetensi (Analisa AI):
              </p>

              <div>
                <label htmlFor="soal-promo-nama" className="block text-xs text-stone-300 mb-1">
                  Nama Promo
                </label>
                <input
                  id="soal-promo-nama"
                  type="text"
                  required
                  maxLength={120}
                  value={promoNama}
                  onChange={(e) => setPromoNama(e.target.value)}
                  placeholder="Contoh: Promo Payday Diskon 20% Steak Pilihan"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label htmlFor="soal-promo-desc" className="block text-xs text-stone-300 mb-1">
                  Description
                </label>
                <textarea
                  id="soal-promo-desc"
                  rows={2}
                  maxLength={500}
                  value={promoDescription}
                  onChange={(e) => setPromoDescription(e.target.value)}
                  placeholder="Detail penawaran, diskon, benefit, atau paket menu promo..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs text-stone-300">
                    Term &amp; Condition ({promoTermsList.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setPromoTermsList((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-purple-600 hover:text-white text-purple-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Term &amp; Condition</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {promoTermsList.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={val}
                        onChange={(e) =>
                          setPromoTermsList((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`Term & Condition ${idx + 1} (cth: Berlaku khusus dine-in Senin–Jumat)`}
                        className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-purple-500"
                      />
                      {promoTermsList.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPromoTermsList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus term & condition ${idx + 1}`}
                          className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (qKategori === 'NPD' || qKategori === 'EM') && npdMode ? (
            <div className="space-y-3 bg-[#12100e]/60 border border-amber-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-amber-400">
                Isi komponen menu {qKategori === 'EM' ? 'Enchancment Menu' : 'NPD'} berikut untuk otomatis membuat soal uji kompetensi (Nama Menu, Description Menu, Alat Saji, Serving Methode, Bahan Baku, Garnish, Side Dish, Critical Point):
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="soal-npd-nama" className="block text-xs text-stone-300 mb-1">
                    Nama Menu
                  </label>
                  <input
                    id="soal-npd-nama"
                    type="text"
                    required
                    maxLength={120}
                    value={npdNamaMenu}
                    onChange={(e) => setNpdNamaMenu(e.target.value)}
                    placeholder="Contoh: Smoked Wagyu Ribeye Truffle"
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label htmlFor="soal-npd-alat" className="block text-xs text-stone-300 mb-1">
                    Alat Saji
                  </label>
                  <input
                    id="soal-npd-alat"
                    type="text"
                    maxLength={250}
                    value={npdAlatSaji}
                    onChange={(e) => setNpdAlatSaji(e.target.value)}
                    placeholder="Contoh: Hot Plate Oval + Steak Knife"
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="soal-npd-desc" className="block text-xs text-stone-300 mb-1">
                  Description Menu
                </label>
                <textarea
                  id="soal-npd-desc"
                  rows={2}
                  maxLength={400}
                  value={npdDescriptionMenu}
                  onChange={(e) => setNpdDescriptionMenu(e.target.value)}
                  placeholder="Deskripsi rasa, karakter daging/hidangan, dan penjelasan kepada tamu..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label htmlFor="soal-npd-serving" className="block text-xs text-stone-300 mb-1">
                  Serving Methode
                </label>
                <input
                  id="soal-npd-serving"
                  type="text"
                  maxLength={300}
                  value={npdServingMethode}
                  onChange={(e) => setNpdServingMethode(e.target.value)}
                  placeholder="Cara & urutan penyajian..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Multiple Bahan Baku */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs text-stone-300">
                      Bahan Baku ({npdBahanBakuList.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNpdBahanBakuList((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-amber-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah Bahan Baku</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {npdBahanBakuList.map((val, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={150}
                          value={val}
                          onChange={(e) =>
                            setNpdBahanBakuList((prev) =>
                              prev.map((item, i) => (i === idx ? e.target.value : item))
                            )
                          }
                          placeholder={`Bahan Baku ${idx + 1}...`}
                          className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                        />
                        {npdBahanBakuList.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNpdBahanBakuList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Hapus bahan baku ${idx + 1}`}
                            className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Multiple Garnish */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs text-stone-300">
                      Garnish ({npdGarnishList.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNpdGarnishList((prev) => [...prev, ''])}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-amber-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tambah Garnish</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {npdGarnishList.map((val, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          maxLength={150}
                          value={val}
                          onChange={(e) =>
                            setNpdGarnishList((prev) =>
                              prev.map((item, i) => (i === idx ? e.target.value : item))
                            )
                          }
                          placeholder={`Garnish ${idx + 1}...`}
                          className="flex-1 bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                        />
                        {npdGarnishList.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setNpdGarnishList((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Hapus garnish ${idx + 1}`}
                            className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="soal-npd-side" className="block text-xs text-stone-300 mb-1">
                  Side Dish
                </label>
                <input
                  id="soal-npd-side"
                  type="text"
                  maxLength={250}
                  value={npdSideDish}
                  onChange={(e) => setNpdSideDish(e.target.value)}
                  placeholder="Contoh: Truffle Mashed Potato / French Fries"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Multiple Critical Point */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs text-stone-300">
                    Critical Point ({npdCriticalPointList.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNpdCriticalPointList((prev) => [...prev, ''])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-amber-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Critical Point</span>
                  </button>
                </div>
                <div className="space-y-2">
                  {npdCriticalPointList.map((val, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={200}
                        value={val}
                        onChange={(e) =>
                          setNpdCriticalPointList((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder={`Critical Point ${idx + 1} (cth: Suhu inti Medium Rare 54°C, resting 5 menit)`}
                        className="flex-1 bg-[#12100e] border border-amber-700/60 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                      {npdCriticalPointList.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setNpdCriticalPointList((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus critical point ${idx + 1}`}
                          className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="input-soal-topik" className="block text-xs text-stone-400 mb-1">
                  Topik / Judul Materi
                </label>
                <input
                  id="input-soal-topik"
                  type="text"
                  required
                  maxLength={80}
                  value={qTopic}
                  onChange={(e) => setQTopic(e.target.value)}
                  placeholder="Contoh: Promo Steak Weekend · Description & Term Condition"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label htmlFor="input-soal-pertanyaan" className="block text-xs text-stone-400 mb-1">
                  Pertanyaan Soal
                </label>
                <textarea
                  id="input-soal-pertanyaan"
                  rows={3}
                  required
                  maxLength={500}
                  value={qPrompt}
                  onChange={(e) => setQPrompt(e.target.value)}
                  placeholder="Tuliskan pertanyaan uji kompetensi untuk staff..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              {qType === 'essay' ? (
                <div>
                  <label htmlFor="input-soal-ref" className="block text-xs text-stone-400 mb-1">
                    Kunci Referensi Resmi (Acuan Analisa Ketepatan AI)
                  </label>
                  <textarea
                    id="input-soal-ref"
                    rows={3}
                    required
                    maxLength={480}
                    value={qReference}
                    onChange={(e) => setQReference(e.target.value)}
                    placeholder="Nama Promo, Description (penawaran/diskon/benefit), serta Term & Condition yang wajib disebutkan staff..."
                    className="w-full bg-[#12100e] border border-purple-700/60 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-purple-500"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label className="block text-xs text-stone-400">
                      Pilihan Jawaban (A–D) — pilih radio di kiri untuk kunci benar
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {[
                        { label: 'A', val: qOpt0, set: setQOpt0 },
                        { label: 'B', val: qOpt1, set: setQOpt1 },
                        { label: 'C', val: qOpt2, set: setQOpt2 },
                        { label: 'D', val: qOpt3, set: setQOpt3 },
                      ].map((item, idx) => (
                        <div key={item.label} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="inputSoalCorrect"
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
                    </div>
                  </div>

                  <div>
                    <label htmlFor="input-soal-exp" className="block text-xs text-stone-400 mb-1">
                      Pembahasan SOP
                    </label>
                    <textarea
                      id="input-soal-exp"
                      rows={2}
                      required
                      maxLength={500}
                      value={qExplanation}
                      onChange={(e) => setQExplanation(e.target.value)}
                      placeholder="Penjelasan standar operasional yang benar..."
                      className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100"
                    />
                  </div>
                </>
              )}
            </>
          )}

          {formError && <p className="text-xs text-red-400">{formError}</p>}

          <div className="flex justify-end gap-2 pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setShowInputForm(false)}
              className="px-4 py-2 border border-stone-700 text-stone-300 text-xs rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Soal'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Category Filter */}
      <div className="bg-[#181614] border border-stone-800 rounded-xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari pertanyaan, topik, atau kata kunci..."
            className="w-full bg-[#12100e] border border-stone-700 rounded-lg pl-10 pr-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          />
        </div>

        <select
          aria-label="Filter Kategori Soal Uji Kompetensi"
          value={filterKategori}
          onChange={(e) => setFilterKategori(e.target.value)}
          className="bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500 sm:w-64"
        >
          <option value="ALL">Semua Soal ({allQuestions.length})</option>
          <option value="SOS_CORE">
            42 Soal SOS General Service ({SOAL_SOS_QUESTIONS.length})
          </option>
          {kategoriList.map((k) => {
            const count = allExtraQuestions.filter((q) => (q.kategori || 'PK') === k.id).length;
            return (
              <option key={k.id} value={k.id}>
                {k.nama} ({count})
              </option>
            );
          })}
        </select>
      </div>

      {/* #soalBox List */}
      <div id="soalBox" className="space-y-3">
        {filteredQuestions.length === 0 ? (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-3">
            <FileQuestion className="w-8 h-8 text-stone-600 mx-auto" />
            <p className="text-xs text-stone-400">
              Belum ada soal pada filter ini. Klik tombol <span className="text-amber-400 font-semibold">Input Soal</span> untuk menambahkan soal baru.
            </p>
          </div>
        ) : (
          filteredQuestions.map((q, idx) => {
            const isEssay =
              q.type === 'essay' || (q.explanation || '').startsWith('[ESSAY_REF]');
            const katLabel = q.isCustom
              ? kategoriById(q.kategori || 'PK', kategoriList).nama
              : 'SOS General Service';
            const canManage = q.isCustom && (isLocalOnlyQuestion(q.id) || isAdmin);
            const cleanRef = (q.referenceText || q.explanation || '').replace(
              /^\[ESSAY_REF\]\s*/,
              ''
            );

            return (
              <div
                key={q.id}
                className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-stone-400">
                      <span className="font-mono text-stone-500">#{idx + 1}</span>
                      <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                        {katLabel}
                      </span>
                      {isEssay && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-950/60 border border-purple-700/60 text-purple-200 font-medium">
                          <Sparkles className="w-3 h-3" />
                          <span>Essay · AI</span>
                        </span>
                      )}
                      <span>·</span>
                      <span className="text-amber-500">{q.category}</span>
                      <span>·</span>
                      <span>{q.topic}</span>
                      <span>·</span>
                      <span>Target: {q.targetRole}</span>
                    </div>
                    <p className="text-sm font-medium text-stone-100 leading-relaxed">
                      {q.question}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(q)}
                        className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                          q.isActive !== false
                            ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-700/60'
                            : 'bg-stone-800 text-stone-400 border border-stone-700'
                        }`}
                      >
                        {q.isActive !== false ? 'Aktif' : 'Nonaktif'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(q)}
                        aria-label="Hapus soal"
                        className="p-1 text-stone-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                {isEssay ? (
                  <p className="text-xs text-purple-200/90 bg-[#12100e] border border-stone-800 rounded-lg p-2.5">
                    <span className="font-semibold text-purple-300">Referensi AI: </span>
                    {cleanRef}
                  </p>
                ) : (
                  <div className="text-xs text-stone-400 space-y-1">
                    <p>
                      <span className="text-emerald-400 font-medium">Kunci: </span>
                      <span className="text-stone-200">{q.options[q.correctIndex]}</span>
                    </p>
                    {q.explanation && (
                      <p className="text-stone-500 leading-relaxed">{q.explanation}</p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
