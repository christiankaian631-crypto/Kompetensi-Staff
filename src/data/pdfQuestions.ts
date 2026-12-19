import { QuestionItem, StaffRole } from '../types';
import { KATEGORI_UJI_EVENT, KategoriUji, loadKategoriUji, saveKategoriUji } from './kategoriUji';

export const PDF_QUESTIONS_STORAGE_KEY = 'sos_pdf_questions_v1';
export const PDF_QUESTIONS_EVENT = 'sos-pdf-questions-updated';

const FALLBACK_PHRASES = [
  'Mengabaikan standar pencatatan dan konfirmasi ulang',
  'Menunda pelaksanaan prosedur hingga akhir jam operasional',
  'Melanjutkan proses tanpa melakukan pengecekan kualitas terlebih dahulu',
  'Menyerahkan verifikasi tanpa mengikuti urutan panduan resmi',
];

const FALLBACK_NON_COMPLIANT_ACTIONS = [
  'Melewati tahap pengecekan standar demi mempercepat pelayanan',
  'Menunda tindak lanjut prosedur hingga periode audit bulan berikutnya',
  'Menjalankan operasional tanpa konfirmasi kepada kapten atau supervisor',
];

export function loadPdfQuestions(): QuestionItem[] {
  try {
    const raw = localStorage.getItem(PDF_QUESTIONS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (q) =>
        q &&
        typeof q.id === 'string' &&
        typeof q.question === 'string' &&
        Array.isArray(q.options) &&
        q.options.length === 4
    );
  } catch {
    return [];
  }
}

