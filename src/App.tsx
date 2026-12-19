import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { LogOut, ShieldCheck, Trophy, BookMarked, FileQuestion, ClipboardCheck, ClipboardList, History, LayoutDashboard, Eye, Users } from 'lucide-react';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './firebase';
import { normalizeValidRole, OutletName, StaffProfile, StaffRole } from './types';
import { CalibrationReferenceView } from './components/CalibrationReferenceView';
import { SosMaterialsView } from './components/SosMaterialsView';
import { SoalUjiPanel } from './components/SoalUjiPanel';
import { CompetencyExamView } from './components/CompetencyExamView';
import { StaffHistoryView } from './components/StaffHistoryView';
import { ManagerDashboardView } from './components/ManagerDashboardView';
import { VisitorSosMonitorView } from './components/VisitorSosMonitorView';
import { ManPowerPanel } from './components/ManPowerPanel';
import { LoginPage } from './components/LoginPage';

type ActiveTab = 'reference' | 'sos' | 'soal' | 'exam' | 'history' | 'calibrasi' | 'visitor' | 'manpower' | 'manager';

function getInitialSharedExamId(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('ujian')?.trim() || '';
    if (raw && /^[a-zA-Z0-9_-]{1,128}$/.test(raw)) {
      return raw;
    }
  } catch {
    return null;
  }
  return null;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [sharedExamId, setSharedExamId] = useState<string | null>(() => getInitialSharedExamId());
  const [activeTab, setActiveTab] = useState<ActiveTab>(() =>
    getInitialSharedExamId() ? 'exam' : 'reference'
  );
  const [resumeProgressKey, setResumeProgressKey] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    testConnection();

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setIsAdmin(false);
        setAuthReady(true);
        return;
      }

      try {
        const isBootstrappedAdmin =
          firebaseUser.emailVerified &&
          firebaseUser.email === BOOTSTRAPPED_ADMIN_EMAIL;

        let hasAdminDoc = false;
        if (!isBootstrappedAdmin && firebaseUser.emailVerified) {
          try {
            const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
            hasAdminDoc = adminSnap.exists();
          } catch {
            hasAdminDoc = false;
          }
        }
        setIsAdmin(isBootstrappedAdmin || hasAdminDoc);

        const profileRef = doc(db, 'staff_profiles', firebaseUser.uid);
        const profileSnap = await getDoc(profileRef);
        if (profileSnap.exists()) {
          const loaded = profileSnap.data() as StaffProfile;
          setProfile({
            ...loaded,
            staffRole: normalizeValidRole(loaded.staffRole),
          });
        } else {
          setProfile(null);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `staff_profiles/${firebaseUser.uid}`);
      } finally {
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  const handleSignIn = async () => {
    setAuthError('');
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError('Jendela login Google ditutup sebelum selesai. Silakan coba lagi.');
      } else if (code === 'auth/cancelled-popup-request') {
        setAuthError('');
      } else if (code === 'auth/popup-blocked') {
        setAuthError(
          'Pop-up login diblokir browser. Izinkan pop-up untuk situs ini lalu klik Masuk dengan Google lagi.'
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Domain situs ini belum terdaftar pada Authorized Domains di Firebase Authentication.'
        );
      } else if (code === 'auth/network-request-failed') {
        setAuthError('Koneksi jaringan terganggu. Periksa koneksi internet Anda lalu coba lagi.');
      } else {
        setAuthError(
          error instanceof Error
            ? error.message
            : 'Gagal masuk dengan akun Google. Silakan coba lagi.'
        );
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setActiveTab('reference');
  };

  const handleSaveProfile = async (data: {
    fullName: string;
    staffRole: StaffRole;
    outlet: OutletName;
    employeeCode?: string;
  }) => {
    if (!user) return;
    const ref = doc(db, 'staff_profiles', user.uid);
    const existingSnap = await getDoc(ref);

    try {
      if (!existingSnap.exists()) {
        const newProfile: StaffProfile = {
          uid: user.uid,
          fullName: data.fullName,
          email: user.email || '',
          staffRole: data.staffRole,
          outlet: data.outlet,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (data.employeeCode) {
          newProfile.employeeCode = data.employeeCode;
        }
        await setDoc(ref, newProfile);
        setProfile(newProfile);
      } else {
        const updatePayload: Record<string, unknown> = {
          uid: user.uid,
          email: existingSnap.data().email || user.email || '',
          fullName: data.fullName,
          staffRole: data.staffRole,
          outlet: data.outlet,
          createdAt: existingSnap.data().createdAt,
          updatedAt: serverTimestamp(),
        };
        if (data.employeeCode) {
          updatePayload.employeeCode = data.employeeCode;
        }
        await setDoc(ref, updatePayload);
        setProfile({
          uid: user.uid,
          fullName: data.fullName,
          email: existingSnap.data().email || user.email || '',
          staffRole: data.staffRole,
          outlet: data.outlet,
          employeeCode: data.employeeCode,
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `staff_profiles/${user.uid}`);
    }
  };

  const navigateWithAuthGuard = (target: ActiveTab) => {
    setActiveTab(target);
  };

  if (!authReady) {
    return (
      <div className="relative z-10 min-h-screen bg-[#0e0d0c] text-stone-100 flex flex-col items-center justify-center gap-3 px-6">
        <p className="font-display text-2xl font-bold tracking-tight text-white">
          Justus Steakhouse
        </p>
        <p className="text-xs text-stone-400">Memverifikasi sesi akun Google...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
        hasSharedExam={Boolean(sharedExamId)}
      />
    );
  }

  return (
    <div className="relative z-10 min-h-screen text-stone-100 flex flex-col">
      {/* 3-Zone Top Bar with Server Hospitality Theme Header */}
      <header className="relative z-40 min-h-[176px] flex flex-col justify-end bg-[linear-gradient(rgba(14,13,12,0.50),rgba(14,13,12,0.88)),url('/src/assets/images/server_wanita_steakhouse_1796827389200.jpg')] bg-cover bg-[center_22%] border-b border-stone-800/90 no-print">
        <div className="max-w-7xl w-full mx-auto px-6 py-4 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('reference')}
            className="font-display text-[22px] font-bold tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Justus Steakhouse
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden md:flex items-center gap-4 text-sm font-medium text-stone-400">
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('reference')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'reference'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Best Employee Outlet
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('sos')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'sos'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Materi
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('soal')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'soal'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Soal Uji Kompetensi
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('exam')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'exam'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Uji Kompetensi
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('history')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'history'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Riwayat Saya
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('calibrasi')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'calibrasi'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Calibrasi SOS
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('visitor')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'visitor'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Monitoring SOS
            </button>
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('manpower')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'manpower'
                  ? 'text-amber-400 border-amber-500'
                  : 'border-transparent hover:text-stone-100'
              }`}
            >
              Man Power
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigateWithAuthGuard('manager')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  activeTab === 'manager'
                    ? 'text-amber-400 border-amber-500'
                    : 'border-transparent hover:text-stone-100'
                }`}
              >
                Regional Manager
              </button>
            )}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            {user ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-stone-200 border border-stone-700 hover:border-amber-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={handleSignIn}
                className="px-4 py-2 text-xs font-semibold text-stone-950 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {authLoading ? 'Memproses...' : 'Masuk Staff'}
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="md:hidden bg-black/50 backdrop-blur-sm border-t border-stone-800/80 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('reference')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'reference' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>Best Employee Outlet</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('sos')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'sos' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>Materi</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('soal')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'soal' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <FileQuestion className="w-3.5 h-3.5" />
            <span>Soal Uji Kompetensi</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('exam')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'exam' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" />
            <span>Ujian</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'history' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('calibrasi')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'calibrasi' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Calibrasi SOS</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('visitor')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'visitor' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Monitoring SOS</span>
          </button>
          <button
            type="button"
            onClick={() => navigateWithAuthGuard('manpower')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
              activeTab === 'manpower' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Man Power</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateWithAuthGuard('manager')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 ${
                activeTab === 'manager' ? 'bg-amber-600 text-stone-950' : 'text-stone-400'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Regional Manager</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-10 space-y-12">
        {/* Editorial Hero on Reference Landing View */}
        {activeTab === 'reference' && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch border-b border-stone-800 pb-12">
            <div className="lg:col-span-6 flex flex-col justify-between gap-6 py-2">
              <div className="space-y-4">
                <p className="text-xs font-medium text-amber-500 tracking-wide">
                  Apresiasi Performa Outlet · Nilai Tertinggi SOS &amp; Kompetensi
                </p>
                <h1 className="font-display text-4xl md:text-5xl font-bold text-stone-100 leading-[1.12]">
                  Best Employee Outlet
                </h1>
                <p className="text-base text-stone-300 leading-relaxed max-w-xl">
                  Peringkat karyawan terbaik dengan nilai akumulasi tertinggi di setiap outlet berdasarkan Calibrasi SOS, Uji Kompetensi 42 langkah General Service Procedure, dan Monitoring SOS.
                </p>
              </div>

              <div className="space-y-4">
                {authError && (
                  <p className="text-xs text-red-400">{authError}</p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveTab('exam')}
                    className="px-6 py-3 bg-amber-600 hover:bg-amber-500 text-stone-950 font-semibold text-sm rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Mulai Uji Kompetensi
                  </button>
                  {!user && (
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={handleSignIn}
                      className="px-5 py-3 border border-stone-700 hover:border-amber-500 text-stone-200 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {authLoading ? 'Menghubungkan...' : 'Masuk Akun Staff Google'}
                    </button>
                  )}
                </div>

                {user && (
                  <p className="text-xs text-stone-400">
                    Masuk sebagai <span className="text-stone-200 font-medium">{profile?.fullName || user.displayName || user.email}</span>
                    {profile && (
                      <>
                        <span className="mx-1.5">·</span>
                        <span>{profile.staffRole}</span>
                        <span className="mx-1.5">·</span>
                        <span>{profile.outlet}</span>
                      </>
                    )}
                    {isAdmin && (
                      <>
                        <span className="mx-1.5">·</span>
                        <span className="text-amber-400 font-medium">Akses Regional Manager Aktif</span>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>

            <div className="lg:col-span-6 relative rounded-xl overflow-hidden border border-stone-800 min-h-[280px] bg-stone-900">
              <img
                src="/src/assets/images/server_wanita_steakhouse_1796827389200.jpg"
                alt="Server Justus Steakhouse yang ramah dan rapi"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top lg:absolute lg:inset-0"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent flex items-end p-6">
                <div className="text-xs text-stone-200">
                  <span className="font-semibold text-amber-400">Bobot Nilai Best Employee</span>
                  <span className="mx-2 text-stone-500">·</span>
                  <span>Calibrasi SOS 30% · Uji Kompetensi 30% · Monitoring SOS 40%</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Route Content */}
        {activeTab === 'reference' && (
          <CalibrationReferenceView
            userUid={user?.uid || null}
            authReady={authReady}
            isAdmin={isAdmin}
            onStartExam={() => setActiveTab('exam')}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'sos' && (
          <SosMaterialsView
            userUid={user?.uid || null}
            isAdmin={isAdmin}
            onStartExam={() => setActiveTab('exam')}
          />
        )}

        {activeTab === 'soal' && (
          <SoalUjiPanel
            userUid={user?.uid || null}
            isAdmin={isAdmin}
            onStartExam={() => setActiveTab('exam')}
          />
        )}

        {activeTab === 'calibrasi' && (
          <VisitorSosMonitorView
            key="calibrasi"
            mode="calibrasi"
            userUid={user?.uid || null}
            userDisplayName={profile?.fullName || user?.displayName || user?.email || 'Auditor'}
            isAdmin={isAdmin}
            defaultOutlet={profile?.outlet}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'visitor' && (
          <VisitorSosMonitorView
            key="visitor"
            mode="visitor"
            userUid={user?.uid || null}
            userDisplayName={profile?.fullName || user?.displayName || user?.email || 'Monitoring SOS'}
            isAdmin={isAdmin}
            defaultOutlet={profile?.outlet}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab === 'manpower' && (
          <ManPowerPanel
            userUid={user?.uid || null}
            isAdmin={isAdmin}
            defaultOutlet={profile?.outlet}
            onSignIn={handleSignIn}
          />
        )}

        {activeTab !== 'reference' && activeTab !== 'sos' && activeTab !== 'soal' && activeTab !== 'calibrasi' && activeTab !== 'visitor' && activeTab !== 'manpower' && !authReady && (
          <div className="py-20 text-center text-sm text-stone-400">
            Memverifikasi sesi autentikasi...
          </div>
        )}

        {activeTab !== 'reference' && activeTab !== 'sos' && activeTab !== 'soal' && activeTab !== 'calibrasi' && activeTab !== 'visitor' && activeTab !== 'manpower' && authReady && !user && (
          <div className="max-w-lg mx-auto bg-[#181614] border border-stone-800 rounded-xl p-8 text-center space-y-5 my-8">
            <ShieldCheck className="w-10 h-10 text-amber-500 mx-auto" />
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-stone-100">
                {sharedExamId && activeTab === 'exam'
                  ? 'Undangan Uji Kompetensi Siap'
                  : 'Masuk untuk Mengakses Ujian & Riwayat'}
              </h2>
              <p className="text-sm text-stone-400 leading-relaxed">
                {sharedExamId && activeTab === 'exam'
                  ? 'Anda membuka link soal uji kompetensi Justus Steakhouse. Masuk dengan akun Google Anda agar soal sesuai nama & outlet langsung terbuka dan hasil ujian tercatat aman.'
                  : 'Autentikasi Google diperlukan agar hasil uji kompetensi Plat Calibrasi dan verifikasi manajer tercatat aman atas nama Anda.'}
              </p>
            </div>
            {authError && <p className="text-xs text-red-400">{authError}</p>}
            <button
              type="button"
              disabled={authLoading}
              onClick={handleSignIn}
              className="w-full py-3 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-stone-950 font-semibold text-sm rounded-lg transition-colors cursor-pointer"
            >
              {authLoading ? 'Menghubungkan ke Google...' : 'Masuk dengan Akun Google'}
            </button>
          </div>
        )}

        {activeTab === 'exam' && authReady && user && (
          <CompetencyExamView
            uid={user.uid}
            userEmail={user.email || ''}
            isAdmin={isAdmin}
            profile={profile}
            sharedExamId={sharedExamId}
            onSharedExamConsumed={() => {
              setSharedExamId(null);
              try {
                if (window.location.search.includes('ujian=')) {
                  window.history.replaceState({}, '', window.location.pathname);
                }
              } catch {
                // Ignore history API restrictions in embedded frames
              }
            }}
            resumeProgressKey={resumeProgressKey}
            onResumeConsumed={() => setResumeProgressKey(null)}
            onSaveProfile={handleSaveProfile}
            onExamCompleted={() => {}}
          />
        )}

        {activeTab === 'history' && authReady && user && (
          <StaffHistoryView
            uid={user.uid}
            onStartNewExam={() => {
              setResumeProgressKey(null);
              setActiveTab('exam');
            }}
            onResumeDraft={(draftKey) => {
              setResumeProgressKey(draftKey);
              setActiveTab('exam');
            }}
          />
        )}

        {activeTab === 'manager' && authReady && user && isAdmin && (
          <ManagerDashboardView
            adminUid={user.uid}
            adminEmail={user.email || ''}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-stone-800/80 py-6 px-6 text-xs text-stone-500 no-print">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>Justus Steakhouse · Portal Uji Kompetensi Staff</span>
          <span>Plat Calibrasi &amp; Productions Knowledge</span>
        </div>
      </footer>
    </div>
  );
}
