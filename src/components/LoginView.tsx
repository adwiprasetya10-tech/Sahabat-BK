import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  ClipboardCheck,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  AuthStatusResponse,
  fetchAuthStatus,
  loginWithServer,
  setupAdminAccount,
} from '../services/apiClient';
import { AppSettings, CloudConfig, UserAccount } from '../types';
import { ResilientImage } from './ResilientImage';

interface LoginViewProps {
  settings: AppSettings;
  cloudConfig: CloudConfig;
  onAuthenticated: (user: UserAccount, token: string) => void;
  onOpenGuestbook: () => void;
  onOpenPublicDisplay: () => void;
  onOpenCloudConfig: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  settings,
  cloudConfig,
  onAuthenticated,
  onOpenGuestbook,
  onOpenPublicDisplay,
  onOpenCloudConfig,
}) => {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [tahunAjaran, setTahunAjaran] = useState('2026/2027');
  const [semester, setSemester] = useState('Ganjil');
  const [showPassword, setShowPassword] = useState(false);

  // First-run dedicated Admin claim state
  const [setupName, setSetupName] = useState('Administrator Utama');
  const [setupUsername, setSetupUsername] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [showSetupPassword, setShowSetupPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    void fetchAuthStatus()
      .then((res) => {
        if (!active) return;
        setAuthStatus(res);
      })
      .catch(() => {
        if (!active) return;
        setAuthStatus({
          adminConfigured: true,
          usingEnvAdmin: false,
          adminUsername: null,
          dummyPurged: false,
          userCount: 0,
          sessionUser: null,
        });
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Masukkan ID Login (Username Admin / NIS / NIP / Email) dan Kata Sandi.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await loginWithServer(identifier.trim(), password);
      onAuthenticated(result.user, result.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal masuk ke sistem server Sapa BK.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetupAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!setupUsername.trim() || setupUsername.trim().length < 3) {
      setError('Username Admin minimal 3 karakter (huruf, angka, titik, _ atau -).');
      return;
    }
    if (setupPassword.length < 8) {
      setError('Kata sandi khusus Admin minimal 8 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi kata sandi Admin tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const result = await setupAdminAccount({
        username: setupUsername.trim(),
        name: setupName.trim() || 'Administrator Sapa BK',
        email: setupEmail.trim() || `${setupUsername.trim()}@sekolah.id`,
        password: setupPassword,
      });
      onAuthenticated(result.user, result.token);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal membuat akun Administrator khusus.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const syncLabel =
    cloudConfig.provider === 'supabase'
      ? 'Supabase Cloud'
      : cloudConfig.provider === 'firebase'
      ? 'Firebase Cloud'
      : 'Server + Lokal';

  const needsAdminClaim =
    !statusLoading &&
    authStatus !== null &&
    !authStatus.adminConfigured &&
    !authStatus.usingEnvAdmin;

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-[#062463] via-[#0a369d] to-[#0f52ba] px-4 py-14 sm:py-8">
      {/* Top-Right Public Display Corner Action */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenPublicDisplay}
          className="inline-flex items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-3.5 py-2 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/25 whitespace-nowrap shrink-0"
        >
          <BarChart3 className="h-4 w-4" />
          <span>Display Publik</span>
        </button>
      </div>

      <div className="w-full max-w-[450px] overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="relative bg-gradient-to-br from-[#073795] via-[#0f52ba] to-[#1761dd] px-6 pt-9 pb-7 text-center text-white">
          <button
            type="button"
            onClick={onOpenCloudConfig}
            className="absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/25 whitespace-nowrap"
          >
            <Database className="h-3 w-3" />
            {syncLabel}
          </button>

          <div className="mx-auto mb-3.5 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/18 p-2 backdrop-blur-xs">
            <ResilientImage
              src={settings.appLogoUrl}
              alt={settings.appName}
              fallbackName={settings.appName}
              className="h-full w-full rounded-xl bg-white object-contain p-0.5"
            />
          </div>

          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            {settings.appName}
          </h1>
          <p className="mt-1 text-xs text-blue-100">{settings.appSubtitle}</p>
        </div>

        {/* Form Body */}
        <div className="p-6 sm:p-7">
          {statusLoading ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-xs text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-[#0f52ba]" />
              <span>Memeriksa status autentikasi server...</span>
            </div>
          ) : needsAdminClaim ? (
            <form onSubmit={handleSetupAdminSubmit} className="space-y-3.5">
              <div className="rounded-xl border border-blue-200 bg-[#eef4ff] p-3.5 text-xs text-[#0a369d]">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>Aktivasi Akun Khusus Administrator (Pertama Kali)</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                  Semua akun dummy telah dihapus. Buat username dan kata sandi khusus Administrator untuk mengelola database, akun Guru BK, dan data siswa.
                </p>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-600">
                  NAMA LENGKAP ADMIN
                </label>
                <input
                  type="text"
                  required
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="Nama Lengkap Administrator"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 focus:border-[#0f52ba] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-600">
                    USERNAME ADMIN KHUSUS *
                  </label>
                  <input
                    type="text"
                    required
                    value={setupUsername}
                    onChange={(e) => setSetupUsername(e.target.value)}
                    placeholder="misal: admin.sman1"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0f52ba] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-600">
                    EMAIL ADMIN
                  </label>
                  <input
                    type="email"
                    value={setupEmail}
                    onChange={(e) => setSetupEmail(e.target.value)}
                    placeholder="admin@sekolah.sch.id"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-[#0f52ba] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-600">
                  KATA SANDI KHUSUS ADMIN (MIN. 8 KARAKTER) *
                </label>
                <div className="relative">
                  <input
                    type={showSetupPassword ? 'text' : 'password'}
                    required
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Buat kata sandi kuat"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-4 text-sm text-slate-900 focus:border-[#0f52ba] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSetupPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                    aria-label="Toggle lihat kata sandi"
                  >
                    {showSetupPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold tracking-wide text-slate-600">
                  KONFIRMASI KATA SANDI *
                </label>
                <input
                  type={showSetupPassword ? 'text' : 'password'}
                  required
                  value={setupConfirm}
                  onChange={(e) => setSetupConfirm(e.target.value)}
                  placeholder="Ulangi kata sandi Admin"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 focus:border-[#0f52ba] focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f52ba] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition-colors hover:bg-[#0a3d91] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                <span>
                  {submitting
                    ? 'Menyimpan Akun Admin...'
                    : 'Aktifkan Akun Khusus Admin & Masuk'}
                </span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-[#f8faff] px-3.5 py-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#0a369d]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Login Terverifikasi Server Fullstack
                </span>
                {authStatus?.adminUsername && (
                  <span className="font-mono text-[10px] text-slate-500">
                    Admin: {authStatus.adminUsername}
                  </span>
                )}
              </div>

              <div>
                <label
                  htmlFor="login-identifier"
                  className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-600"
                >
                  ID LOGIN (USERNAME ADMIN / NIS / NIP / EMAIL)
                </label>
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Username Admin, NIP, NIS, atau Email"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 transition-colors focus:border-[#0f52ba] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-600"
                >
                  KATA SANDI / NISN
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-10 pl-4 text-sm text-slate-900 transition-colors focus:border-[#0f52ba] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Siswa masuk dengan <span className="font-mono font-semibold text-slate-700">ID Login = NIS</span> dan <span className="font-mono font-semibold text-slate-700">Kata Sandi = NISN</span>.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="login-tahun"
                    className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-600"
                  >
                    TAHUN AJARAN
                  </label>
                  <select
                    id="login-tahun"
                    value={tahunAjaran}
                    onChange={(e) => setTahunAjaran(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0f52ba] focus:outline-none"
                  >
                    <option value="2026/2027">2026/2027</option>
                    <option value="2025/2026">2025/2026</option>
                    <option value="2027/2028">2027/2028</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="login-semester"
                    className="mb-1.5 block text-[11px] font-semibold tracking-wide text-slate-600"
                  >
                    SEMESTER
                  </label>
                  <select
                    id="login-semester"
                    value={semester}
                    onChange={(e) => setSemester(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-[#0f52ba] focus:outline-none"
                  >
                    <option value="Ganjil">Ganjil</option>
                    <option value="Genap">Genap</option>
                  </select>
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f52ba] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-blue-600/25 transition-colors hover:bg-[#0a3d91] disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                <span>
                  {submitting ? 'Memverifikasi...' : 'Masuk & Sinkronkan Data'}
                </span>
              </button>
            </form>
          )}

          <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onOpenGuestbook}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              <ClipboardCheck className="h-4 w-4 text-[#0f52ba]" />
              Buku Tamu Digital & Scan QR Check-In
            </button>

            <button
              type="button"
              onClick={onOpenPublicDisplay}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-[#f4f7fe] px-4 py-2.5 text-xs font-semibold text-[#0a369d] transition-colors hover:bg-blue-50"
            >
              <BarChart3 className="h-4 w-4 text-[#0f52ba]" />
              Display Publik & Statistik Kondisi Anak
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