export function savePdfQuestions(list: QuestionItem[]): void {
  try {
    localStorage.setItem(PDF_QUESTIONS_STORAGE_KEY, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(PDF_QUESTIONS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function addLocalPdfQuestions(items: QuestionItem[]): void {
  const existing = loadPdfQuestions();
  const existingIds = new Set(existing.map((q) => q.id));
  const merged = [...items.filter((q) => !existingIds.has(q.id)), ...existing];
  savePdfQuestions(merged);
}

export function toggleLocalPdfQuestion(id: string): void {
  const updated = loadPdfQuestions().map((q) =>
    q.id === id ? { ...q, isActive: q.isActive === false } : q
  );
  savePdfQuestions(updated);
}

export function deleteLocalPdfQuestion(id: string): void {
  savePdfQuestions(loadPdfQuestions().filter((q) => q.id !== id));
}

/**
 * Maps a Materi category ID (from SosMaterialsView) into the exam KategoriUji ID
 * used by CompetencyExamView and ManagerDashboardView, creating the KategoriUji
 * entry if it does not yet exist so uploaded PDFs immediately appear in exams.
 */
export function resolveExamKategoriFromMateri(
  materiKatId: string,
  materiKatNama: string
): { kategoriId: string; kategoriNama: string } {
  const aliasMap: Record<string, { id: string; nama: string }> = {
    SOS: { id: 'SOS_PDF', nama: 'Materi SOS (PDF)' },
    PKM: { id: 'PK', nama: 'Product Knowledge' },
    PROMO: { id: 'PR', nama: 'Promotion' },
    NPD: { id: 'NPD', nama: 'New Productions Development' },
    EM: { id: 'EM', nama: 'Enchancment Menu' },
  };

  const mapped = aliasMap[materiKatId] || {
    id: materiKatId || 'PK',
    nama: materiKatNama || materiKatId || 'Materi Tambahan',
  };

  const currentList = loadKategoriUji();
  const foundIdx = currentList.findIndex((k) => k.id === mapped.id);
  const today = new Date().toISOString().slice(0, 10);
  const yearEnd = `${new Date().getFullYear()}-12-31`;

  if (foundIdx === -1) {
    const newKat: KategoriUji = {
      id: mapped.id,
      nama: mapped.nama,
      periodeStart: today <= '2026-01-01' ? '2026-01-01' : today,
      periodeEnd: yearEnd >= '2026-12-31' ? yearEnd : '2026-12-31',
      aktif: true,
    };
    saveKategoriUji([...currentList, newKat]);
  } else {
    const existing = currentList[foundIdx];
    if (!existing.aktif || today > existing.periodeEnd) {
      const updated = currentList.map((k, idx) =>
        idx === foundIdx
          ? {
              ...k,
              aktif: true,
              periodeEnd: yearEnd > k.periodeEnd ? yearEnd : k.periodeEnd,
            }
          : k
      );
      saveKategoriUji(updated);
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(KATEGORI_UJI_EVENT));
    }
  }

  return { kategoriId: mapped.id, kategoriNama: mapped.nama };
}

function shuffleWithCorrectIndex(
  correct: string,
  distractors: string[]
): { options: [string, string, string, string]; correctIndex: number } {
  const cleanCorrect = correct.trim().slice(0, 195);
  const uniqueDistractors: string[] = [];

  for (const d of distractors) {
    const clean = d.trim().slice(0, 195);
    if (
      clean &&
      clean.toLowerCase() !== cleanCorrect.toLowerCase() &&
      !uniqueDistractors.some((u) => u.toLowerCase() === clean.toLowerCase())
    ) {
      uniqueDistractors.push(clean);
    }
    if (uniqueDistractors.length === 3) break;
  }

  let fallbackIdx = 0;
  while (uniqueDistractors.length < 3 && fallbackIdx < FALLBACK_PHRASES.length) {
    const cand = FALLBACK_PHRASES[fallbackIdx++];
    if (
      cand.toLowerCase() !== cleanCorrect.toLowerCase() &&
      !uniqueDistractors.some((u) => u.toLowerCase() === cand.toLowerCase())
    ) {
      uniqueDistractors.push(cand);
    }
  }

  while (uniqueDistractors.length < 3) {
    uniqueDistractors.push(`Opsi tidak sesuai standar (${uniqueDistractors.length + 1})`);
  }

  const combined = [cleanCorrect, ...uniqueDistractors.slice(0, 3)];
  // Deterministic-feeling random placement
  const correctIndex = Math.floor(Math.random() * 4);
  if (correctIndex !== 0) {
    const tmp = combined[correctIndex];
    combined[correctIndex] = combined[0];
    combined[0] = tmp;
  }

  return {
    options: [combined[0], combined[1], combined[2], combined[3]],
    correctIndex,
  };
}

function makeNumericDistractors(numText: string, unitSuffix: string): string[] {
  const numVal = parseFloat(numText.replace(',', '.'));
  if (Number.isNaN(numVal) || numVal <= 0) {
    return ['10' + unitSuffix, '25' + unitSuffix, '45' + unitSuffix];
  }
  const suffix = unitSuffix ? ` ${unitSuffix.trim()}` : '';
  const candidates = [
    Math.max(1, Math.round(numVal * 0.5)),
    Math.max(2, Math.round(numVal * 1.5)),
    Math.max(3, Math.round(numVal * 2)),
    Math.max(1, Math.round(numVal + 5)),
  ]
    .filter((v, idx, arr) => v !== numVal && arr.indexOf(v) === idx)
    .map((v) => `${v}${suffix}`);

  return candidates.slice(0, 3);
}

interface ParsedPromoBlock {
  namaPromo: string;
  descriptions: string[];
  terms: string[];
}

function splitCleanPoints(chunks: string[]): string[] {
  const out: string[] = [];
  for (const raw of chunks) {
    const parts = raw
      .replace(/[•▪◦●]/g, '\n')
      .split(/\n+|(?<=[.;])\s+/)
      .map((s) => s.replace(/^\d+[\).\s-]+/, '').replace(/^[-*]\s+/, '').replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 12 && s.length <= 240 && /[a-zA-Z]{3,}/.test(s));
    for (const p of parts) {
      if (!out.some((u) => u.toLowerCase() === p.toLowerCase())) {
        out.push(p);
      }
    }
  }
  return out;
}

/**
 * Parses Promotion PDF text strictly into Nama Promo, Description, and Term & Condition blocks.
 */
function parsePromotionBlocks(rawText: string, fallbackJudul: string): ParsedPromoBlock[] {
  const normalized = rawText
    .replace(/\[Halaman \d+\]/g, '\n')
    // Ensure section labels always start on a new line even when PDF merges columns
    .replace(
      /\b(Nama\s*Promo|Promo\s*Name|Judul\s*Promo|Program\s*Promo|Description|Deskripsi|Tentang\s*Promo|Detail\s*Promo|Term\s*(?:&|and)\s*Conditions?|Terms\s*(?:&|and)\s*Conditions?|Syarat\s*(?:&|dan)\s*Ketentuan|S\s*&\s*K|T\s*&\s*C)\s*[:\-–]/gi,
      '\n$1:'
    )
    .replace(
      /(^|\n)\s*(Nama\s*Promo|Promo\s*Name|Judul\s*Promo|Program\s*Promo|Description|Deskripsi|Tentang\s*Promo|Detail\s*Promo|Term\s*(?:&|and)\s*Conditions?|Terms\s*(?:&|and)\s*Conditions?|Syarat\s*(?:&|dan)\s*Ketentuan|S\s*&\s*K|T\s*&\s*C)\s*(?=\n|$)/gi,
      '\n$2:\n'
    );

  const lines = normalized
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const blocks: ParsedPromoBlock[] = [];
  let current: ParsedPromoBlock | null = null;
  let section: 'none' | 'nama' | 'desc' | 'tc' = 'none';

  const ensureCurrent = () => {
    if (!current) {
      current = {
        namaPromo: fallbackJudul || 'Promo Justus Steakhouse',
        descriptions: [],
        terms: [],
      };
      blocks.push(current);
    }
    return current;
  };

  for (const line of lines) {
    // Stop capturing when hitting signature/footer boilerplate
    if (/^(disetujui|mengetahui|dibuat oleh|hormat kami|regards|confidential|internal only)\b/i.test(line)) {
      section = 'none';
      continue;
    }

    const namaMatch = line.match(
      /^(?:Nama\s*Promo|Promo\s*Name|Judul\s*Promo|Program\s*Promo)\s*:\s*(.*)$/i
    );
    if (namaMatch) {
      const val = namaMatch[1].trim();
      current = {
        namaPromo: val || fallbackJudul || `Promo ${blocks.length + 1}`,
        descriptions: [],
        terms: [],
      };
      blocks.push(current);
      section = 'nama';
      continue;
    }

    const descMatch = line.match(
      /^(?:Description|Deskripsi|Tentang\s*Promo|Detail\s*Promo)\s*:\s*(.*)$/i
    );
    if (descMatch) {
      const target = ensureCurrent();
      const val = descMatch[1].trim();
      if (val) target.descriptions.push(val);
      section = 'desc';
      continue;
    }

    const tcMatch = line.match(
      /^(?:Terms?\s*(?:&|and)\s*Conditions?|Syarat\s*(?:&|dan)\s*Ketentuan|S\s*&\s*K|T\s*&\s*C)\s*:\s*(.*)$/i
    );
    if (tcMatch) {
      const target = ensureCurrent();
      const val = tcMatch[1].trim();
      if (val) target.terms.push(val);
      section = 'tc';
      continue;
    }

    // Continuation lines inside active Nama Promo / Description / Term & Condition sections only
    if (section === 'nama' && current) {
      if (current.namaPromo === fallbackJudul || current.namaPromo.startsWith('Promo ')) {
        current.namaPromo = line.slice(0, 100);
      }
      section = 'desc';
    } else if (section === 'desc' && current) {
      current.descriptions.push(line);
    } else if (section === 'tc' && current) {
      current.terms.push(line);
    }
  }

  // Filter out empty blocks; if none had explicit labels, scan lines matching promo/desc/T&C cues only
  const populated = blocks.filter(
    (b) => b.descriptions.length > 0 || b.terms.length > 0 || b.namaPromo !== fallbackJudul
  );

  if (populated.length > 0) {
    return populated.map((b) => ({
      namaPromo: b.namaPromo.slice(0, 90),
      descriptions: splitCleanPoints(b.descriptions),
      terms: splitCleanPoints(b.terms),
    }));
  }

  // Secondary focused extraction ONLY for promo offer / description & T&C sentences
  const allSentences = splitCleanPoints([normalized]);
  const descOnly = allSentences.filter((s) =>
    /\b(promo|diskon|potongan|gratis|free|cashback|bundling|paket|hemat|buy\s*\d+|harga\s*spesial|benefit|penawaran)\b/i.test(
      s
    )
  );
  const tcOnly = allSentences.filter((s) =>
    /\b(berlaku|tidak\s*berlaku|minimal|maksimal|minimum|maksimum|syarat|ketentuan|term|condition|dine[\s-]*in|takeaway|periode|tanggal|kelipatan|digabung|member|khusus|hanya)\b/i.test(
      s
    ) && !descOnly.includes(s)
  );

  if (descOnly.length > 0 || tcOnly.length > 0) {
    const inferredNama =
      lines.find((l) => /promo|diskon|buy|get|paket|hemat/i.test(l)) ||
      fallbackJudul ||
      lines[0] ||
      'Program Promotion';
    return [
      {
        namaPromo: inferredNama.slice(0, 90),
        descriptions: descOnly,
        terms: tcOnly,
      },
    ];
  }

  return [];
}

const ESSAY_PLACEHOLDER_OPTIONS: [string, string, string, string] = [
  'Jawaban Essay (Dinilai AI)',
  'Sebutkan Nama Promo',
  'Jelaskan Description / Benefit',
  'Sebutkan Term & Condition',
];

/**
 * Generates Promotion ESSAY exam questions strictly from Nama Promo, Description, and Term & Condition.
 * Staff essay answers are analyzed for accuracy by Gemini AI.
 */
export function generatePromotionQuestionsFromPdf(params: {
  judul: string;
  rawText: string;
  examKategoriId: string;
  createdBy: string;
  maxQuestions?: number;
}): QuestionItem[] {
  const { judul, rawText, examKategoriId, createdBy, maxQuestions = 6 } = params;
  const cleanJudul = judul.trim().slice(0, 60) || 'Promotion PDF';
  const promoBlocks = parsePromotionBlocks(rawText, cleanJudul);
  const questions: QuestionItem[] = [];
  const baseStamp = Date.now();

  if (promoBlocks.length === 0) {
    const refSnippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 460);
    const refText = refSnippet || `Promo ${cleanJudul} — Nama Promo, Description, dan Term & Condition sesuai dokumen.`;
    return [
      {
        id: `pdf_q_${baseStamp}_0`,
        category: 'Productions Knowledge',
        kategori: examKategoriId,
        type: 'essay',
        topic: `${cleanJudul} · Essay Promotion`.slice(0, 80),
        question: `Jelaskan secara lengkap promo "${cleanJudul}" mencakup Nama Promo, Description (penawaran/benefit), serta Term & Condition yang berlaku!`.slice(
          0,
          500
        ),
        options: ESSAY_PLACEHOLDER_OPTIONS,
        correctIndex: 0,
        referenceText: refText,
        explanation: `[ESSAY_REF]${refText}`.slice(0, 500),
        targetRole: 'All',
        isCustom: true,
        isActive: true,
        createdBy,
      },
    ];
  }

  for (const promo of promoBlocks) {
    if (questions.length >= maxQuestions) break;

    const descSummary = promo.descriptions.join('; ');
    const termsSummary = promo.terms.join('; ');

    if (descSummary && questions.length < maxQuestions) {
      const refText = `Nama Promo: ${promo.namaPromo}. Description: ${descSummary}`.slice(0, 480);
      questions.push({
        id: `pdf_q_${baseStamp}_${questions.length}`,
        category: 'Productions Knowledge',
        kategori: examKategoriId,
        type: 'essay',
        topic: `${promo.namaPromo} · Essay Description`.slice(0, 80),
        question: `Jelaskan dengan kata-kata Anda mengenai Nama Promo "${promo.namaPromo}" — apa Description (penawaran & benefit utama) yang diberikan kepada tamu?`.slice(
          0,
          500
        ),
        options: ESSAY_PLACEHOLDER_OPTIONS,
        correctIndex: 0,
        referenceText: refText,
        explanation: `[ESSAY_REF]${refText}`.slice(0, 500),
        targetRole: 'All',
        isCustom: true,
        isActive: true,
        createdBy,
      });
    }

    if (termsSummary && questions.length < maxQuestions) {
      const refText = `Nama Promo: ${promo.namaPromo}. Term & Condition: ${termsSummary}`.slice(
        0,
        480
      );
      questions.push({
        id: `pdf_q_${baseStamp}_${questions.length}`,
        category: 'Productions Knowledge',
        kategori: examKategoriId,
        type: 'essay',
        topic: `${promo.namaPromo} · Essay Term & Condition`.slice(0, 80),
        question: `Sebutkan dan jelaskan Term & Condition (Syarat & Ketentuan) yang wajib diperhatikan untuk promo "${promo.namaPromo}"!`.slice(
          0,
          500
        ),
        options: ESSAY_PLACEHOLDER_OPTIONS,
        correctIndex: 0,
        referenceText: refText,
        explanation: `[ESSAY_REF]${refText}`.slice(0, 500),
        targetRole: 'All',
        isCustom: true,
        isActive: true,
        createdBy,
      });
    }

    // If only 1 promo block exists (or both desc and terms exist), add an integrated guest-pitch scenario
    if (
      promoBlocks.length === 1 &&
      descSummary &&
      termsSummary &&
      questions.length < maxQuestions
    ) {
      const combinedRef =
        `Nama Promo: ${promo.namaPromo} | Description: ${descSummary} | Term & Condition: ${termsSummary}`.slice(
          0,
          480
        );
      questions.push({
        id: `pdf_q_${baseStamp}_${questions.length}`,
        category: 'Productions Knowledge',
        kategori: examKategoriId,
        type: 'essay',
        topic: `${promo.namaPromo} · Simulasi Penawaran`.slice(0, 80),
        question: `Tuliskan cara Anda menawarkan promo "${promo.namaPromo}" secara langsung kepada tamu, lengkap dengan benefit Description serta Term & Condition utamanya!`.slice(
          0,
          500
        ),
        options: ESSAY_PLACEHOLDER_OPTIONS,
        correctIndex: 0,
        referenceText: combinedRef,
        explanation: `[ESSAY_REF]${combinedRef}`.slice(0, 500),
        targetRole: 'All',
        isCustom: true,
        isActive: true,
        createdBy,
      });
    }
  }

  return questions.slice(0, maxQuestions);
}

export interface PromoSpecInput {
  namaPromo: string;
  description: string;
  terms: string[];
}

export function buildPromoCompetencyQuestions(
  spec: PromoSpecInput,
  params: {
    examKategoriId?: string;
    createdBy: string;
    targetRole?: 'All' | StaffRole;
  }
): QuestionItem[] {
  const { examKategoriId = 'PR', createdBy, targetRole = 'All' } = params;
  const nama = spec.namaPromo.trim() || 'Promo Justus Steakhouse';
  const desc = spec.description.trim();
  const termsSummary = spec.terms
    .map((t) => t.trim())
    .filter(Boolean)
    .join('; ');
  const baseStamp = Date.now();
  const questions: QuestionItem[] = [];

  if (desc) {
    const refText = `Nama Promo: ${nama}. Description: ${desc}`.slice(0, 480);
    questions.push({
      id: `promo_q_${baseStamp}_${questions.length}`,
      category: 'Productions Knowledge',
      kategori: examKategoriId,
      type: 'essay',
      topic: `${nama} · Essay Description`.slice(0, 80),
      question: `Jelaskan dengan kata-kata Anda mengenai Nama Promo "${nama}" — apa Description (penawaran & benefit utama) yang diberikan kepada tamu?`.slice(
        0,
        500
      ),
      options: ESSAY_PLACEHOLDER_OPTIONS,
      correctIndex: 0,
      referenceText: refText,
      explanation: `[ESSAY_REF]${refText}`.slice(0, 500),
      targetRole,
      isCustom: true,
      isActive: true,
      createdBy,
    });
  }

  if (termsSummary) {
    const refText = `Nama Promo: ${nama}. Term & Condition: ${termsSummary}`.slice(0, 480);
    questions.push({
      id: `promo_q_${baseStamp}_${questions.length}`,
      category: 'Productions Knowledge',
      kategori: examKategoriId,
      type: 'essay',
      topic: `${nama} · Essay Term & Condition`.slice(0, 80),
      question: `Sebutkan dan jelaskan seluruh Term & Condition (Syarat & Ketentuan) yang wajib diperhatikan untuk promo "${nama}"!`.slice(
        0,
        500
      ),
      options: ESSAY_PLACEHOLDER_OPTIONS,
      correctIndex: 0,
      referenceText: refText,
      explanation: `[ESSAY_REF]${refText}`.slice(0, 500),
      targetRole,
      isCustom: true,
      isActive: true,
      createdBy,
    });
  }

  if (desc && termsSummary) {
    const combinedRef =
      `Nama Promo: ${nama} | Description: ${desc} | Term & Condition: ${termsSummary}`.slice(
        0,
        480
      );
    questions.push({
      id: `promo_q_${baseStamp}_${questions.length}`,
      category: 'Productions Knowledge',
      kategori: examKategoriId,
      type: 'essay',
      topic: `${nama} · Simulasi Penawaran`.slice(0, 80),
      question: `Tuliskan cara Anda menawarkan promo "${nama}" secara langsung kepada tamu, lengkap dengan benefit Description serta Term & Condition utamanya!`.slice(
        0,
        500
      ),
      options: ESSAY_PLACEHOLDER_OPTIONS,
      correctIndex: 0,
      referenceText: combinedRef,
      explanation: `[ESSAY_REF]${combinedRef}`.slice(0, 500),
      targetRole,
      isCustom: true,
      isActive: true,
      createdBy,
    });
  }

  return questions;
}

export interface QualityCheckSpecInput {
  judul: string;
  penjelasanList: string[];
  detailList: string[];
}

const QC_DISTRACTORS = {
  penjelasan: [
    'Mengabaikan pengecekan standar sebelum hidangan keluar dari kitchen pass demi kecepatan servis',
    'Menunda pemeriksaan kualitas hingga tamu selesai makan dan meminta bill',
    'Menyerahkan seluruh pemeriksaan tanpa berkoordinasi dengan kapten atau dapur',
  ],
  detail: [
    'Menyajikan hidangan tanpa memeriksa suhu, kebersihan piring, atau kelengkapan garnish',
    'Menggunakan alat saji seadanya tanpa mencocokkan dengan struk pesanan tamu',
    'Melewatkan pemeriksaan visual porsi, saus, dan tingkat kematangan sebelum antar',
  ],
};

export function buildQualityCheckQuestions(
  spec: QualityCheckSpecInput,
  params: {
    examKategoriId?: string;
    createdBy: string;
    targetRole?: 'All' | StaffRole;
    maxQuestions?: number;
  }
): QuestionItem[] {
  const {
    examKategoriId = 'QC4',
    createdBy,
    targetRole = 'All',
    maxQuestions = 20,
  } = params;
  const judul = spec.judul.trim() || '4 Quality Check';
  const penjelasanItems = spec.penjelasanList.map((s) => s.trim()).filter(Boolean);
  const detailItems = spec.detailList.map((s) => s.trim()).filter(Boolean);
  const baseStamp = Date.now();
  const questions: QuestionItem[] = [];

  penjelasanItems.forEach((penjelasan, idx) => {
    if (questions.length >= maxQuestions) return;
    const otherPenjelasan = penjelasanItems.filter((_, i) => i !== idx);
    const { options, correctIndex } = shuffleWithCorrectIndex(penjelasan, [
      ...otherPenjelasan,
      ...QC_DISTRACTORS.penjelasan,
    ]);
    questions.push({
      id: `qc_q_${baseStamp}_${questions.length}`,
      category: 'Plat Calibrasi',
      kategori: examKategoriId,
      topic: `${judul} · Penjelasan ${idx + 1}`.slice(0, 80),
      question: `Pada materi Quality Check "${judul}", manakah penjelasan poin ke-${idx + 1} yang sesuai standar operasional?`.slice(
        0,
        500
      ),
      options,
      correctIndex,
      explanation: `Standar Quality Check (${judul} — Penjelasan ${idx + 1}): ${penjelasan}`.slice(
        0,
        500
      ),
      targetRole,
      isCustom: true,
      isActive: true,
      createdBy,
    });
  });

  detailItems.forEach((detail, idx) => {
    if (questions.length >= maxQuestions) return;
    const otherDetails = detailItems.filter((_, i) => i !== idx);
    const { options, correctIndex } = shuffleWithCorrectIndex(detail, [
      ...otherDetails,
      ...QC_DISTRACTORS.detail,
    ]);
    questions.push({
      id: `qc_q_${baseStamp}_${questions.length}`,
      category: 'Plat Calibrasi',
      kategori: examKategoriId,
      topic: `${judul} · Detail ${idx + 1}`.slice(0, 80),
      question: `Dalam pelaksanaan Quality Check "${judul}", detail pemeriksaan ke-${idx + 1} yang wajib dipastikan adalah...`.slice(
        0,
        500
      ),
      options,
      correctIndex,
      explanation: `Detail Quality Check (${judul} — Detail ${idx + 1}): ${detail}`.slice(0, 500),
      targetRole,
      isCustom: true,
      isActive: true,
      createdBy,
    });
  });

  return questions.slice(0, maxQuestions);
}

export interface NpdMenuSpec {
  namaMenu: string;
  descriptionMenu: string;
  alatSaji: string;
  servingMethode: string;
  bahanBaku: string;
  garnish: string;
  sideDish: string;
  criticalPoint: string;
}

const NPD_DISTRACTORS = {
  description: [
    'Menu appetizer dingin berbahan sayuran segar dengan saus vinaigrette ringan',
    'Hidangan penutup bertekstur lembut dengan taburan gula halus dan sirup karamel',
    'Minuman mocktail bersoda rasa buah tropis untuk penyegar sebelum hidangan utama',
  ],
  alatSaji: [
    'Soup Bowl keramik putih berdiameter standar beserta soup spoon',
    'Wooden Salad Bowl dingin tanpa pemanas beserta garpu salad',
    'Dessert Plate keramik ukuran kecil beserta sendok teh standar',
  ],
  bahanBaku: [
    'Campuran tepung roti, kaldu ayam instan, dan sayuran rebus standar',
    'Buah-buahan potong musiman, sirup gula cair, dan krim kocok dingin',
    'Roti tawar panggang, selai kacang, dan taburan keju parut ringan',
  ],
  garnish: [
    'Irisan lemon tipis tanpa daun herbal dan saus terpisah',
    'Daun mint segar dan taburan gula halus di pinggir piring',
    'Potongan keripik tortilla polos di sisi mangkuk',
  ],
  servingMethode: [
    'Disajikan dingin langsung dari chiller tanpa penjelasan menu oleh server',
    'Diletakkan di meja tamu menggunakan nampan plastik tanpa konfirmasi suhu',
    'Disajikan bersama menu penutup setelah tamu menyelesaikan pembayaran',
  ],
  sideDish: [
    'Nasi putih kukus polos tanpa tambahan sayuran atau kentang',
    'Kerupuk udang goreng dan acar timun potong dadu standar',
    'Roti tawar tawar dingin tanpa olesan mentega atau kentang',
  ],
  criticalPoint: [
    'Boleh disajikan dalam kondisi suhu ruang tanpa mengecek tingkat kematangan dan kualitas plating',
    'Takaran saus dan komponen pendamping boleh berbeda di setiap penyajian tanpa standar porsi',
    'Tidak perlu konfirmasi alergi atau tingkat kematangan kepada tamu sebelum disajikan',
  ],
};

export function parseNpdBlocks(rawText: string, fallbackJudul: string): NpdMenuSpec[] {
  const normalized = rawText
    .replace(/\[Halaman \d+\]/g, '\n')
    .replace(
      /\b(Nama\s*Menu|Menu\s*Name|Nama\s*Produk|Produk\s*Baru|Description\s*Menu|Deskripsi\s*Menu|Description|Deskripsi|Alat\s*Saji|Peralatan\s*Saji|Tableware|Bahan\s*Baku|Ingredients|Komposisi(?:\s*Bahan)?|Garnish|Hiasan|Side\s*Dish|Menu\s*Pendamping|Pendamping|Serving\s*Methode?|Metode\s*Penyajian|Cara\s*Penyajian|Cara\s*Saji|Critical\s*Point|Titik\s*Kritis|Hal\s*Kritis|Perhatian\s*Khusus)\s*[:\-–]/gi,
      '\n$1:'
    )
    .replace(
      /(^|\n)\s*(Nama\s*Menu|Menu\s*Name|Nama\s*Produk|Produk\s*Baru|Description\s*Menu|Deskripsi\s*Menu|Description|Deskripsi|Alat\s*Saji|Peralatan\s*Saji|Tableware|Bahan\s*Baku|Ingredients|Komposisi(?:\s*Bahan)?|Garnish|Hiasan|Side\s*Dish|Menu\s*Pendamping|Pendamping|Serving\s*Methode?|Metode\s*Penyajian|Cara\s*Penyajian|Cara\s*Saji|Critical\s*Point|Titik\s*Kritis|Hal\s*Kritis|Perhatian\s*Khusus)\s*(?=\n|$)/gi,
      '\n$2:\n'
    );

  const lines = normalized
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  type NpdSection =
    | 'none'
    | 'nama'
    | 'desc'
    | 'alat'
    | 'bahan'
    | 'garnish'
    | 'side'
    | 'serving'
    | 'critical';
  const blocks: Array<{
    namaMenu: string;
    desc: string[];
    alat: string[];
    bahan: string[];
    garnish: string[];
    side: string[];
    serving: string[];
    critical: string[];
  }> = [];

  let current: (typeof blocks)[number] | null = null;
  let section: NpdSection = 'none';

  const ensureCurrent = () => {
    if (!current) {
      current = {
        namaMenu: fallbackJudul || 'Menu New Product Development',
        desc: [],
        alat: [],
        bahan: [],
        garnish: [],
        side: [],
        serving: [],
        critical: [],
      };
      blocks.push(current);
    }
    return current;
  };

  for (const line of lines) {
    if (/^(disetujui|mengetahui|dibuat oleh|hormat kami|confidential)\b/i.test(line)) {
      section = 'none';
      continue;
    }

    const namaMatch = line.match(/^(?:Nama\s*Menu|Menu\s*Name|Nama\s*Produk|Produk\s*Baru)\s*:\s*(.*)$/i);
    if (namaMatch) {
      const val = namaMatch[1].trim();
      current = {
        namaMenu: val || fallbackJudul || `Menu ${blocks.length + 1}`,
        desc: [],
        alat: [],
        bahan: [],
        garnish: [],
        side: [],
        serving: [],
        critical: [],
      };
      blocks.push(current);
      section = 'nama';
      continue;
    }

    const descMatch = line.match(/^(?:Description\s*Menu|Deskripsi\s*Menu|Description|Deskripsi)\s*:\s*(.*)$/i);
    if (descMatch) {
      const t = ensureCurrent();
      if (descMatch[1].trim()) t.desc.push(descMatch[1].trim());
      section = 'desc';
      continue;
    }

    const alatMatch = line.match(/^(?:Alat\s*Saji|Peralatan\s*Saji|Tableware)\s*:\s*(.*)$/i);
    if (alatMatch) {
      const t = ensureCurrent();
      if (alatMatch[1].trim()) t.alat.push(alatMatch[1].trim());
      section = 'alat';
      continue;
    }

    const bahanMatch = line.match(/^(?:Bahan\s*Baku|Ingredients|Komposisi(?:\s*Bahan)?)\s*:\s*(.*)$/i);
    if (bahanMatch) {
      const t = ensureCurrent();
      if (bahanMatch[1].trim()) t.bahan.push(bahanMatch[1].trim());
      section = 'bahan';
      continue;
    }

    const garnishMatch = line.match(/^(?:Garnish|Hiasan)\s*:\s*(.*)$/i);
    if (garnishMatch) {
      const t = ensureCurrent();
      if (garnishMatch[1].trim()) t.garnish.push(garnishMatch[1].trim());
      section = 'garnish';
      continue;
    }

    const sideMatch = line.match(/^(?:Side\s*Dish|Menu\s*Pendamping|Pendamping)\s*:\s*(.*)$/i);
    if (sideMatch) {
      const t = ensureCurrent();
      if (sideMatch[1].trim()) t.side.push(sideMatch[1].trim());
      section = 'side';
      continue;
    }

    const servingMatch = line.match(
      /^(?:Serving\s*Methode?|Metode\s*Penyajian|Cara\s*Penyajian|Cara\s*Saji)\s*:\s*(.*)$/i
    );
    if (servingMatch) {
      const t = ensureCurrent();
      if (servingMatch[1].trim()) t.serving.push(servingMatch[1].trim());
      section = 'serving';
      continue;
    }

    const criticalMatch = line.match(
      /^(?:Critical\s*Point|Titik\s*Kritis|Hal\s*Kritis|Perhatian\s*Khusus)\s*:\s*(.*)$/i
    );
    if (criticalMatch) {
      const t = ensureCurrent();
      if (criticalMatch[1].trim()) t.critical.push(criticalMatch[1].trim());
      section = 'critical';
      continue;
    }

    if (!current) continue;
    if (section === 'nama') {
      if (current.namaMenu === fallbackJudul || current.namaMenu.startsWith('Menu ')) {
        current.namaMenu = line.slice(0, 90);
      }
      section = 'none';
    } else if (section === 'desc') {
      current.desc.push(line);
    } else if (section === 'alat') {
      current.alat.push(line);
    } else if (section === 'bahan') {
      current.bahan.push(line);
    } else if (section === 'garnish') {
      current.garnish.push(line);
    } else if (section === 'side') {
      current.side.push(line);
    } else if (section === 'serving') {
      current.serving.push(line);
    } else if (section === 'critical') {
      current.critical.push(line);
    }
  }

  return blocks
    .filter(
      (b) =>
        b.desc.length > 0 ||
        b.alat.length > 0 ||
        b.bahan.length > 0 ||
        b.garnish.length > 0 ||
        b.side.length > 0 ||
        b.serving.length > 0 ||
        b.critical.length > 0
    )
    .map((b) => ({
      namaMenu: b.namaMenu.slice(0, 90),
      descriptionMenu: b.desc.join('; ').trim(),
      alatSaji: b.alat.join('; ').trim(),
      servingMethode: b.serving.join('; ').trim(),
      bahanBaku: b.bahan.join('; ').trim(),
      garnish: b.garnish.join('; ').trim(),
      sideDish: b.side.join('; ').trim(),
      criticalPoint: b.critical.join('; ').trim(),
    }));
}

export function buildNpdCompetencyQuestions(
  specs: NpdMenuSpec[],
  params: {
    examKategoriId?: string;
    createdBy: string;
    targetRole?: 'All' | StaffRole;
    maxQuestions?: number;
  }
): QuestionItem[] {
  const {
    examKategoriId = 'NPD',
    createdBy,
    targetRole = 'All',
    maxQuestions = 25,
  } = params;
  const isEnhancement = examKategoriId === 'EM';
  const katTag = isEnhancement ? 'EM' : 'NPD';
  const katDescLabel = isEnhancement ? 'Enchancment Menu' : 'New Product Development';
  const questions: QuestionItem[] = [];
  const baseStamp = Date.now();

  const otherValues = (idx: number, key: keyof Omit<NpdMenuSpec, 'namaMenu'>): string[] =>
    specs
      .filter((_, i) => i !== idx)
      .map((s) => s[key])
      .filter(Boolean);

  specs.forEach((spec, idx) => {
    const nama = spec.namaMenu.trim() || `Menu ${katTag}`;
    const summaryNote = [
      `Nama Menu: ${nama}`,
      spec.descriptionMenu ? `Description: ${spec.descriptionMenu}` : '',
      spec.alatSaji ? `Alat Saji: ${spec.alatSaji}` : '',
      spec.servingMethode ? `Serving Methode: ${spec.servingMethode}` : '',
      spec.bahanBaku ? `Bahan Baku: ${spec.bahanBaku}` : '',
      spec.garnish ? `Garnish: ${spec.garnish}` : '',
      spec.sideDish ? `Side Dish: ${spec.sideDish}` : '',
      spec.criticalPoint ? `Critical Point: ${spec.criticalPoint}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    const fields: Array<{
      label: string;
      val: string;
      key: keyof Omit<NpdMenuSpec, 'namaMenu'>;
      prompt: string;
      fallbacks: string[];
    }> = [
      {
        label: 'Description Menu',
        val: spec.descriptionMenu,
        key: 'descriptionMenu',
        prompt: `Apa Description Menu (deskripsi resmi) untuk menu ${katDescLabel} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.description,
      },
      {
        label: 'Alat Saji',
        val: spec.alatSaji,
        key: 'alatSaji',
        prompt: `Alat Saji apa yang wajib digunakan untuk menyajikan menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.alatSaji,
      },
      {
        label: 'Serving Methode',
        val: spec.servingMethode,
        key: 'servingMethode',
        prompt: `Bagaimana Serving Methode (metode penyajian standar) untuk menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.servingMethode,
      },
      {
        label: 'Bahan Baku',
        val: spec.bahanBaku,
        key: 'bahanBaku',
        prompt: `Bahan Baku utama apa yang digunakan dalam pembuatan menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.bahanBaku,
      },
      {
        label: 'Garnish',
        val: spec.garnish,
        key: 'garnish',
        prompt: `Garnish apa yang wajib ditambahkan pada penyajian menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.garnish,
      },
      {
        label: 'Side Dish',
        val: spec.sideDish,
        key: 'sideDish',
        prompt: `Side Dish pendamping apa yang disajikan bersama menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.sideDish,
      },
      {
        label: 'Critical Point',
        val: spec.criticalPoint,
        key: 'criticalPoint',
        prompt: `Apa Critical Point (titik kritis kualitas & standar) yang wajib dijaga pada menu ${katTag} "${nama}"?`,
        fallbacks: NPD_DISTRACTORS.criticalPoint,
      },
    ];

    for (const f of fields) {
      if (!f.val.trim() || questions.length >= maxQuestions) continue;
      const distractors = [...otherValues(idx, f.key), ...f.fallbacks];
      const { options, correctIndex } = shuffleWithCorrectIndex(f.val, distractors);
      questions.push({
        id: `${katTag.toLowerCase()}_q_${baseStamp}_${questions.length}`,
        category: 'Productions Knowledge',
        kategori: examKategoriId,
        topic: `${nama} · ${f.label}`.slice(0, 80),
        question: f.prompt.slice(0, 500),
        options,
        correctIndex,
        explanation: `Standar ${katTag} (${nama} — ${f.label}): ${f.val}. ${summaryNote}`.slice(0, 500),
        targetRole,
        isCustom: true,
        isActive: true,
        createdBy,
      });
    }
  });

  return questions.slice(0, maxQuestions);
}

/**
 * Generates up to maxQuestions (default 8) clean multiple-choice QuestionItem objects
 * from extracted PDF text, conforming to Firestore custom_questions validation rules.
 * Promotion PDFs strictly use only Nama Promo, Description, and Term & Condition sections.
 * NPD & EM PDFs extract Nama Menu, Description Menu, Alat Saji, Serving Methode, Bahan Baku, Garnish, Side Dish, and Critical Point.
 */
export function generateQuestionsFromPdfText(params: {
  judul: string;
  rawText: string;
  examKategoriId: string;
  examKategoriNama: string;
  createdBy: string;
  maxQuestions?: number;
}): QuestionItem[] {
  const {
    judul,
    rawText,
    examKategoriId,
    examKategoriNama,
    createdBy,
    maxQuestions = 8,
  } = params;

  if (
    examKategoriId === 'PR' ||
    examKategoriId === 'PROMO' ||
    examKategoriNama.toLowerCase().includes('promo')
  ) {
    return generatePromotionQuestionsFromPdf({
      judul,
      rawText,
      examKategoriId,
      createdBy,
      maxQuestions: Math.max(maxQuestions, 10),
    });
  }

  if (
    examKategoriId === 'NPD' ||
    examKategoriId === 'EM' ||
    examKategoriNama.toLowerCase().includes('new product') ||
    examKategoriNama.toLowerCase().includes('enchancment') ||
    examKategoriNama.toLowerCase().includes('enhancement')
  ) {
    const npdBlocks = parseNpdBlocks(
      rawText,
      judul.trim().slice(0, 60) || (examKategoriId === 'EM' ? 'Menu Enchancment' : 'Menu NPD')
    );
    if (npdBlocks.length > 0) {
      const npdQs = buildNpdCompetencyQuestions(npdBlocks, {
        examKategoriId,
        createdBy,
        maxQuestions: Math.max(maxQuestions, 14),
      });
      if (npdQs.length > 0) return npdQs;
    }
  }

  const cleanJudul = judul.trim().slice(0, 60) || 'Materi PDF';
  const examBucketCategory: 'Plat Calibrasi' | 'Productions Knowledge' =
    examKategoriId === 'SOS' || examKategoriId === 'SOS_PDF'
      ? 'Plat Calibrasi'
      : 'Productions Knowledge';

  // Split text into clean statements
  const cleanedLines = rawText
    .replace(/\[Halaman \d+\]/g, '\n')
    .replace(/[•▪◦●]/g, '\n')
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.replace(/^\d+[\).\s-]+/, '').replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 24 && s.length <= 260 && /[a-zA-Z]{4,}/.test(s));

  // Deduplicate similar lines
  const uniqueStatements: string[] = [];
  for (const line of cleanedLines) {
    if (!uniqueStatements.some((u) => u.toLowerCase() === line.toLowerCase())) {
      uniqueStatements.push(line);
    }
  }

  // Fallback single question if PDF had very little extractable text
  if (uniqueStatements.length === 0) {
    const snippet = rawText.replace(/\s+/g, ' ').trim().slice(0, 170);
    const { options, correctIndex } = shuffleWithCorrectIndex(
      snippet.length >= 10
        ? `Menerapkan standar pada dokumen ${cleanJudul}: ${snippet}`
        : `Mempelajari dan menerapkan seluruh prosedur resmi dalam materi ${cleanJudul}`,
      FALLBACK_NON_COMPLIANT_ACTIONS
    );
    return [
      {
        id: `pdf_q_${Date.now()}_0`,
        category: examBucketCategory,
        kategori: examKategoriId,
        topic: `${cleanJudul} · Ringkasan`.slice(0, 80),
        question: `Berdasarkan materi "${cleanJudul}" (${examKategoriNama}), tindakan operasional manakah yang sesuai standar?`.slice(
          0,
          500
        ),
        options,
        correctIndex,
        explanation: `Sesuai materi "${cleanJudul}": ${snippet || 'Ikuti standar operasional yang tertera pada dokumen PDF.'}`.slice(
          0,
          500
        ),
        targetRole: 'All',
        isCustom: true,
        isActive: true,
        createdBy,
      },
    ];
  }

  // Sample evenly across the document so questions cover beginning, middle, and end
  const selectedStatements: string[] = [];
  if (uniqueStatements.length <= maxQuestions) {
    selectedStatements.push(...uniqueStatements);
  } else {
    const step = uniqueStatements.length / maxQuestions;
    for (let i = 0; i < maxQuestions; i++) {
      const idx = Math.min(uniqueStatements.length - 1, Math.floor(i * step));
      selectedStatements.push(uniqueStatements[idx]);
    }
  }

  // Pre-collect key phrases and colon details for cross-question distractors
  const keyValuePairs = selectedStatements
    .map((s) => {
      const match = s.match(/^([^:]{4,55}):\s*(.{8,180})$/);
      return match ? { label: match[1].trim(), value: match[2].trim(), full: s } : null;
    })
    .filter((x): x is { label: string; value: string; full: string } => Boolean(x));

  const phrasePool = uniqueStatements.map((s) => {
    const words = s.split(' ');
    if (words.length >= 6) {
      const start = Math.floor(words.length / 2);
      return words.slice(start, Math.min(words.length, start + 4)).join(' ').replace(/[.,;:]$/, '');
    }
    return s.slice(0, 80);
  });

  const questions: QuestionItem[] = [];
  const baseStamp = Date.now();

  selectedStatements.forEach((stmt, idx) => {
    const kvMatch = stmt.match(/^([^:]{4,55}):\s*(.{8,180})$/);
    const numMatch = stmt.match(/\b(\d+(?:[.,]\d+)?)\s*(menit|detik|jam|hari|%|persen|gram|gr|ml|liter|cm|°c|derajat|kali|poin|langkah)\b/i);

    let questionText = '';
    let correctOpt = '';
    let distractorCandidates: string[] = [];

    if (kvMatch) {
      const label = kvMatch[1].trim();
      const val = kvMatch[2].trim();
      questionText = `Pada materi "${cleanJudul}", ketentuan atau penjelasan untuk "${label}" adalah...`;
      correctOpt = val;
      distractorCandidates = keyValuePairs
        .filter((p) => p.label !== label)
        .map((p) => p.value);
    } else if (numMatch && numMatch.index !== undefined) {
      const fullNumToken = numMatch[0];
      const numOnly = numMatch[1];
      const unitOnly = numMatch[2];
      const masked =
        stmt.slice(0, numMatch.index) +
        '____' +
        stmt.slice(numMatch.index + fullNumToken.length);
      questionText = `Lengkapi angka/ukuran standar pada materi "${cleanJudul}": "${masked}"`;
      correctOpt = fullNumToken;
      distractorCandidates = makeNumericDistractors(numOnly, unitOnly);
    } else {
      const words = stmt.split(' ');
      if (words.length >= 6) {
        const start = Math.floor(words.length / 2);
        const spanLen = Math.min(4, words.length - start);
        const targetPhrase = words.slice(start, start + spanLen).join(' ').replace(/[.,;:]$/, '');
        const masked = [
          ...words.slice(0, start),
          '____',
          ...words.slice(start + spanLen),
        ].join(' ');
        questionText = `Lengkapi poin prosedur dari materi "${cleanJudul}": "${masked}"`;
        correctOpt = targetPhrase;
        distractorCandidates = phrasePool.filter((_, pIdx) => pIdx !== idx);
      } else {
        questionText = `Berdasarkan materi "${cleanJudul}" (${examKategoriNama}), tindakan operasional manakah yang tepat?`;
        correctOpt = stmt;
        distractorCandidates = FALLBACK_NON_COMPLIANT_ACTIONS;
      }
    }

    const { options, correctIndex } = shuffleWithCorrectIndex(correctOpt, distractorCandidates);

    questions.push({
      id: `pdf_q_${baseStamp}_${idx}`,
      category: examBucketCategory,
      kategori: examKategoriId,
      topic: `${cleanJudul} · Soal ${idx + 1}`.slice(0, 80),
      question: questionText.slice(0, 500),
      options,
      correctIndex,
      explanation: `Sumber (${cleanJudul}): ${stmt}`.slice(0, 500),
      targetRole: 'All',
      isCustom: true,
      isActive: true,
      createdBy,
    });
  });

  return questions;
}
