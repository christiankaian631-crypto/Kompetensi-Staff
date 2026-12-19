import React, { useEffect, useMemo, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Award, FileCheck, AlertTriangle, Clock, Play, Trash2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { kategoriById, KATEGORI_UJI_EVENT, KategoriUji, loadKategoriUji } from '../data/kategoriUji';
import {
  EXAM_PROGRESS_EVENT,
  ExamProgressDraft,
  hapusProgress,
  listAllProgress,
} from '../data/examProgress';
import { ExamAttempt, normalizeValidRole } from '../types';

interface StaffHistoryViewProps {
  uid: string;
  onStartNewExam: () => void;
  onResumeDraft?: (draftKey: string) => void;
}

export const StaffHistoryView: React.FC<StaffHistoryViewProps> = ({
  uid,
  onStartNewExam,
  onResumeDraft,
}) => {
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [kategoriList, setKategoriList] = useState<KategoriUji[]>(() => loadKategoriUji());
  const [inProgressDrafts, setInProgressDrafts] = useState<ExamProgressDraft[]>(() =>
    listAllProgress(uid)
  );
  const [filterKategori, setFilterKategori] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const syncKat = () => setKategoriList(loadKategoriUji());
    window.addEventListener(KATEGORI_UJI_EVENT, syncKat);
    return () => window.removeEventListener(KATEGORI_UJI_EVENT, syncKat);
  }, []);

  useEffect(() => {
    const syncProgress = () => setInProgressDrafts(listAllProgress(uid));
    syncProgress();
    window.addEventListener(EXAM_PROGRESS_EVENT, syncProgress);
    return () => window.removeEventListener(EXAM_PROGRESS_EVENT, syncProgress);
  }, [uid]);

  useEffect(() => {
    const q = query(
      collection(db, 'exam_attempts'),
      where('userId', '==', uid),
      limit(50)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ExamAttempt[] = snap.docs
          .map((d) => {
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
          })
          .sort((a, b) => {
            const aTime = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
            const bTime = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
            return bTime - aTime;
          });
        setAttempts(list);
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        handleFirestoreError(error, OperationType.LIST, 'exam_attempts');
      }
    );

    return unsub;
  }, [uid]);

  const filteredDrafts = useMemo(() => {
    if (!filterKategori) return inProgressDrafts;
    return inProgressDrafts.filter((d) => {
      const katCode = d.sosSelection.startsWith('CAT:') ? d.sosSelection.slice(4) : 'SOS';
      return katCode === filterKategori;
    });
  }, [inProgressDrafts, filterKategori]);

  const filteredAttempts = useMemo(() => {
    if (!filterKategori) return attempts;
    return attempts.filter((a) => (a.kategori || 'PK') === filterKategori);
  }, [attempts, filterKategori]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-stone-800 pb-5">
        <div>
          <p className="text-xs font-medium text-amber-500 tracking-wide mb-1">
            Catatan Sertifikasi Personal
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-stone-100">
            Riwayat Uji Kompetensi Saya
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="filter-kategori-history"
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            className="bg-[#181614] border border-stone-700 rounded-lg px-3 py-2 text-xs text-stone-100 focus:outline-none focus:border-amber-500"
          >
            <option value="">Semua Kategori</option>
            {kategoriList.map((k) => (
              <option key={k.id} value={k.id}>
                {k.nama} ({k.periodeStart} s/d {k.periodeEnd}) {k.aktif ? '✅' : '⏸️'}
              </option>
            ))}
            <option value="SOS">SOS General Service</option>
          </select>
          <button
            type="button"
            onClick={onStartNewExam}
            className="px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Ikuti Ujian Baru
          </button>
        </div>
      </div>

      {/* Incomplete / Resumable Progress Cards */}
      {filteredDrafts.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-amber-400">
            Ujian Belum Selesai — Dapat Dilanjutkan ({filteredDrafts.length})
          </h3>
          <div className="space-y-3">
            {filteredDrafts.map((draft) => (
              <div
                key={draft.key}
                className="bg-[#181614] border border-amber-600/50 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                    <span className="font-semibold text-stone-100">{draft.staffName}</span>
                    <span>·</span>
                    <span>{draft.outlet}</span>
                    <span>·</span>
                    <span>{draft.staffRole}</span>
                    <span>·</span>
                    <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                      {draft.kategoriLabel}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="font-semibold text-amber-400">
                      ⏳ {draft.answeredCount}/{draft.totalQuestions} soal terjawab
                    </span>
                    <span className="text-stone-500">·</span>
                    <span className="font-mono text-stone-200 tabular-nums">
                      Skor sementara: {draft.provisionalScore}/100
                    </span>
                    <span className="text-stone-500">·</span>
                    <span className="text-amber-300 font-medium">{draft.status}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {onResumeDraft && (
                    <button
                      type="button"
                      onClick={() => onResumeDraft(draft.key)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Lanjutkan Soal</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => hapusProgress(draft.staffName, draft.sosSelection)}
                    aria-label="Hapus draft progress"
                    className="p-2 text-stone-500 hover:text-red-400 border border-stone-800 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-[#181614] border border-stone-800 animate-pulse" />
          ))}
        </div>
      ) : filteredAttempts.length === 0 && filteredDrafts.length === 0 ? (
        <div className="bg-[#181614] border border-stone-800 rounded-xl p-10 text-center space-y-4">
          <Award className="w-8 h-8 text-amber-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-stone-100">
              Belum Ada Riwayat Uji Kompetensi
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Anda belum menyelesaikan evaluasi pada filter kategori ini. Mulai ujian untuk mencatat skor kompetensi.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartNewExam}
            className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-xs rounded-lg transition-colors cursor-pointer"
          >
            Mulai Uji Kompetensi
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredAttempts.map((a) => {
            const dateStr = a.createdAt?.toDate
              ? a.createdAt.toDate().toLocaleString('id-ID', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })
              : 'Baru saja';
            const katLabel = a.kategori
              ? a.kategori === 'SOS'
                ? 'SOS General Service'
                : kategoriById(a.kategori, kategoriList).nama
              : null;

            return (
              <div
                key={a.id}
                className="bg-[#181614] border border-stone-800 rounded-xl p-6 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
                      <span>{dateStr}</span>
                      <span>·</span>
                      <span>{a.outlet}</span>
                      <span>·</span>
                      <span>{a.staffRole}</span>
                      <span>·</span>
                      <span>{a.examCategory}</span>
                      {katLabel && (
                        <span className="px-2 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-300 font-medium">
                          {katLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                        {a.totalScore}%
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          a.status === 'Lulus'
                            ? 'text-emerald-400'
                            : a.status === 'Perlu Kalibrasi'
                            ? 'text-amber-400'
                            : 'text-red-400'
                        }`}
                      >
                        ✅ Selesai {a.totalScore}/100 ({a.status})
                      </span>
                      <span className="text-xs text-stone-400 font-mono tabular-nums">
                        ({a.correctCount}/{a.totalQuestions} soal)
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 text-xs">
                    <div>
                      <span className="text-stone-400 block">Plat Calibrasi</span>
                      <span className="font-mono font-semibold text-stone-100 tabular-nums">
                        {a.platCalibrasiScore}%
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400 block">Productions</span>
                      <span className="font-mono font-semibold text-stone-100 tabular-nums">
                        {a.productionsScore}%
                      </span>
                    </div>
                    <div>
                      <span className="text-stone-400 block">Verifikasi Manajer</span>
                      <span className="inline-flex items-center gap-1 font-medium text-stone-200 mt-0.5">
                        {a.reviewStatus === 'Verified' ? (
                          <FileCheck className="w-3.5 h-3.5 text-emerald-400" />
                        ) : a.reviewStatus === 'Remedial Required' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        {a.reviewStatus}
                      </span>
                    </div>
                  </div>
                </div>

                {a.wrongTopics.length > 0 && (
                  <div className="pt-3 border-t border-stone-800/70 text-xs text-stone-400">
                    <span className="text-stone-300 font-medium">Topik Perlu Diperkuat: </span>
                    {a.wrongTopics.join(' · ')}
                  </div>
                )}

                {a.managerNote && (
                  <div className="p-3 rounded-lg bg-[#12100e] border border-stone-800 text-xs text-stone-300">
                    <span className="font-semibold text-amber-400">Catatan Manajer: </span>
                    {a.managerNote}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
