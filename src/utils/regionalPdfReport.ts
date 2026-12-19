import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { KategoriUji, kategoriById, loadKategoriUji } from '../data/kategoriUji';
import { ExamAttempt, ManPowerRecord, OUTLETS, OutletName, StaffRole } from '../types';

export type PdfCategoryKey =
  | 'npd'
  | 'sosCalibration'
  | 'sosImplementasi'
  | 'sosMateri'
  | 'enhancmentMenu'
  | 'promotion'
  | 'budayaVisiMisi'
  | 'p5'
  | 'p3'
  | 'qc4'
  | 'servingMethode';

export interface PdfCategoryColumn {
  key: PdfCategoryKey;
  label: string;
}

export const PDF_SCORE_CATEGORIES: readonly PdfCategoryColumn[] = [
  { key: 'npd', label: 'New Product Development' },
  { key: 'sosCalibration', label: 'SOS Calibration' },
  { key: 'sosImplementasi', label: 'SOS IMPLEMANTASI' },
  { key: 'sosMateri', label: 'SOS Materi' },
  { key: 'enhancmentMenu', label: 'Enhancment Menu' },
  { key: 'promotion', label: 'Promotion' },
  { key: 'budayaVisiMisi', label: 'Budaya kerja & Visi Misi' },
  { key: 'p5', label: 'P5' },
  { key: 'p3', label: '3P' },
  { key: 'qc4', label: '4QC' },
  { key: 'servingMethode', label: 'Serving Methode' },
];

export interface PdfEvalSource {
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  calibChecks: string[];
  implChecks: string[];
  calibScore: number;
  implScore: number;
  dateStr: string;
}

export interface PdfLiveRemark {
  no: number;
  code: string;
  label: string;
  remark: string;
}

export interface PdfLiveSource {
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  score: number;
  missRemarks: PdfLiveRemark[];
  dateStr: string;
}

export interface StaffOutletPdfRow {
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  scores: Record<PdfCategoryKey, number | null>;
  avgScore: number | null;
  untestedCount: number;
  statusLabel: 'EXCELLENT' | 'LULUS' | 'PERBAIKAN' | 'BELUM TES';
  calibDate: string;
  implDate: string;
  calibRemarks: PdfLiveRemark[];
  implRemarks: PdfLiveRemark[];
  examFindings: { date: string; category: string; topic: string }[];
}

export function resolveAttemptCategoryKey(
  attempt: ExamAttempt,
  kategoriList: KategoriUji[]
): PdfCategoryKey | null {
  const katId = (attempt.kategori || '').trim().toUpperCase();
  const katName = (
    attempt.kategori ? kategoriById(attempt.kategori, kategoriList).nama : ''
  )
    .trim()
    .toLowerCase();
  const examCat = (attempt.examCategory || '').trim().toLowerCase();
  const combined = `${katName} ${examCat}`.trim();

  // Direct ID checks first
  if (katId === 'NPD') return 'npd';
  if (katId === 'EM') return 'enhancmentMenu';
  if (katId === 'PR' || katId === 'PROMO') return 'promotion';
  if (katId === 'BUDAYA') return 'budayaVisiMisi';
  if (katId === 'P5') return 'p5';
  if (katId === '3P') return 'p3';
  if (katId === 'QC4' || katId === '4QC') return 'qc4';
  if (katId === 'SM' || katId === 'SERVING' || katId === 'SAJI') return 'servingMethode';
  if (katId === 'SOS' || katId === 'SOS_PDF') return 'sosMateri';

  // Name / examCategory fuzzy matching
  if (
    combined.includes('new product') ||
    combined.includes('new production') ||
    /\bnpd\b/.test(combined)
  ) {
    return 'npd';
  }
  if (
    combined.includes('enhanc') ||
    combined.includes('enchanc') ||
    /\bem\b/.test(combined)
  ) {
    return 'enhancmentMenu';
  }
  if (combined.includes('promo')) {
    return 'promotion';
  }
  if (
    combined.includes('budaya') ||
    combined.includes('visi') ||
    combined.includes('misi')
  ) {
    return 'budayaVisiMisi';
  }
  if (/\bp\s*5\b/.test(combined)) {
    return 'p5';
  }
  if (/\b3\s*p\b/.test(combined)) {
    return 'p3';
  }
  if (
    combined.includes('4qc') ||
    combined.includes('4 qc') ||
    combined.includes('4 quality') ||
    combined.includes('quality check')
  ) {
    return 'qc4';
  }
  if (
    combined.includes('serving') ||
    combined.includes('standart penyajian') ||
    combined.includes('standar penyajian') ||
    combined.includes('metode penyajian')
  ) {
    return 'servingMethode';
  }
  if (combined.includes('sos')) {
    return 'sosMateri';
  }

  return null;
}

