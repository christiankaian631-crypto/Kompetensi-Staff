import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  FileText,
  FileUp,
  FolderOpen,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { SOS_CHAPTERS, SOS_LAST_UPDATED } from '../data/sosCurriculum';
import {
  addLocalPdfQuestions,
  buildNpdCompetencyQuestions,
  buildPromoCompetencyQuestions,
  buildQualityCheckQuestions,
  generateQuestionsFromPdfText,
  resolveExamKategoriFromMateri,
} from '../data/pdfQuestions';
import { deletePdfBinary, savePdfBinary } from '../data/pdfStorage';
import { PdfPhysicalViewer } from './PdfPhysicalViewer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface KategoriMateri {
  id: string;
  nama: string;
}

interface MateriItem {
  id: string;
  judul: string;
  kategori: string;
  deskripsi: string;
  konten: string;
  fileName?: string;
  pageCount?: number;
  hasPdfFile?: boolean;
  createdAt: string;
}

const STORAGE_KEY = 'justus_sos_mastered_steps_v1';
const KATEGORI_MATERI_KEY = 'sos_kategori_materi';
const MATERI_ITEMS_KEY = 'justus_materi_items_v1';

const DEFAULT_KATEGORI_MATERI: KategoriMateri[] = [
  { id: 'SOS', nama: 'Materi SOS' },
  { id: 'PROMO', nama: 'Promotion' },
  { id: 'PKM', nama: 'Product Knowledge Menu' },
  { id: 'NPD', nama: 'New Product Development' },
  { id: 'EM', nama: 'Enchancment Menu' },
  { id: 'BUDAYA', nama: 'Budaya Kerja Visi & Misi' },
  { id: 'P5', nama: 'P5' },
  { id: '3P', nama: '3 P' },
  { id: 'SPK3', nama: 'SPK3' },
  { id: 'HAK', nama: 'Hak & Kewajiban' },
  { id: 'QC4', nama: '4 Quality Check' },
  { id: 'SAJI', nama: 'Standart Penyajian' },
];

const loadKategoriMateri = (): KategoriMateri[] => {
  try {
    const raw = localStorage.getItem(KATEGORI_MATERI_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((k) => ({
        id: String(k?.id || '').trim() || 'SOS',
        nama: String(k?.nama || k?.id || 'Materi').trim(),
      }));
    }
  } catch {
    // ignore storage read error
  }
  try {
    localStorage.setItem(KATEGORI_MATERI_KEY, JSON.stringify(DEFAULT_KATEGORI_MATERI));
  } catch {
    // ignore
  }
  return DEFAULT_KATEGORI_MATERI;
};

const loadMateriItems = (): MateriItem[] => {
  try {
    const raw = localStorage.getItem(MATERI_ITEMS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      return parsed.map((m) => ({
        id: String(m?.id || Date.now()),
        judul: String(m?.judul || '').trim(),
        kategori: String(m?.kategori || 'SOS').trim() || 'SOS',
        deskripsi: String(m?.deskripsi || ''),
        konten: String(m?.konten || ''),
        fileName: m?.fileName ? String(m.fileName) : undefined,
        pageCount: typeof m?.pageCount === 'number' ? m.pageCount : undefined,
        hasPdfFile: Boolean(m?.hasPdfFile),
        createdAt: String(m?.createdAt || ''),
      }));
    }
  } catch {
    // ignore
  }
  return [];
};

interface SosMaterialsViewProps {
  userUid?: string | null;
  isAdmin?: boolean;
  onStartExam?: () => void;
}

