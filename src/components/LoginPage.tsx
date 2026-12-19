import React, { useState } from 'react';
import { AlertCircle, Loader2, ShieldCheck } from 'lucide-react';
import heroSteakhouseImg from '../assets/images/hero_steakhouse_plating_1796820455570.jpg';

interface LoginPageProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string;
  hasSharedExam?: boolean;
}

const GoogleLogo: React.FC = () => (
  <svg
    className="w-5 h-5 shrink-0"
    viewBox="0 0 24 24"
    aria-hidden="true"
  >
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14A11.995 11.995 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24A7.18 7.18 0 0 1 4.9 12c0-.78.14-1.54.38-2.24V6.62H1.29A11.995 11.995 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A11.995 11.995 0 0 0 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const LoginPage: React.FC<LoginPageProps> = ({
  onSignIn,
  loading,
  error,
  hasSharedExam = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="relative z-10 min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#0e0d0c] text-stone-100">
      {/* Left Visual / Editorial Panel */}
      <section className="relative lg:col-span-7 min-h-[240px] lg:min-h-screen flex flex-col justify-between overflow-hidden bg-gradient-to-br from-stone-900 via-[#1a1613] to-[#0e0d0c]">
        {!imgFailed && (
          <img
            src={heroSteakhouseImg}
            alt="Hidangan steak premium Justus Steakhouse"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0e0d0c]/95 via-[#0e0d0c]/45 to-[#0e0d0c]/30"
        />

        <div className="relative z-10 p-6 sm:p-10 lg:p-14">
          <p className="font-display text-2xl sm:text-[26px] font-bold tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] whitespace-nowrap">
            Justus Steakhouse
          </p>
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:p-14 max-w-2xl space-y-4">
          <p className="text-xs font-medium text-amber-400 tracking-wide">
            Standar Operasional &amp; Evaluasi Staff Outlet
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-white leading-[1.12]">
            Portal Uji Kompetensi Staff
          </h1>
          <p className="hidden sm:block text-sm sm:text-base text-stone-200/90 leading-relaxed max-w-xl">
            Pelajari materi layanan, kerjakan evaluasi kompetensi berbatas waktu, dan pantau peringkat Best Employee di seluruh outlet Justus Steakhouse.
          </p>
          <div className="hidden sm:flex flex-wrap items-center gap-2 pt-2 text-xs text-stone-300/90">
            <span>SOS 42 Langkah</span>
            <span aria-hidden="true" className="text-stone-500">·</span>
            <span>Product Knowledge</span>
            <span aria-hidden="true" className="text-stone-500">·</span>
            <span>Calibrasi &amp; Monitoring SOS</span>
            <span aria-hidden="true" className="text-stone-500">·</span>
            <span>Laporan PDF Outlet</span>
          </div>
        </div>
      </section>

      {/* Right Sign-In Panel */}
      <section className="lg:col-span-5 flex flex-col justify-between bg-[#141210] border-t lg:border-t-0 lg:border-l border-stone-800/90 p-8 sm:p-12 lg:p-16">
        <div className="hidden lg:flex items-center justify-end text-xs text-stone-500">
          <span>Akses Terverifikasi Google</span>
        </div>

        <div className="w-full max-w-sm mx-auto py-8 lg:py-12 space-y-8">
          <div className="space-y-3">
            <p className="text-xs font-medium text-amber-500 tracking-wide">
              {hasSharedExam ? 'Undangan Uji Kompetensi' : 'Autentikasi Akun Staff'}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-100 leading-tight">
              {hasSharedExam ? 'Masuk untuk Membuka Soal' : 'Masuk ke Portal'}
            </h2>
            <p className="text-sm text-stone-400 leading-relaxed">
              {hasSharedExam
                ? 'Anda membuka link soal uji kompetensi. Masuk dengan akun Google agar soal sesuai nama & outlet langsung terbuka dan nilai tercatat aman.'
                : 'Gunakan akun Google Anda untuk mengakses materi, mengerjakan uji kompetensi, dan menyimpan riwayat penilaian secara aman.'}
            </p>
          </div>

          <div className="space-y-4">
            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3.5 rounded-lg bg-red-950/45 border border-red-800/80 text-xs text-red-200 leading-relaxed"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={onSignIn}
              className="w-full min-h-[48px] px-5 py-3.5 rounded-lg bg-white hover:bg-stone-100 active:bg-stone-200 disabled:opacity-60 disabled:cursor-not-allowed text-stone-900 font-semibold text-sm flex items-center justify-center gap-3 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-stone-700 shrink-0" />
                  <span>Menghubungkan ke Google...</span>
                </>
              ) : (
                <>
                  <GoogleLogo />
                  <span>Masuk dengan Google</span>
                </>
              )}
            </button>

            <p className="text-xs text-stone-500 text-center">
              Pastikan jendela pop-up browser diizinkan untuk menyelesaikan login.
            </p>
          </div>

          <div className="pt-6 border-t border-stone-800/80 space-y-3">
            <p className="text-xs font-medium text-stone-300">
              Yang tersedia setelah masuk
            </p>
            <ul className="space-y-2 text-xs text-stone-400 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="text-amber-500 mt-0.5">•</span>
                <span>Materi lengkap SOS, NPD, Enhancement Menu, dan Promotion</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="text-amber-500 mt-0.5">•</span>
                <span>Uji kompetensi gabungan semua materi dengan timer hitung mundur</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span aria-hidden="true" className="text-amber-500 mt-0.5">•</span>
                <span>Peringkat Best Employee Outlet dan rekap laporan PDF per outlet</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-6 border-t border-stone-800/60 text-xs text-stone-500">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-500/80 shrink-0" />
            <span>Koneksi terenkripsi Google</span>
          </span>
          <span className="whitespace-nowrap">Justus Steakhouse</span>
        </div>
      </section>
    </div>
  );
};