const getAttemptDateStr = (a: ExamAttempt): string => {
  if (a.examDate) return a.examDate;
  if (a.createdAt && typeof a.createdAt.toDate === 'function') {
    return a.createdAt.toDate().toISOString().split('T')[0];
  }
  return '';
};

const getAttemptTimeMs = (a: ExamAttempt): number => {
  if (a.createdAt && typeof a.createdAt.toDate === 'function') {
    return a.createdAt.toDate().getTime();
  }
  if (typeof a.createdAtMs === 'number') return a.createdAtMs;
  if (a.examDate) {
    const parsed = Date.parse(a.examDate);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const makeEmptyScores = (): Record<PdfCategoryKey, number | null> => ({
  npd: null,
  sosCalibration: null,
  sosImplementasi: null,
  sosMateri: null,
  enhancmentMenu: null,
  promotion: null,
  budayaVisiMisi: null,
  p5: null,
  p3: null,
  qc4: null,
  servingMethode: null,
});

const formatMonthLabelId = (ym: string): string => {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Semua Bulan';
  const [y, m] = ym.split('-').map(Number);
  const months = [
    'Januari',
    'Februari',
    'Maret',
    'April',
    'Mei',
    'Juni',
    'Juli',
    'Agustus',
    'September',
    'Oktober',
    'November',
    'Desember',
  ];
  return `${months[(m - 1) % 12]} ${y}`;
};

const matchesPeriod = (recordDate: string, dateFilter: string, monthFilter: string): boolean => {
  if (dateFilter) return recordDate === dateFilter;
  if (monthFilter) return Boolean(recordDate) && recordDate.startsWith(monthFilter);
  return true;
};

const isTestedScore = (score: number | null): score is number =>
  score !== null && score > 0;

export interface GenerateOutletCategoryPdfParams {
  attempts: ExamAttempt[];
  evaluations: PdfEvalSource[];
  liveCalibs: PdfLiveSource[];
  liveImpls: PdfLiveSource[];
  manpowerList: ManPowerRecord[];
  outletFilter: string;
  dateFilter?: string;
  monthFilter?: string;
  searchTerm?: string;
  kategoriList?: KategoriUji[];
  fileNamePrefix?: string;
}

export function generateOutletCategoryPdf({
  attempts,
  evaluations,
  liveCalibs,
  liveImpls,
  manpowerList,
  outletFilter,
  dateFilter = '',
  monthFilter = '',
  searchTerm = '',
  kategoriList = loadKategoriUji(),
  fileNamePrefix = 'Justus_Laporan_Nilai_Per_Outlet',
}: GenerateOutletCategoryPdfParams): number {
  const term = searchTerm.trim().toLowerCase();

  const staffMap = new Map<string, StaffOutletPdfRow>();
  const ensureStaff = (
    outlet: OutletName,
    staffName: string,
    staffRole: StaffRole
  ): StaffOutletPdfRow => {
    const cleanName = staffName.trim();
    const key = `${outlet}::${cleanName.toLowerCase()}`;
    const existing = staffMap.get(key);
    if (existing) {
      return existing;
    }
    const created: StaffOutletPdfRow = {
      staffName: cleanName,
      staffRole,
      outlet,
      scores: makeEmptyScores(),
      avgScore: null,
      untestedCount: PDF_SCORE_CATEGORIES.length,
      statusLabel: 'BELUM TES',
      calibDate: '-',
      implDate: '-',
      calibRemarks: [],
      implRemarks: [],
      examFindings: [],
    };
    staffMap.set(key, created);
    return created;
  };

  // Seed active manpower first so every registered staff member appears under their outlet
  manpowerList.forEach((mp) => {
    if (!mp.isActive || mp.fullName.trim().length < 2) return;
    ensureStaff(mp.outlet, mp.fullName, mp.staffRole);
  });

  // Sort attempts newest-first so first score per category key is the latest
  const sortedAttempts = [...attempts].sort(
    (a, b) => getAttemptTimeMs(b) - getAttemptTimeMs(a)
  );
  sortedAttempts.forEach((a) => {
    const aDate = getAttemptDateStr(a);
    if (!matchesPeriod(aDate, dateFilter, monthFilter)) return;
    const row = ensureStaff(a.outlet, a.staffName, a.staffRole);
    const catKey = resolveAttemptCategoryKey(a, kategoriList);
    if (catKey && row.scores[catKey] === null) {
      const rounded = Math.round(a.totalScore);
      row.scores[catKey] = rounded > 0 ? rounded : null;
    }
    if (a.wrongTopics && a.wrongTopics.length > 0 && row.examFindings.length < 12) {
      const catLabel = catKey
        ? PDF_SCORE_CATEGORIES.find((c) => c.key === catKey)?.label || a.examCategory
        : a.examCategory;
      a.wrongTopics.slice(0, 3).forEach((topic) => {
        if (row.examFindings.length < 12) {
          row.examFindings.push({ date: aDate || '-', category: catLabel, topic });
        }
      });
    }
  });

  // Apply live calibrations (latest first assumed from Firestore order)
  const seenLiveCalib = new Set<string>();
  liveCalibs.forEach((lc) => {
    if (!matchesPeriod(lc.dateStr, dateFilter, monthFilter)) return;
    const key = `${lc.outlet}::${lc.staffName.trim().toLowerCase()}`;
    if (seenLiveCalib.has(key)) return;
    seenLiveCalib.add(key);
    const row = ensureStaff(lc.outlet, lc.staffName, lc.staffRole);
    const rounded = Math.round(lc.score);
    row.scores.sosCalibration = rounded > 0 ? rounded : null;
    row.calibDate = lc.dateStr || '-';
    row.calibRemarks = lc.missRemarks || [];
  });

  // Apply live implementations (latest first assumed from Firestore order)
  const seenLiveImpl = new Set<string>();
  liveImpls.forEach((lv) => {
    if (!matchesPeriod(lv.dateStr, dateFilter, monthFilter)) return;
    const key = `${lv.outlet}::${lv.staffName.trim().toLowerCase()}`;
    if (seenLiveImpl.has(key)) return;
    seenLiveImpl.add(key);
    const row = ensureStaff(lv.outlet, lv.staffName, lv.staffRole);
    const rounded = Math.round(lv.score);
    row.scores.sosImplementasi = rounded > 0 ? rounded : null;
    row.implDate = lv.dateStr || '-';
    row.implRemarks = lv.missRemarks || [];
  });

  // Manual manager SOS evaluations override when checkboxes were filled
  evaluations.forEach((ev) => {
    if (!matchesPeriod(ev.dateStr, dateFilter, monthFilter)) return;
    const row = ensureStaff(ev.outlet, ev.staffName, ev.staffRole);
    if (ev.calibChecks && ev.calibChecks.length > 0) {
      const rounded = Math.round(ev.calibScore);
      row.scores.sosCalibration = rounded > 0 ? rounded : null;
      row.calibDate = ev.dateStr || row.calibDate;
    }
    if (ev.implChecks && ev.implChecks.length > 0) {
      const rounded = Math.round(ev.implScore);
      row.scores.sosImplementasi = rounded > 0 ? rounded : null;
      row.implDate = ev.dateStr || row.implDate;
    }
  });

  // Compute averages & status (0 / empty treated as 'Belum Tes'), then apply outlet/search filters
  const filteredRows = Array.from(staffMap.values())
    .map((r) => {
      const testedVals = PDF_SCORE_CATEGORIES.map((c) => r.scores[c.key]).filter(
        isTestedScore
      );
      const untestedCount = PDF_SCORE_CATEGORIES.length - testedVals.length;
      const avgScore =
        testedVals.length > 0
          ? Math.round(testedVals.reduce((sum, v) => sum + v, 0) / testedVals.length)
          : null;
      let statusLabel: StaffOutletPdfRow['statusLabel'] = 'BELUM TES';
      if (avgScore !== null) {
        if (avgScore >= 85) statusLabel = 'EXCELLENT';
        else if (avgScore >= 70) statusLabel = 'LULUS';
        else statusLabel = 'PERBAIKAN';
      }
      return { ...r, avgScore, untestedCount, statusLabel };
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
    });

  // Group strictly by outlet
  const outletGroups = new Map<OutletName, StaffOutletPdfRow[]>();
  filteredRows.forEach((r) => {
    const arr = outletGroups.get(r.outlet) || [];
    arr.push(r);
    outletGroups.set(r.outlet, arr);
  });

  const orderedOutlets = Array.from(outletGroups.keys()).sort((a, b) => {
    const idxA = OUTLETS.indexOf(a);
    const idxB = OUTLETS.indexOf(b);
    if (idxA !== -1 && idxB !== -1) return idxA - idxB;
    if (idxA !== -1) return -1;
    if (idxB !== -1) return 1;
    return a.localeCompare(b);
  });

  if (orderedOutlets.length === 0) {
    return 0;
  }

  const docPdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const printDate = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const periodLabel = dateFilter
    ? `Tanggal ${dateFilter}`
    : formatMonthLabelId(monthFilter);

  orderedOutlets.forEach((outletName, outletIdx) => {
    if (outletIdx > 0) {
      docPdf.addPage('a4', 'landscape');
    }

    const staffRows = (outletGroups.get(outletName) || []).sort((a, b) => {
      const aScore = a.avgScore ?? -1;
      const bScore = b.avgScore ?? -1;
      if (bScore !== aScore) return bScore - aScore;
      return a.staffName.localeCompare(b.staffName);
    });

    const totalBelumLengkap = staffRows.filter((r) => r.untestedCount > 0).length;

    // Header Title
    docPdf.setTextColor(28, 25, 23);
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(13);
    docPdf.text('JUSTUS STEAKHOUSE — LAPORAN NILAI KOMPETENSI STAFF', 10, 13);

    // Outlet banner bar
    docPdf.setFillColor(180, 83, 9);
    docPdf.roundedRect(10, 16, 277, 8, 1.5, 1.5, 'F');
    docPdf.setTextColor(255, 255, 255);
    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(10);
    docPdf.text(`OUTLET: ${outletName.toUpperCase()}`, 14, 21.3);
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(8.2);
    docPdf.text(
      `Periode: ${periodLabel}  |  Total Staff: ${staffRows.length}  |  Ada Kategori Belum Tes: ${totalBelumLengkap}  |  Dicetak: ${printDate}`,
      283,
      21.3,
      { align: 'right' }
    );

    docPdf.setTextColor(100, 100, 100);
    docPdf.setFontSize(7);
    docPdf.text(
      'Keterangan: Nilai kosong / 0 pada periode tersebut = "Belum Tes" (belum dilakukan test) & tidak dihitung ke rata-rata · Excellent >= 85% · Lulus >= 70%',
      10,
      28.5
    );

    const headRow = [
      'No',
      'Nama Staff',
      'Jabatan',
      ...PDF_SCORE_CATEGORIES.map((c) => c.label),
      'Rata-rata',
      'Status',
    ];

    const bodyRows = staffRows.map((r, idx) => [
      String(idx + 1),
      r.staffName,
      r.staffRole,
      ...PDF_SCORE_CATEGORIES.map((c) => {
        const val = r.scores[c.key];
        return isTestedScore(val) ? `${val}%` : 'Belum Tes';
      }),
      r.avgScore !== null ? `${r.avgScore}%` : 'Belum Tes',
      r.statusLabel,
    ]);

    // Compute Outlet Average footer row (excluding null / 0 Belum Tes)
    const catAvgs = PDF_SCORE_CATEGORIES.map((c) => {
      const vals = staffRows
        .map((r) => r.scores[c.key])
        .filter(isTestedScore);
      if (vals.length === 0) return 'Belum Tes';
      return `${Math.round(vals.reduce((s, v) => s + v, 0) / vals.length)}%`;
    });
    const overallVals = staffRows
      .map((r) => r.avgScore)
      .filter(isTestedScore);
    const overallAvgStr =
      overallVals.length > 0
        ? `${Math.round(overallVals.reduce((s, v) => s + v, 0) / overallVals.length)}%`
        : 'Belum Tes';
    const footRow = ['', `RATA-RATA ${outletName.toUpperCase()}`, '', ...catAvgs, overallAvgStr, ''];

    autoTable(docPdf, {
      startY: 31,
      margin: { left: 10, right: 10, bottom: 14 },
      head: [headRow],
      body: bodyRows,
      foot: [footRow],
      theme: 'grid',
      styles: {
        fontSize: 6.4,
        cellPadding: { top: 2.1, right: 1.2, bottom: 2.1, left: 1.2 },
        valign: 'middle',
        textColor: [28, 25, 23],
        lineColor: [214, 211, 209],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [41, 37, 36],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 6.0,
      },
      footStyles: {
        fillColor: [254, 243, 199],
        textColor: [120, 53, 15],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 6.2,
      },
      alternateRowStyles: {
        fillColor: [250, 250, 249],
      },
      columnStyles: {
        0: { cellWidth: 6, halign: 'center' },
        1: { cellWidth: 29, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 21, halign: 'left' },
        3: { cellWidth: 18, halign: 'center' }, // New Product Development
        4: { cellWidth: 17, halign: 'center' }, // SOS Calibration
        5: { cellWidth: 18, halign: 'center' }, // SOS IMPLEMANTASI
        6: { cellWidth: 16, halign: 'center' }, // SOS Materi
        7: { cellWidth: 17, halign: 'center' }, // Enhancment Menu
        8: { cellWidth: 16, halign: 'center' }, // Promotion
        9: { cellWidth: 20, halign: 'center' }, // Budaya kerja & Visi Misi
        10: { cellWidth: 13, halign: 'center' }, // P5
        11: { cellWidth: 13, halign: 'center' }, // 3P
        12: { cellWidth: 13, halign: 'center' }, // 4QC
        13: { cellWidth: 17, halign: 'center' }, // Serving Methode
        14: { cellWidth: 15, halign: 'center', fontStyle: 'bold' }, // Rata-rata
        15: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }, // Status
      },
      didParseCell: (data) => {
        if (data.section === 'foot' && data.column.index === 1) {
          data.cell.styles.halign = 'left';
        }
        if (data.section === 'foot' && data.column.index >= 3 && data.column.index <= 14) {
          if (String(data.cell.raw || '') === 'Belum Tes') {
            data.cell.styles.fontStyle = 'italic';
            data.cell.styles.textColor = [146, 64, 14];
            data.cell.styles.fontSize = 5.4;
          }
        }
        if (data.section === 'body' && data.column.index === 15) {
          const val = String(data.cell.raw || '');
          if (val === 'EXCELLENT') data.cell.styles.textColor = [180, 83, 9];
          else if (val === 'LULUS') data.cell.styles.textColor = [5, 150, 105];
          else if (val === 'PERBAIKAN') data.cell.styles.textColor = [220, 38, 38];
          else {
            data.cell.styles.textColor = [120, 113, 108];
            data.cell.styles.fontStyle = 'italic';
          }
        }
        if (data.section === 'body' && data.column.index >= 3 && data.column.index <= 14) {
          const txt = String(data.cell.raw || '');
          if (txt === 'Belum Tes') {
            data.cell.styles.textColor = [168, 162, 158];
            data.cell.styles.fontStyle = 'italic';
            data.cell.styles.fontSize = 5.4;
          } else {
            const num = parseInt(txt, 10);
            if (Number.isFinite(num)) {
              if (num >= 85) data.cell.styles.textColor = [5, 150, 105];
              else if (num < 70) data.cell.styles.textColor = [220, 38, 38];
            }
          }
        }
      },
    });

    // Outlet-scoped remarks & findings table (if any)
    const remarkRows: string[][] = [];
    staffRows.forEach((r) => {
      r.calibRemarks.forEach((m) => {
        remarkRows.push([
          r.staffName,
          r.calibDate,
          'SOS Calibration',
          `#${m.no} (${m.code}) ${m.label}`,
          m.remark,
        ]);
      });
      r.implRemarks.forEach((m) => {
        remarkRows.push([
          r.staffName,
          r.implDate,
          'SOS IMPLEMANTASI',
          `#${m.no} (${m.code}) ${m.label}`,
          m.remark,
        ]);
      });
      r.examFindings.forEach((f) => {
        remarkRows.push([
          r.staffName,
          f.date,
          f.category,
          f.topic,
          'Perlu pengulangan materi',
        ]);
      });
    });

    if (remarkRows.length > 0) {
      const prevY =
        (docPdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 90;
      const startRemarkY = prevY + 9 > 185 ? undefined : prevY + 9;
      if (startRemarkY === undefined) {
        docPdf.addPage('a4', 'landscape');
        docPdf.setTextColor(153, 27, 27);
        docPdf.setFont('helvetica', 'bold');
        docPdf.setFontSize(9.5);
        docPdf.text(`Rekap Temuan & Remark (${outletName})`, 10, 14);
      } else {
        docPdf.setTextColor(153, 27, 27);
        docPdf.setFont('helvetica', 'bold');
        docPdf.setFontSize(9.5);
        docPdf.text(`Rekap Temuan & Remark (${outletName})`, 10, prevY + 6.5);
      }

      autoTable(docPdf, {
        startY: startRemarkY === undefined ? 18 : startRemarkY,
        margin: { left: 10, right: 10, bottom: 14 },
        head: [['Nama Staff', 'Tanggal', 'Kategori', 'Langkah / Topik Terlewat', 'Remark']],
        body: remarkRows,
        theme: 'grid',
        styles: { fontSize: 6.8, cellPadding: 1.8 },
        headStyles: { fillColor: [153, 27, 27], textColor: [255, 255, 255], fontSize: 6.8 },
        columnStyles: {
          0: { cellWidth: 42 },
          1: { cellWidth: 22, halign: 'center' },
          2: { cellWidth: 38 },
          3: { cellWidth: 95 },
          4: { cellWidth: 80 },
        },
      });
    }
  });

  // Add page numbers footer across all pages
  const totalPages = docPdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    docPdf.setPage(p);
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(7.2);
    docPdf.setTextColor(120, 113, 108);
    docPdf.text(
      `Justus Steakhouse · Laporan Nilai Kompetensi per Outlet`,
      10,
      204
    );
    docPdf.text(`Halaman ${p} dari ${totalPages}`, 287, 204, { align: 'right' });
  }

  const safeOutletSuffix =
    outletFilter !== 'All'
      ? `_${outletFilter.replace(/[^a-zA-Z0-9]+/g, '_')}`
      : '_Semua_Outlet';
  const todayStr = new Date().toISOString().slice(0, 10);
  docPdf.save(`${fileNamePrefix}${safeOutletSuffix}_${todayStr}.pdf`);
  return orderedOutlets.length;
}