export const SosMaterialsView: React.FC<SosMaterialsViewProps> = ({
  userUid = null,
  isAdmin = false,
  onStartExam,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [chapterFilter, setChapterFilter] = useState('ALL');
  const [filterMateriKategori, setFilterMateriKategori] = useState('');

  const [kategoriMateri, setKategoriMateri] = useState<KategoriMateri[]>(loadKategoriMateri);
  const [materiList, setMateriList] = useState<MateriItem[]>(loadMateriItems);

  // Add / Edit Materi Form & Kategori Manager visibility
  const materiFormRef = useRef<HTMLFormElement | null>(null);
  const [showAddMateri, setShowAddMateri] = useState(false);
  const [editingMateriId, setEditingMateriId] = useState<string | null>(null);
  const [editFreeTextMode, setEditFreeTextMode] = useState(false);
  const [regenerateOnEdit, setRegenerateOnEdit] = useState(false);
  const [showManageKat, setShowManageKat] = useState(false);
  const [newJudul, setNewJudul] = useState('');
  const [newKategori, setNewKategori] = useState('SOS');
  const [newDeskripsi, setNewDeskripsi] = useState('');
  const [newKonten, setNewKonten] = useState('');
  // 8 Bahan Kompetensi New Product Development (NPD) & Enchancment Menu (EM)
  const [npdNamaMenu, setNpdNamaMenu] = useState('');
  const [npdDescriptionMenu, setNpdDescriptionMenu] = useState('');
  const [npdAlatSaji, setNpdAlatSaji] = useState('');
  const [npdServingMethode, setNpdServingMethode] = useState('');
  const [npdBahanBakuList, setNpdBahanBakuList] = useState<string[]>(['']);
  const [npdGarnishList, setNpdGarnishList] = useState<string[]>(['']);
  const [npdSideDish, setNpdSideDish] = useState('');
  const [npdCriticalPointList, setNpdCriticalPointList] = useState<string[]>(['']);
  // Promotion (PROMO) structured inputs
  const [promoNama, setPromoNama] = useState('');
  const [promoDescription, setPromoDescription] = useState('');
  const [promoTermsList, setPromoTermsList] = useState<string[]>(['']);
  // Quality Check (QC4) structured inputs
  const [qcJudul, setQcJudul] = useState('');
  const [qcPenjelasanList, setQcPenjelasanList] = useState<string[]>(['']);
  const [qcDetailList, setQcDetailList] = useState<string[]>(['']);
  const [newKatNama, setNewKatNama] = useState('');
  const [confirmDeleteKatId, setConfirmDeleteKatId] = useState<string | null>(null);
  const [openedMateri, setOpenedMateri] = useState<MateriItem | null>(null);
  const [modalViewMode, setModalViewMode] = useState<'pdf' | 'text'>('pdf');
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'idle' | 'loading' | 'success' | 'error';
    message: string;
    createdMateri?: MateriItem;
  }>({ type: 'idle', message: '' });

  const [masteredCodes, setMasteredCodes] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(masteredCodes));
    } catch {
      // Ignore storage quota errors
    }
  }, [masteredCodes]);

  const saveKategoriMateri = (next: KategoriMateri[]) => {
    setKategoriMateri(next);
    try {
      localStorage.setItem(KATEGORI_MATERI_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const saveMateriList = (next: MateriItem[]) => {
    setMateriList(next);
    try {
      localStorage.setItem(MATERI_ITEMS_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const materiKategoriById = (id: string): KategoriMateri =>
    kategoriMateri.find((k) => k.id === id) || { id, nama: id || 'Materi SOS' };

  const isQcMateriKategori = (katId: string): boolean => {
    const nama = materiKategoriById(katId).nama.toLowerCase();
    return katId === 'QC4' || nama.includes('quality check');
  };

  const resetMateriForm = () => {
    setEditingMateriId(null);
    setEditFreeTextMode(false);
    setRegenerateOnEdit(false);
    setNewJudul('');
    setNewDeskripsi('');
    setNewKonten('');
    setNpdNamaMenu('');
    setNpdDescriptionMenu('');
    setNpdAlatSaji('');
    setNpdServingMethode('');
    setNpdBahanBakuList(['']);
    setNpdGarnishList(['']);
    setNpdSideDish('');
    setNpdCriticalPointList(['']);
    setPromoNama('');
    setPromoDescription('');
    setPromoTermsList(['']);
    setQcJudul('');
    setQcPenjelasanList(['']);
    setQcDetailList(['']);
  };

  const extractFieldValue = (konten: string, label: string): string => {
    const regex = new RegExp(`^${label}\\s*:\\s*(.*)$`, 'im');
    const match = konten.match(regex);
    if (!match) return '';
    const val = match[1].trim();
    return val === '-' ? '' : val;
  };

  const extractPromoTerms = (konten: string): string[] => {
    const tcMatch = konten.match(
      /(?:TERM\s*&\s*CONDITION|TERMS?\s*&\s*CONDITIONS?|SYARAT\s*&\s*KETENTUAN)\s*:\s*([\s\S]*)$/i
    );
    if (!tcMatch) return [];
    const block = tcMatch[1].trim();
    if (!block || block === '-') return [];
    return block
      .split(/\n+|;\s*/)
      .map((line) => line.replace(/^[-*•▪◦●\d.)\s]+/, '').trim())
      .filter((line) => line && line !== '-');
  };

  const extractBulletSection = (konten: string, labelRegex: RegExp): string[] => {
    const match = konten.match(labelRegex);
    if (!match) return [];
    const block = match[1].trim();
    if (!block || block === '-') return [];
    return block
      .split(/\n+|;\s*/)
      .map((line) => line.replace(/^[-*•▪◦●\d.)\s]+/, '').trim())
      .filter((line) => line && line !== '-');
  };

  const handleStartEditMateri = (m: MateriItem) => {
    const isMenuKat = m.kategori === 'NPD' || m.kategori === 'EM';
    const isPromoKat = m.kategori === 'PROMO';
    const isQcKat = isQcMateriKategori(m.kategori);
    const hasStructuredLabels =
      isMenuKat &&
      /(?:^|\n)\s*(?:NAMA MENU|DESCRIPTION MENU|ALAT SAJI|SERVING METHODE|BAHAN BAKU|GARNISH|SIDE DISH|CRITICAL POINT)\s*:/i.test(
        m.konten || ''
      );
    const hasPromoLabels =
      isPromoKat &&
      /(?:^|\n)\s*(?:NAMA PROMO|DESCRIPTION|TERM\s*&\s*CONDITION)\s*:/i.test(m.konten || '');
    const hasQcLabels =
      isQcKat &&
      /(?:^|\n)\s*(?:QUALITY CHECK|PENJELASAN|DETAIL)\s*:/i.test(m.konten || '');

    setEditingMateriId(m.id);
    setNewKategori(m.kategori || 'SOS');
    setRegenerateOnEdit(false);

    if (isMenuKat && (hasStructuredLabels || (!m.fileName && !m.hasPdfFile))) {
      setEditFreeTextMode(false);
      const parsedNama = extractFieldValue(m.konten, 'NAMA MENU') || m.judul;
      const parsedDesc = extractFieldValue(m.konten, 'DESCRIPTION MENU') || m.deskripsi || '';
      const parsedAlat = extractFieldValue(m.konten, 'ALAT SAJI');
      const parsedServing = extractFieldValue(m.konten, 'SERVING METHODE');
      const parsedBahan = extractFieldValue(m.konten, 'BAHAN BAKU');
      const parsedGarnish = extractFieldValue(m.konten, 'GARNISH');
      const parsedSide = extractFieldValue(m.konten, 'SIDE DISH');
      const parsedCritical = extractFieldValue(m.konten, 'CRITICAL POINT');

      const bahanArr = parsedBahan
        .split(/\s*[,;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      const garnishArr = parsedGarnish
        .split(/\s*[,;]\s*/)
        .map((s) => s.trim())
        .filter(Boolean);
      const criticalArr = parsedCritical
        .split(/\s*(?:;|\n+)\s*/)
        .map((s) => s.trim())
        .filter(Boolean);

      setNpdNamaMenu(parsedNama);
      setNpdDescriptionMenu(parsedDesc);
      setNpdAlatSaji(parsedAlat);
      setNpdServingMethode(parsedServing);
      setNpdBahanBakuList(bahanArr.length > 0 ? bahanArr : ['']);
      setNpdGarnishList(garnishArr.length > 0 ? garnishArr : ['']);
      setNpdSideDish(parsedSide);
      setNpdCriticalPointList(criticalArr.length > 0 ? criticalArr : ['']);
      setNewJudul(m.judul);
      setNewDeskripsi(m.deskripsi);
      setNewKonten(m.konten);
    } else if (isPromoKat && (hasPromoLabels || (!m.fileName && !m.hasPdfFile))) {
      setEditFreeTextMode(false);
      const parsedNama = extractFieldValue(m.konten, 'NAMA PROMO') || m.judul;
      const descMatch = m.konten.match(
        /DESCRIPTION\s*:\s*([\s\S]*?)(?=\n\s*(?:TERM\s*&\s*CONDITION|TERMS?\s*&\s*CONDITIONS?|SYARAT\s*&\s*KETENTUAN)\s*:|$)/i
      );
      const parsedDesc = descMatch
        ? descMatch[1].trim() === '-'
          ? ''
          : descMatch[1].trim()
        : m.deskripsi || '';
      const parsedTerms = extractPromoTerms(m.konten);

      setPromoNama(parsedNama);
      setPromoDescription(parsedDesc);
      setPromoTermsList(parsedTerms.length > 0 ? parsedTerms : ['']);
      setNewJudul(m.judul);
      setNewDeskripsi(m.deskripsi);
      setNewKonten(m.konten);
    } else if (isQcKat && (hasQcLabels || (!m.fileName && !m.hasPdfFile))) {
      setEditFreeTextMode(false);
      const parsedJudul = extractFieldValue(m.konten, 'QUALITY CHECK') || m.judul;
      const parsedPenjelasan = extractBulletSection(
        m.konten,
        /PENJELASAN\s*:\s*([\s\S]*?)(?=\n\s*DETAIL\s*:|$)/i
      );
      const parsedDetail = extractBulletSection(m.konten, /DETAIL\s*:\s*([\s\S]*)$/i);

      setQcJudul(parsedJudul);
      setQcPenjelasanList(
        parsedPenjelasan.length > 0
          ? parsedPenjelasan
          : m.deskripsi
          ? [m.deskripsi]
          : ['']
      );
      setQcDetailList(
        parsedDetail.length > 0
          ? parsedDetail
          : m.konten && !hasQcLabels
          ? [m.konten]
          : ['']
      );
      setNewJudul(m.judul);
      setNewDeskripsi(m.deskripsi);
      setNewKonten(m.konten);
    } else {
      setEditFreeTextMode(isMenuKat || isPromoKat || isQcKat);
      setNewJudul(m.judul);
      setNewDeskripsi(m.deskripsi);
      setNewKonten(m.konten);
    }

    setOpenedMateri(null);
    setShowAddMateri(true);
    setTimeout(() => {
      materiFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleAddMateri = async (e: React.FormEvent) => {
    e.preventDefault();
    const isEditing = Boolean(editingMateriId);
    const isStructuredMenuKat =
      (newKategori === 'NPD' || newKategori === 'EM') && !editFreeTextMode;
    const isStructuredPromoKat = newKategori === 'PROMO' && !editFreeTextMode;
    const isStructuredQcKat = isQcMateriKategori(newKategori) && !editFreeTextMode;

    if (isStructuredQcKat) {
      const cleanJudul = qcJudul.trim();
      if (cleanJudul.length < 2) return;
      const katId = newKategori;
      const katLabel = materiKategoriById(katId).nama;
      const penjelasanClean = qcPenjelasanList.map((s) => s.trim()).filter(Boolean);
      const detailClean = qcDetailList.map((s) => s.trim()).filter(Boolean);

      const formattedKonten = [
        `QUALITY CHECK: ${cleanJudul}`,
        `PENJELASAN:\n${penjelasanClean.length > 0 ? penjelasanClean.map((p) => `- ${p}`).join('\n') : '-'}`,
        `DETAIL:\n${detailClean.length > 0 ? detailClean.map((d) => `- ${d}`).join('\n') : '-'}`,
      ].join('\n');

      const updatedDeskripsi =
        penjelasanClean[0]?.slice(0, 300) ||
        `${katLabel}: ${cleanJudul} (${penjelasanClean.length} penjelasan, ${detailClean.length} detail)`;

      let savedItem: MateriItem;
      if (isEditing && editingMateriId) {
        const existing = materiList.find((m) => m.id === editingMateriId);
        savedItem = {
          ...(existing || {
            id: editingMateriId,
            createdAt: new Date().toISOString().slice(0, 10),
          }),
          judul: cleanJudul.slice(0, 120),
          kategori: katId,
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
        };
        saveMateriList(materiList.map((m) => (m.id === editingMateriId ? savedItem : m)));
      } else {
        savedItem = {
          id: `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          judul: cleanJudul.slice(0, 120),
          kategori: katId,
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
          createdAt: new Date().toISOString().slice(0, 10),
        };
        saveMateriList([savedItem, ...materiList]);
      }

      const shouldGenerateQuestions = !isEditing || regenerateOnEdit;
      let generatedCount = 0;

      if (shouldGenerateQuestions && (penjelasanClean.length > 0 || detailClean.length > 0)) {
        const { kategoriId: examKatId } = resolveExamKategoriFromMateri(katId, katLabel);
        const generated = buildQualityCheckQuestions(
          {
            judul: cleanJudul,
            penjelasanList: penjelasanClean,
            detailList: detailClean,
          },
          {
            examKategoriId: examKatId,
            createdBy: userUid || 'local_staff',
          }
        );
        generatedCount = generated.length;

        if (generated.length > 0) {
          const localFallback = [];
          if (isAdmin && userUid) {
            for (const q of generated) {
              try {
                await addDoc(collection(db, 'custom_questions'), {
                  category: q.category,
                  kategori: (q.kategori || examKatId).slice(0, 40),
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
        }
      }

      setUploadStatus({
        type: 'success',
        message: isEditing
          ? regenerateOnEdit && generatedCount > 0
            ? `✅ Materi Quality Check "${cleanJudul}" diperbarui & ${generatedCount} soal baru ditambahkan!`
            : `✅ Materi Quality Check "${cleanJudul}" berhasil diperbarui!`
          : `✅ Materi Quality Check "${cleanJudul}" & ${generatedCount} soal kompetensi berhasil ditambahkan!`,
        createdMateri: savedItem,
      });

      resetMateriForm();
      setShowAddMateri(false);
      return;
    }

    if (isStructuredPromoKat) {
      const cleanNama = promoNama.trim();
      if (cleanNama.length < 2) return;
      const cleanDesc = promoDescription.trim();
      const termsClean = promoTermsList.map((t) => t.trim()).filter(Boolean);
      const formattedKonten = [
        `NAMA PROMO: ${cleanNama}`,
        `DESCRIPTION: ${cleanDesc || '-'}`,
        `TERM & CONDITION:\n${termsClean.length > 0 ? termsClean.map((t) => `- ${t}`).join('\n') : '-'}`,
      ].join('\n');

      const updatedDeskripsi =
        cleanDesc.slice(0, 300) ||
        `Promo ${cleanNama}${termsClean.length > 0 ? ` (${termsClean.length} syarat & ketentuan)` : ''}`;

      let savedItem: MateriItem;
      if (isEditing && editingMateriId) {
        const existing = materiList.find((m) => m.id === editingMateriId);
        savedItem = {
          ...(existing || {
            id: editingMateriId,
            createdAt: new Date().toISOString().slice(0, 10),
          }),
          judul: cleanNama.slice(0, 120),
          kategori: 'PROMO',
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
        };
        saveMateriList(materiList.map((m) => (m.id === editingMateriId ? savedItem : m)));
      } else {
        savedItem = {
          id: `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          judul: cleanNama.slice(0, 120),
          kategori: 'PROMO',
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
          createdAt: new Date().toISOString().slice(0, 10),
        };
        saveMateriList([savedItem, ...materiList]);
      }

      const shouldGenerateQuestions = !isEditing || regenerateOnEdit;
      let generatedCount = 0;

      if (shouldGenerateQuestions && (cleanDesc || termsClean.length > 0)) {
        const { kategoriId: examKatId } = resolveExamKategoriFromMateri('PROMO', 'Promotion');
        const generated = buildPromoCompetencyQuestions(
          {
            namaPromo: cleanNama,
            description: cleanDesc,
            terms: termsClean,
          },
          {
            examKategoriId: examKatId,
            createdBy: userUid || 'local_staff',
          }
        );
        generatedCount = generated.length;

        if (generated.length > 0) {
          const localFallback = [];
          if (isAdmin && userUid) {
            for (const q of generated) {
              try {
                await addDoc(collection(db, 'custom_questions'), {
                  category: q.category,
                  kategori: (q.kategori || examKatId).slice(0, 40),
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
        }
      }

      setUploadStatus({
        type: 'success',
        message: isEditing
          ? regenerateOnEdit && generatedCount > 0
            ? `✅ Materi Promotion "${cleanNama}" diperbarui & ${generatedCount} soal essay AI baru ditambahkan!`
            : `✅ Materi Promotion "${cleanNama}" berhasil diperbarui!`
          : `✅ Materi Promotion "${cleanNama}" & ${generatedCount} soal Essay AI berhasil ditambahkan!`,
        createdMateri: savedItem,
      });

      resetMateriForm();
      setShowAddMateri(false);
      return;
    }

    if (isStructuredMenuKat) {
      const cleanNama = npdNamaMenu.trim();
      if (cleanNama.length < 2) return;
      const katId = newKategori;
      const katLabel = materiKategoriById(katId).nama;
      const joinedBahan = npdBahanBakuList.map((s) => s.trim()).filter(Boolean).join(', ');
      const joinedGarnish = npdGarnishList.map((s) => s.trim()).filter(Boolean).join(', ');
      const joinedCritical = npdCriticalPointList.map((s) => s.trim()).filter(Boolean).join('; ');
      const formattedKonten = [
        `NAMA MENU: ${cleanNama}`,
        `DESCRIPTION MENU: ${npdDescriptionMenu.trim() || '-'}`,
        `ALAT SAJI: ${npdAlatSaji.trim() || '-'}`,
        `SERVING METHODE: ${npdServingMethode.trim() || '-'}`,
        `BAHAN BAKU: ${joinedBahan || '-'}`,
        `GARNISH: ${joinedGarnish || '-'}`,
        `SIDE DISH: ${npdSideDish.trim() || '-'}`,
        `CRITICAL POINT: ${joinedCritical || '-'}`,
      ].join('\n');

      const updatedDeskripsi =
        npdDescriptionMenu.trim().slice(0, 300) ||
        `Materi ${katId}: ${cleanNama} (Alat Saji, Serving Methode, Bahan Baku, Garnish, Side Dish, Critical Point)`;

      let savedItem: MateriItem;
      if (isEditing && editingMateriId) {
        const existing = materiList.find((m) => m.id === editingMateriId);
        savedItem = {
          ...(existing || {
            id: editingMateriId,
            createdAt: new Date().toISOString().slice(0, 10),
          }),
          judul: cleanNama.slice(0, 120),
          kategori: katId,
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
        };
        saveMateriList(
          materiList.map((m) => (m.id === editingMateriId ? savedItem : m))
        );
      } else {
        savedItem = {
          id: `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          judul: cleanNama.slice(0, 120),
          kategori: katId,
          deskripsi: updatedDeskripsi,
          konten: formattedKonten,
          createdAt: new Date().toISOString().slice(0, 10),
        };
        saveMateriList([savedItem, ...materiList]);
      }

      const shouldGenerateQuestions = !isEditing || regenerateOnEdit;
      let generatedCount = 0;
      let examKatNamaResult = katLabel;

      if (shouldGenerateQuestions) {
        const { kategoriId: examKatId, kategoriNama: examKatNama } =
          resolveExamKategoriFromMateri(katId, katLabel);
        examKatNamaResult = examKatNama;

        const generated = buildNpdCompetencyQuestions(
          [
            {
              namaMenu: cleanNama,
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
            examKategoriId: examKatId,
            createdBy: userUid || 'local_staff',
          }
        );
        generatedCount = generated.length;

        if (generated.length > 0) {
          const localFallback = [];
          if (isAdmin && userUid) {
            for (const q of generated) {
              try {
                await addDoc(collection(db, 'custom_questions'), {
                  category: q.category,
                  kategori: (q.kategori || examKatId).slice(0, 40),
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
        }
      }

      setUploadStatus({
        type: 'success',
        message: isEditing
          ? regenerateOnEdit && generatedCount > 0
            ? `✅ Materi ${katLabel} "${cleanNama}" diperbarui & ${generatedCount} soal baru (${examKatNamaResult}) ditambahkan!`
            : `✅ Materi ${katLabel} "${cleanNama}" berhasil diperbarui!`
          : `✅ Materi ${katLabel} "${cleanNama}" & ${generatedCount} soal bahan kompetensi (${examKatNamaResult}) berhasil ditambahkan!`,
        createdMateri: savedItem,
      });

      resetMateriForm();
      setShowAddMateri(false);
      return;
    }

    const cleanJudul = newJudul.trim();
    if (cleanJudul.length < 2) return;

    if (isEditing && editingMateriId) {
      const existing = materiList.find((m) => m.id === editingMateriId);
      const updatedItem: MateriItem = {
        ...(existing || {
          id: editingMateriId,
          createdAt: new Date().toISOString().slice(0, 10),
        }),
        judul: cleanJudul.slice(0, 120),
        kategori: newKategori || 'SOS',
        deskripsi: newDeskripsi.trim().slice(0, 300),
        konten: newKonten.trim().slice(0, 20000),
      };
      saveMateriList(
        materiList.map((m) => (m.id === editingMateriId ? updatedItem : m))
      );
      setUploadStatus({
        type: 'success',
        message: `✅ Materi "${updatedItem.judul}" berhasil diperbarui!`,
        createdMateri: updatedItem,
      });
    } else {
      const item: MateriItem = {
        id: `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        judul: cleanJudul.slice(0, 120),
        kategori: newKategori || 'SOS',
        deskripsi: newDeskripsi.trim().slice(0, 300),
        konten: newKonten.trim().slice(0, 20000),
        createdAt: new Date().toISOString().slice(0, 10),
      };
      saveMateriList([item, ...materiList]);
      setUploadStatus({
        type: 'success',
        message: `✅ Materi "${item.judul}" berhasil ditambahkan!`,
        createdMateri: item,
      });
    }

    resetMateriForm();
    setShowAddMateri(false);
  };

  const handleUploadPDFMateri = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isPdf =
      file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
    if (!isPdf) {
      setUploadStatus({
        type: 'error',
        message: 'Hanya file PDF yang diperbolehkan (.pdf).',
      });
      e.target.value = '';
      return;
    }

    setUploadStatus({
      type: 'loading',
      message: `⏳ Membaca PDF & membuat soal dari "${file.name}"...`,
    });

    try {
      const buf = await file.arrayBuffer();
      const materiId = `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await savePdfBinary(materiId, buf);

      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)) }).promise;
      let isi = '';
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const txt = await page.getTextContent();
        const pageText = txt.items
          .map((item) => {
            if (!('str' in item)) return '';
            const hasEol = 'hasEOL' in item && Boolean(item.hasEOL);
            return item.str + (hasEol ? '\n' : ' ');
          })
          .join('')
          .replace(/[ \t]+\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        if (pageText) {
          isi += `[Halaman ${i}]\n${pageText}\n\n`;
        }
      }

      const nama = file.name.replace(/\.pdf$/i, '').slice(0, 120) || 'Materi PDF';
      const selectedKatId = newKategori || 'SOS';
      const selectedKatNama = materiKategoriById(selectedKatId).nama;
      const materi: MateriItem = {
        id: materiId,
        judul: nama,
        kategori: selectedKatId,
        deskripsi: `Upload PDF: ${file.name} (${pdf.numPages} halaman)`,
        konten:
          isi.trim().slice(0, 20000) ||
          'File PDF berhasil diunggah, namun tidak ada teks yang dapat diekstrak (kemungkinan PDF berupa gambar hasil scan).',
        fileName: file.name,
        pageCount: pdf.numPages,
        hasPdfFile: true,
        createdAt: new Date().toISOString().slice(0, 10),
      };

      saveMateriList([materi, ...materiList]);

      // Auto-generate soal ujian sesuai kategori PDF
      const { kategoriId: examKatId, kategoriNama: examKatNama } =
        resolveExamKategoriFromMateri(selectedKatId, selectedKatNama);

      const generatedQuestions = generateQuestionsFromPdfText({
        judul: nama,
        rawText: isi,
        examKategoriId: examKatId,
        examKategoriNama: examKatNama,
        createdBy: userUid || 'local_staff',
        maxQuestions: 8,
      });

      const localFallback = [];
      if (isAdmin && userUid) {
        for (const q of generatedQuestions) {
          try {
            await addDoc(collection(db, 'custom_questions'), {
              category: q.category,
              kategori: (q.kategori || 'PK').slice(0, 40),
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
        if (localFallback.length > 0) {
          addLocalPdfQuestions(localFallback);
        }
      } else {
        addLocalPdfQuestions(generatedQuestions);
      }

      setUploadStatus({
        type: 'success',
        message: `✅ PDF berhasil diupload! Materi "${nama}" & ${generatedQuestions.length} soal ujian kategori "${examKatNama}" otomatis terbuat (${pdf.numPages} halaman).`,
        createdMateri: materi,
      });
    } catch (err) {
      setUploadStatus({
        type: 'error',
        message: `Gagal membaca PDF: ${err instanceof Error ? err.message : 'File PDF tidak valid atau terenkripsi.'}`,
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteMateri = (id: string) => {
    saveMateriList(materiList.filter((m) => m.id !== id));
    void deletePdfBinary(id);
    if (openedMateri?.id === id) setOpenedMateri(null);
  };

  const handleTambahKategoriMateri = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newKatNama.trim();
    if (cleanName.length < 2) return;
    const baseId =
      cleanName
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6) || `KAT${Date.now().toString().slice(-4)}`;
    let uniqueId = baseId;
    let i = 1;
    while (kategoriMateri.some((k) => k.id === uniqueId)) {
      uniqueId = `${baseId}${i++}`;
    }
    saveKategoriMateri([...kategoriMateri, { id: uniqueId, nama: cleanName.slice(0, 60) }]);
    setNewKatNama('');
  };

  const handleHapusKategoriMateri = (id: string) => {
    if (id === 'SOS') return;
    // Materi di dalam kategori yang dihapus dipindah ke SOS agar tidak ikut hilang
    const updatedMateri = materiList.map((m) =>
      m.kategori === id ? { ...m, kategori: 'SOS' } : m
    );
    saveMateriList(updatedMateri);
    saveKategoriMateri(kategoriMateri.filter((k) => k.id !== id));
    if (filterMateriKategori === id) setFilterMateriKategori('');
    if (newKategori === id) setNewKategori('SOS');
    setConfirmDeleteKatId(null);
  };

  const totalSteps = useMemo(
    () => SOS_CHAPTERS.reduce((sum, ch) => sum + ch.items.length, 0),
    []
  );

  const masteredCount = useMemo(
    () =>
      SOS_CHAPTERS.reduce(
        (sum, ch) => sum + ch.items.filter((item) => Boolean(masteredCodes[item.code])).length,
        0
      ),
    [masteredCodes]
  );

  const progressPct = totalSteps > 0 ? Math.round((masteredCount / totalSteps) * 100) : 0;

  const filteredChapters = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return SOS_CHAPTERS.filter((ch) => chapterFilter === 'ALL' || ch.bab === chapterFilter)
      .map((ch) => {
        if (!q) return ch;
        const chapterMatches =
          ch.bab.toLowerCase().includes(q) || ch.title.toLowerCase().includes(q);
        const matchingItems = chapterMatches
          ? ch.items
          : ch.items.filter(
              (item) =>
                item.title.toLowerCase().includes(q) ||
                item.code.toLowerCase().includes(q)
            );
        return { ...ch, items: matchingItems };
      })
      .filter((ch) => ch.items.length > 0);
  }, [chapterFilter, searchTerm]);

  const displayedCategories = useMemo(() => {
    if (!filterMateriKategori) return kategoriMateri;
    return kategoriMateri.filter((k) => k.id === filterMateriKategori);
  }, [kategoriMateri, filterMateriKategori]);

  const toggleStep = (code: string) => {
    setMasteredCodes((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  const resetProgress = () => {
    setMasteredCodes({});
  };

  const showSosSteps = !filterMateriKategori || filterMateriKategori === 'SOS';

  return (
    <div className="space-y-8">
      <div className="print-only text-center mb-6">
        <h1 className="text-xl font-bold">MATERI SOS — GENERAL SERVICE PROCEDURE</h1>
        <p className="text-xs">
          Justus Steakhouse · Update: {SOS_LAST_UPDATED} · {totalSteps} Langkah · 12 Bab (A–L)
        </p>
      </div>

      {/* Section Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-800 pb-5 no-print">
        <div>
          <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
            Justus Steakhouse · {kategoriMateri.length} Kategori Materi · Update: {SOS_LAST_UPDATED}
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
            Materi &amp; Pusat Pengetahuan Staff
          </h2>
          <p className="text-sm text-stone-400 mt-1 max-w-2xl">
            Kumpulan materi operasional terkelompok dalam kategori standar Justus Steakhouse beserta panduan 42 langkah SOS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (showAddMateri && editingMateriId) {
                resetMateriForm();
              } else if (showAddMateri) {
                setShowAddMateri(false);
              } else {
                resetMateriForm();
                setShowAddMateri(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold rounded-lg text-xs transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Materi</span>
          </button>
          <button
            type="button"
            onClick={() => setShowManageKat((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#181614] border border-stone-700 hover:border-amber-500 rounded-lg text-xs font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5 text-amber-400" />
            <span>Kelola Kategori</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#181614] border border-stone-700 hover:border-amber-500 rounded-lg text-xs font-medium text-stone-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5 text-amber-400" />
            <span>Cetak</span>
          </button>
        </div>
      </div>

      {/* Upload PDF Materi (Auto-Extract ke Materi) */}
      <div className="bg-[#181614] border border-amber-700/40 rounded-xl p-5 space-y-3 no-print">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-stone-100">
              <FileUp className="w-4 h-4 text-amber-400" />
              <span>📤 Upload PDF Materi</span>
            </div>
            <p className="text-xs text-stone-400">
              Pilih file PDF dari HP / Laptop. Materi auto terbuat dari isi PDF tersebut ke kategori yang dipilih.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <select
              id="upload-materi-kategori"
              aria-label="Kategori Tujuan Upload PDF"
              value={newKategori}
              onChange={(e) => setNewKategori(e.target.value)}
              className="bg-[#12100e] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
            >
              {kategoriMateri.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.nama}
                </option>
              ))}
            </select>

            <label
              htmlFor="upload-materi"
              className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Pilih File PDF</span>
              <input
                id="upload-materi"
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleUploadPDFMateri}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {uploadStatus.type !== 'idle' && (
          <div
            id="upload-status"
            className={`p-3 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              uploadStatus.type === 'success'
                ? 'bg-emerald-950/45 border-emerald-700 text-emerald-200'
                : uploadStatus.type === 'error'
                ? 'bg-red-950/45 border-red-700 text-red-300'
                : 'bg-amber-950/40 border-amber-700/60 text-amber-200'
            }`}
          >
            <span>{uploadStatus.message}</span>
            {uploadStatus.createdMateri && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setModalViewMode('pdf');
                    setOpenedMateri(uploadStatus.createdMateri!);
                  }}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold rounded-md text-xs cursor-pointer"
                >
                  Buka Materi
                </button>
                {onStartExam && (
                  <button
                    type="button"
                    onClick={onStartExam}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold rounded-md text-xs cursor-pointer"
                  >
                    Uji Kompetensi
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Materi Form */}
      {showAddMateri && (
        <form
          ref={materiFormRef}
          onSubmit={handleAddMateri}
          className="bg-[#181614] border border-amber-600/50 rounded-xl p-6 space-y-4 no-print"
        >
          <div className="flex items-center justify-between border-b border-stone-800 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold text-stone-100">
                {editingMateriId ? 'Edit Materi' : 'Tambah Materi Baru'}
              </h3>
              {editingMateriId && (
                <span className="px-2 py-0.5 rounded bg-amber-950/70 border border-amber-700/60 text-amber-300 text-[11px] font-medium">
                  Mode Edit
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                resetMateriForm();
                setShowAddMateri(false);
              }}
              className="text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="materi-kategori" className="block text-xs text-stone-400 mb-1">
                Kategori Materi
              </label>
              <select
                id="materi-kategori"
                value={newKategori}
                onChange={(e) => {
                  const nextKat = e.target.value;
                  setNewKategori(nextKat);
                  if (
                    nextKat !== 'NPD' &&
                    nextKat !== 'EM' &&
                    nextKat !== 'PROMO' &&
                    !isQcMateriKategori(nextKat)
                  ) {
                    setEditFreeTextMode(false);
                  }
                }}
                className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {kategoriMateri.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama}
                  </option>
                ))}
              </select>
            </div>

            {(newKategori === 'NPD' || newKategori === 'EM') && !editFreeTextMode ? (
              <div>
                <label htmlFor="npd-nama-menu" className="block text-xs text-stone-400 mb-1">
                  Nama Menu ({newKategori === 'EM' ? 'Enchancment Menu' : 'NPD'})
                </label>
                <input
                  id="npd-nama-menu"
                  type="text"
                  required
                  maxLength={120}
                  value={npdNamaMenu}
                  onChange={(e) => setNpdNamaMenu(e.target.value)}
                  placeholder="Contoh: Smoked Wagyu Ribeye Truffle"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : newKategori === 'PROMO' && !editFreeTextMode ? (
              <div>
                <label htmlFor="promo-nama" className="block text-xs text-stone-400 mb-1">
                  Nama Promo
                </label>
                <input
                  id="promo-nama"
                  type="text"
                  required
                  maxLength={120}
                  value={promoNama}
                  onChange={(e) => setPromoNama(e.target.value)}
                  placeholder="Contoh: Promo Payday Diskon 20% Steak Pilihan"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : isQcMateriKategori(newKategori) && !editFreeTextMode ? (
              <div>
                <label htmlFor="qc-judul" className="block text-xs text-stone-400 mb-1">
                  Judul Quality Check
                </label>
                <input
                  id="qc-judul"
                  type="text"
                  required
                  maxLength={120}
                  value={qcJudul}
                  onChange={(e) => setQcJudul(e.target.value)}
                  placeholder="Contoh: 4 Quality Check Sebelum Penyajian"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="materi-judul" className="block text-xs text-stone-400 mb-1">
                  Judul Materi
                </label>
                <input
                  id="materi-judul"
                  type="text"
                  required
                  maxLength={120}
                  value={newJudul}
                  onChange={(e) => setNewJudul(e.target.value)}
                  placeholder="Contoh: Panduan SOP Terbaru"
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            )}
          </div>

          {(newKategori === 'NPD' ||
            newKategori === 'EM' ||
            newKategori === 'PROMO' ||
            isQcMateriKategori(newKategori)) &&
            editingMateriId && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#12100e] border border-stone-800 rounded-lg px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditFreeTextMode(false)}
                    className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                      !editFreeTextMode
                        ? 'bg-amber-600 text-stone-950'
                        : 'text-stone-400 hover:text-stone-100'
                    }`}
                  >
                    {newKategori === 'PROMO'
                      ? 'Edit Form Promotion'
                      : isQcMateriKategori(newKategori)
                      ? 'Edit Form Quality Check'
                      : 'Edit 8 Komponen Menu'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditFreeTextMode(true)}
                    className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                      editFreeTextMode
                        ? 'bg-amber-600 text-stone-950'
                        : 'text-stone-400 hover:text-stone-100'
                    }`}
                  >
                    Edit Teks Bebas
                  </button>
                </div>
                {!editFreeTextMode && (
                  <label className="inline-flex items-center gap-2 text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={regenerateOnEdit}
                      onChange={(e) => setRegenerateOnEdit(e.target.checked)}
                      className="accent-amber-500"
                    />
                    <span>
                      {newKategori === 'PROMO'
                        ? 'Buat soal essay AI baru dari perubahan ini'
                        : 'Buat soal kompetensi baru dari perubahan ini'}
                    </span>
                  </label>
                )}
              </div>
            )}

          {isQcMateriKategori(newKategori) && !editFreeTextMode ? (
            <div className="space-y-4 bg-[#12100e]/60 border border-emerald-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-emerald-300">
                Bahan Quality Check — masukkan lebih dari satu Penjelasan dan Detail untuk otomatis menjadi Materi &amp; Soal Uji Kompetensi:
              </p>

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
                        placeholder={`Penjelasan ${idx + 1} (cth: Pastikan suhu penyajian dan tampilan visual sesuai standar)`}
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
                        placeholder={`Detail ${idx + 1} (cth: Cek kebersihan bibir piring, kesesuaian garnish, dan doneness)`}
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
          ) : newKategori === 'PROMO' && !editFreeTextMode ? (
            <div className="space-y-3 bg-[#12100e]/60 border border-purple-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-purple-300">
                Bahan Promotion — otomatis menjadi Materi &amp; Soal Essay Uji Kompetensi (Dinilai AI):
              </p>

              <div>
                <label htmlFor="promo-description" className="block text-xs text-stone-300 mb-1">
                  Description
                </label>
                <textarea
                  id="promo-description"
                  rows={2}
                  maxLength={500}
                  value={promoDescription}
                  onChange={(e) => setPromoDescription(e.target.value)}
                  placeholder="Jelaskan detail penawaran, diskon, benefit, atau menu yang termasuk dalam promo..."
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
                        placeholder={`Term & Condition ${idx + 1} (cth: Berlaku hanya dine-in Senin–Jumat)`}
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
          ) : (newKategori === 'NPD' || newKategori === 'EM') && !editFreeTextMode ? (
            <div className="space-y-3 bg-[#12100e]/60 border border-amber-800/40 rounded-xl p-4">
              <p className="text-[11px] font-medium text-amber-400">
                Bahan Kompetensi {newKategori === 'EM' ? 'Enchancment Menu' : 'New Product Development'} — otomatis menjadi Materi &amp; Soal Uji Kompetensi:
              </p>

              <div>
                <label htmlFor="npd-description" className="block text-xs text-stone-300 mb-1">
                  Description Menu
                </label>
                <textarea
                  id="npd-description"
                  rows={2}
                  maxLength={400}
                  value={npdDescriptionMenu}
                  onChange={(e) => setNpdDescriptionMenu(e.target.value)}
                  placeholder="Jelaskan profil rasa, keunggulan menu, serta penjelasan untuk tamu..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="npd-alat-saji" className="block text-xs text-stone-300 mb-1">
                    Alat Saji
                  </label>
                  <input
                    id="npd-alat-saji"
                    type="text"
                    maxLength={250}
                    value={npdAlatSaji}
                    onChange={(e) => setNpdAlatSaji(e.target.value)}
                    placeholder="Contoh: Hot Plate Oval / Oval Steak Plate + Steak Knife"
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label htmlFor="npd-serving-methode" className="block text-xs text-stone-300 mb-1">
                    Serving Methode
                  </label>
                  <input
                    id="npd-serving-methode"
                    type="text"
                    maxLength={300}
                    value={npdServingMethode}
                    onChange={(e) => setNpdServingMethode(e.target.value)}
                    placeholder="Contoh: Sajikan panas posisi protein 6 o'clock & tuang saus di samping"
                    className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                  />
                </div>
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
                          placeholder={`Bahan Baku ${idx + 1} (cth: Australian Wagyu 250gr)`}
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
                          placeholder={`Garnish ${idx + 1} (cth: Rosemary sprig)`}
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
                <label htmlFor="npd-side-dish" className="block text-xs text-stone-300 mb-1">
                  Side Dish
                </label>
                <input
                  id="npd-side-dish"
                  type="text"
                  maxLength={250}
                  value={npdSideDish}
                  onChange={(e) => setNpdSideDish(e.target.value)}
                  placeholder="Contoh: Truffle Mashed Potato / French Fries & Sautéed Spinach"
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
                <label htmlFor="materi-deskripsi" className="block text-xs text-stone-400 mb-1">
                  Deskripsi Singkat
                </label>
                <input
                  id="materi-deskripsi"
                  type="text"
                  maxLength={300}
                  value={newDeskripsi}
                  onChange={(e) => setNewDeskripsi(e.target.value)}
                  placeholder="Ringkasan poin utama materi..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label htmlFor="materi-konten" className="block text-xs text-stone-400 mb-1">
                  Isi / Detail Materi
                </label>
                <textarea
                  id="materi-konten"
                  rows={4}
                  maxLength={20000}
                  value={newKonten}
                  onChange={(e) => setNewKonten(e.target.value)}
                  placeholder="Tuliskan penjelasan lengkap materi untuk dipelajari tim..."
                  className="w-full bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetMateriForm();
                setShowAddMateri(false);
              }}
              className="px-4 py-2 border border-stone-700 text-stone-300 text-xs rounded-lg cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
            >
              {editingMateriId ? 'Simpan Perubahan' : 'Simpan Materi'}
            </button>
          </div>
        </form>
      )}

      {/* Manage Kategori Materi */}
      {showManageKat && (
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-5 space-y-4 no-print">
          <div className="flex items-center justify-between border-b border-stone-800 pb-3">
            <div>
              <h3 className="text-base font-semibold text-stone-100">Kelola Kategori Materi</h3>
              <p className="text-xs text-stone-400">
                Tambah kategori baru atau hapus kategori (materi di dalamnya otomatis dipindah ke Materi SOS agar tidak hilang).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowManageKat(false)}
              className="text-stone-400 hover:text-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleTambahKategoriMateri} className="flex flex-wrap items-center gap-2">
            <input
              id="new-kat-materi"
              type="text"
              value={newKatNama}
              onChange={(e) => setNewKatNama(e.target.value)}
              placeholder="Nama Kategori Materi Baru"
              maxLength={60}
              className="flex-1 min-w-[220px] bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Kategori</span>
            </button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {kategoriMateri.map((k) => {
              const count = materiList.filter((m) => m.kategori === k.id).length;
              const isConfirming = confirmDeleteKatId === k.id;
              return (
                <div
                  key={k.id}
                  className="bg-[#12100e] border border-stone-800 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-stone-100 truncate">{k.nama}</p>
                    <p className="text-[11px] text-stone-500 font-mono tabular-nums">
                      {k.id} · {count} materi
                    </p>
                  </div>
                  {k.id !== 'SOS' && (
                    <div className="shrink-0 flex items-center gap-1">
                      {isConfirming ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleHapusKategoriMateri(k.id)}
                            className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded text-[11px] font-semibold cursor-pointer"
                          >
                            Yakin?
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKatId(null)}
                            className="px-2 py-1 bg-stone-800 text-stone-300 rounded text-[11px] cursor-pointer"
                          >
                            Batal
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKatId(k.id)}
                          className="p-1 text-stone-500 hover:text-red-400 cursor-pointer"
                          aria-label={`Hapus kategori ${k.nama}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Progress Bar & Filter Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch no-print">
        <div className="lg:col-span-4 bg-[#181614] border border-stone-800 rounded-xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-stone-300">Progres Penguasaan SOS</span>
            <span className="font-mono text-sm font-semibold text-amber-400 tabular-nums">
              {masteredCount}/{totalSteps} ({progressPct}%)
            </span>
          </div>
          <div className="w-full h-2 bg-stone-900 rounded-full overflow-hidden border border-stone-800">
            <div
              className="h-full bg-amber-500 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-stone-400">
            <span>Checklist tersimpan otomatis di perangkat ini</span>
            {masteredCount > 0 && (
              <button
                type="button"
                onClick={resetProgress}
                className="inline-flex items-center gap-1 text-stone-400 hover:text-amber-400 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-8 bg-[#181614] border border-stone-800 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari materi... contoh: promo, P5, checkmark, dessert"
              className="w-full bg-[#12100e] border border-stone-700 rounded-lg pl-10 pr-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </div>

          <select
            id="filter-materi-kategori"
            value={filterMateriKategori}
            onChange={(e) => setFilterMateriKategori(e.target.value)}
            aria-label="Filter Kategori Materi"
            className="bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500 sm:w-56"
          >
            <option value="">📚 Semua Kategori Materi</option>
            {kategoriMateri.map((k) => (
              <option key={k.id} value={k.id}>
                {k.nama}
              </option>
            ))}
          </select>

          {showSosSteps && (
            <select
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              aria-label="Filter Bab Materi SOS"
              className="bg-[#12100e] border border-stone-700 rounded-lg px-3.5 py-2.5 text-sm text-stone-100 focus:outline-none focus:border-amber-500 sm:w-48"
            >
              <option value="ALL">Semua Bab (A–L)</option>
              <option value="A">A - Kedatangan</option>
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
            </select>
          )}
        </div>
      </div>

      {/* Grouped Kategori Materi Cards */}
      <div id="materiBox" className="space-y-6 no-print">
        {displayedCategories.map((kat) => {
          const q = searchTerm.trim().toLowerCase();
          const items = materiList.filter(
            (m) =>
              m.kategori === kat.id &&
              (!q ||
                m.judul.toLowerCase().includes(q) ||
                m.deskripsi.toLowerCase().includes(q) ||
                kat.nama.toLowerCase().includes(q))
          );

          return (
            <section
              key={kat.id}
              className="bg-[#181614] border border-stone-800 rounded-xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-stone-800 bg-[#141210] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <FolderOpen className="w-4 h-4 text-amber-500 shrink-0" />
                  <h3 className="text-sm md:text-base font-semibold text-stone-100">
                    {kat.nama}
                  </h3>
                </div>
                <span className="font-mono text-xs text-stone-400 tabular-nums">
                  {kat.id === 'SOS'
                    ? `${items.length} materi + ${totalSteps} langkah SOS`
                    : `${items.length} materi`}
                </span>
              </div>

              <div className="p-5 space-y-3">
                {items.length > 0 ? (
                  items.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#12100e] border border-stone-800 rounded-xl p-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-stone-100">{m.judul}</span>
                          {m.fileName && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 text-[10px] font-mono">
                              <FileText className="w-3 h-3" />
                              <span>PDF{m.pageCount ? ` · ${m.pageCount} hal` : ''}</span>
                            </span>
                          )}
                        </div>
                        {m.deskripsi && (
                          <p className="text-xs text-stone-400">{m.deskripsi}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setModalViewMode('pdf');
                            setOpenedMateri(m);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-stone-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Buka</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditMateri(m)}
                          aria-label={`Edit materi ${m.judul}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-amber-300 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteMateri(m.id)}
                          aria-label={`Hapus materi ${m.judul}`}
                          className="p-1.5 text-stone-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : kat.id !== 'SOS' ? (
                  <p className="text-xs text-stone-500">
                    Belum ada materi di kategori ini.
                  </p>
                ) : (
                  <p className="text-xs text-stone-400">
                    Materi standar 42 langkah SOS tersedia di bagian checklist di bawah ({items.length} materi tambahan).
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* SOS Chapters Checklist (shown when All or Materi SOS selected) */}
      {showSosSteps && (
        filteredChapters.length === 0 ? (
          <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-3">
            <p className="text-sm text-stone-300">
              Tidak ada langkah prosedur SOS yang cocok dengan kata kunci pencarian.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setChapterFilter('ALL');
              }}
              className="px-4 py-2 text-xs font-medium text-amber-400 border border-stone-700 hover:border-amber-500 rounded-lg cursor-pointer"
            >
              Tampilkan Semua Bab
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredChapters.map((ch) => {
              const chapterDone = ch.items.filter((i) => Boolean(masteredCodes[i.code])).length;
              return (
                <section
                  key={ch.bab}
                  className="bg-[#181614] border border-stone-800 rounded-xl overflow-hidden"
                >
                  <div className="px-6 py-4 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2 bg-[#141210]">
                    <h3 className="text-sm md:text-base font-semibold text-stone-100">
                      <span className="font-mono text-amber-400 mr-2">Bab {ch.bab}.</span>
                      <span>{ch.title}</span>
                    </h3>
                    <span className="font-mono text-xs text-stone-400 tabular-nums">
                      {chapterDone}/{ch.items.length} langkah dipahami
                    </span>
                  </div>

                  <div className="divide-y divide-stone-800/70">
                    {ch.items.map((item) => {
                      const checked = Boolean(masteredCodes[item.code]);
                      return (
                        <button
                          key={item.code}
                          type="button"
                          onClick={() => toggleStep(item.code)}
                          className="w-full text-left px-6 py-4 flex items-start gap-4 hover:bg-stone-900/50 transition-colors cursor-pointer"
                        >
                          <span className="mt-0.5 shrink-0 no-print">
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <Square className="w-4 h-4 text-stone-500" />
                            )}
                          </span>
                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-amber-500 tabular-nums">
                              {item.code}
                            </span>
                            <span
                              className={`text-sm font-medium ${
                                checked ? 'text-emerald-300' : 'text-stone-100'
                              }`}
                            >
                              {item.title}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )
      )}

      {/* Materi Detail Reader Modal */}
      {openedMateri && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 no-print">
          <div
            className={`bg-[#181614] border border-stone-700 rounded-xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto ${
              openedMateri.fileName || openedMateri.hasPdfFile ? 'max-w-5xl' : 'max-w-2xl'
            }`}
          >
            <div className="flex items-start justify-between gap-4 border-b border-stone-800 pb-4">
              <div>
                <p className="text-xs font-medium text-amber-400">
                  {materiKategoriById(openedMateri.kategori).nama}
                </p>
                <h3 className="font-display text-xl font-bold text-stone-100 mt-1">
                  {openedMateri.judul}
                </h3>
                {openedMateri.createdAt && (
                  <p className="text-[11px] font-mono text-stone-500 mt-1">
                    Ditambahkan: {openedMateri.createdAt}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenedMateri(null)}
                className="text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {openedMateri.deskripsi && (
              <p className="text-sm text-stone-300 font-medium">{openedMateri.deskripsi}</p>
            )}

            {(openedMateri.fileName || openedMateri.hasPdfFile) && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalViewMode('pdf')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    modalViewMode === 'pdf'
                      ? 'bg-amber-600 text-stone-950'
                      : 'bg-[#12100e] border border-stone-700 text-stone-300 hover:border-amber-500'
                  }`}
                >
                  Tampilan PDF Asli
                </button>
                <button
                  type="button"
                  onClick={() => setModalViewMode('text')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    modalViewMode === 'text'
                      ? 'bg-amber-600 text-stone-950'
                      : 'bg-[#12100e] border border-stone-700 text-stone-300 hover:border-amber-500'
                  }`}
                >
                  Teks Ringkasan
                </button>
              </div>
            )}

            {(openedMateri.fileName || openedMateri.hasPdfFile) && modalViewMode === 'pdf' ? (
              <PdfPhysicalViewer
                materiId={openedMateri.id}
                fileName={openedMateri.fileName}
                fallbackText={
                  openedMateri.konten || 'Belum ada detail teks tambahan untuk materi ini.'
                }
              />
            ) : (
              <div className="bg-[#12100e] border border-stone-800 rounded-lg p-4 text-sm text-stone-200 whitespace-pre-wrap leading-relaxed">
                {openedMateri.konten || 'Belum ada detail teks tambahan untuk materi ini.'}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => handleStartEditMateri(openedMateri)}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-stone-800 hover:bg-amber-600 hover:text-stone-950 text-amber-300 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Materi</span>
              </button>
              <button
                type="button"
                onClick={() => setOpenedMateri(null)}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

