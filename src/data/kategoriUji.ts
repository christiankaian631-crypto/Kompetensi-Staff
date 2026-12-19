export interface KategoriUji {
  id: string;
  nama: string;
  periodeStart: string;
  periodeEnd: string;
  aktif: boolean;
}

export const KATEGORI_UJI_STORAGE_KEY = 'sos_kategori_uji';
export const KATEGORI_UJI_EVENT = 'sos-kategori-updated';

export const DEFAULT_KATEGORI_UJI: KategoriUji[] = [
  {
    id: 'PK',
    nama: 'Product Knowledge',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'PR',
    nama: 'Promotion',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'NPD',
    nama: 'New Productions Development',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'EM',
    nama: 'Enchancment Menu',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'QC4',
    nama: '4 Quality Check',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'BUDAYA',
    nama: 'Budaya kerja & Visi Misi',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'P5',
    nama: 'P5',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: '3P',
    nama: '3P',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
  {
    id: 'SM',
    nama: 'Serving Methode',
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: true,
  },
];

export function loadKategoriUji(): KategoriUji[] {
  try {
    const raw = localStorage.getItem(KATEGORI_UJI_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const normalized = parsed.map((k) => ({
        id: String(k?.id || '').trim() || 'PK',
        nama: String(k?.nama || k?.id || 'Product Knowledge').trim(),
        periodeStart: String(k?.periodeStart || '2026-01-01'),
        periodeEnd: String(k?.periodeEnd || '2026-12-31'),
        aktif: Boolean(k?.aktif),
      }));
      const qc4FlagKey = 'sos_kategori_uji_qc4_v1';
      let current = normalized;
      let changed = false;
      if (!localStorage.getItem(qc4FlagKey)) {
        localStorage.setItem(qc4FlagKey, '1');
        if (!current.some((k) => k.id === 'QC4')) {
          const qc4Def = DEFAULT_KATEGORI_UJI.find((k) => k.id === 'QC4');
          if (qc4Def) {
            current = [...current, qc4Def];
            changed = true;
          }
        }
      }
      const pdfCatFlagKey = 'sos_kategori_uji_pdf10_v1';
      if (!localStorage.getItem(pdfCatFlagKey)) {
        localStorage.setItem(pdfCatFlagKey, '1');
        for (const reqId of ['BUDAYA', 'P5', '3P', 'SM']) {
          if (!current.some((k) => k.id === reqId)) {
            const def = DEFAULT_KATEGORI_UJI.find((k) => k.id === reqId);
            if (def) {
              current = [...current, def];
              changed = true;
            }
          }
        }
      }
      if (changed) {
        localStorage.setItem(KATEGORI_UJI_STORAGE_KEY, JSON.stringify(current));
      }
      return current;
    }
  } catch {
    // ignore storage read error
  }
  saveKategoriUji(DEFAULT_KATEGORI_UJI);
  return DEFAULT_KATEGORI_UJI;
}

export function saveKategoriUji(list: KategoriUji[]): void {
  try {
    localStorage.setItem(KATEGORI_UJI_STORAGE_KEY, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(KATEGORI_UJI_EVENT));
    }
  } catch {
    // ignore storage write error
  }
}

export function getTodayDateStr(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isKategoriDalamPeriode(
  k: KategoriUji,
  todayStr: string = getTodayDateStr()
): boolean {
  return Boolean(k.aktif && todayStr >= k.periodeStart && todayStr <= k.periodeEnd);
}

export function kategoriAktif(
  list: KategoriUji[] = loadKategoriUji(),
  todayStr: string = getTodayDateStr()
): KategoriUji[] {
  return list.filter((k) => isKategoriDalamPeriode(k, todayStr));
}

export function kategoriById(
  id?: string | null,
  list: KategoriUji[] = loadKategoriUji()
): KategoriUji {
  const normalized = (id || '').trim() || 'PK';
  const found = list.find((k) => k.id === normalized);
  if (found) return found;
  const fallbackDefault = DEFAULT_KATEGORI_UJI.find((k) => k.id === normalized);
  if (fallbackDefault) return fallbackDefault;
  return {
    id: normalized,
    nama: normalized === 'PK' ? 'Product Knowledge' : normalized,
    periodeStart: '2026-01-01',
    periodeEnd: '2026-12-31',
    aktif: false,
  };
}
