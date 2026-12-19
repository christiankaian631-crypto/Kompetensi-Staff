import { OutletName, StaffRole } from '../types';

export interface ExamProgressDraft {
  key: string;
  uid: string;
  staffName: string;
  staffRole: StaffRole;
  outlet: OutletName;
  examDate: string;
  sosSelection: string;
  kategoriLabel: string;
  answers: Record<string, number>;
  essayAnswers?: Record<string, string>;
  lastIndex: number;
  elapsedSec: number;
  answeredCount: number;
  totalQuestions: number;
  provisionalScore: number;
  status: 'BELUM SELESAI - BISA DILANJUTKAN';
  updatedAtMs: number;
}

export const EXAM_PROGRESS_EVENT = 'sos-exam-progress-updated';
const PROGRESS_INDEX_KEY = 'sos_progress_index_v1';

export function progressKey(staffName: string, sosSelection: string): string {
  const safeStaff = staffName.trim().toLowerCase() || 'staff';
  const safeSel = (sosSelection || 'ALL').trim();
  return `sos_progress_${safeStaff}_${safeSel}`;
}

export function simpanProgress(draft: Omit<ExamProgressDraft, 'key' | 'status' | 'updatedAtMs'>): ExamProgressDraft {
  const key = progressKey(draft.staffName, draft.sosSelection);
  const full: ExamProgressDraft = {
    ...draft,
    key,
    status: 'BELUM SELESAI - BISA DILANJUTKAN',
    updatedAtMs: Date.now(),
  };

  try {
    localStorage.setItem(key, JSON.stringify(full));
    const rawIdx = localStorage.getItem(PROGRESS_INDEX_KEY);
    const parsedIdx: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    const nextIdx = Array.isArray(parsedIdx)
      ? [key, ...parsedIdx.filter((k) => k !== key)]
      : [key];
    localStorage.setItem(PROGRESS_INDEX_KEY, JSON.stringify(nextIdx));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(EXAM_PROGRESS_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }

  return full;
}

export function ambilProgress(staffName: string, sosSelection: string): ExamProgressDraft | null {
  try {
    const raw = localStorage.getItem(progressKey(staffName, sosSelection));
    return raw ? (JSON.parse(raw) as ExamProgressDraft) : null;
  } catch {
    return null;
  }
}

export function ambilProgressByKey(key: string): ExamProgressDraft | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as ExamProgressDraft) : null;
  } catch {
    return null;
  }
}

export function hapusProgress(staffName: string, sosSelection: string): void {
  const key = progressKey(staffName, sosSelection);
  try {
    localStorage.removeItem(key);
    const rawIdx = localStorage.getItem(PROGRESS_INDEX_KEY);
    const parsedIdx: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    if (Array.isArray(parsedIdx)) {
      localStorage.setItem(
        PROGRESS_INDEX_KEY,
        JSON.stringify(parsedIdx.filter((k) => k !== key))
      );
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(EXAM_PROGRESS_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

export function listAllProgress(uid?: string): ExamProgressDraft[] {
  try {
    const rawIdx = localStorage.getItem(PROGRESS_INDEX_KEY);
    const keys: string[] = rawIdx ? JSON.parse(rawIdx) : [];
    const results: ExamProgressDraft[] = [];

    if (Array.isArray(keys)) {
      keys.forEach((k) => {
        const item = ambilProgressByKey(k);
        if (item && (!uid || !item.uid || item.uid === uid)) {
          results.push(item);
        }
      });
    }

    return results.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
  } catch {
    return [];
  }
}
