import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { SapaBkDatabase, UserAccount, UserRole } from '../types';
import {
  exportRowsToCsv,
  exportSectionsToExcel,
  exportSectionsToPdf,
  exportSectionsToWord,
} from '../utils/exportUtils';
import { applyActiveUserToSettings } from '../utils/signatureUtils';

interface UsersManagementViewProps {
  db: SapaBkDatabase;
  adminUser: UserAccount;
  usingEnvAdmin: boolean;
  hasLegacyDummy: boolean;
  onPurgeLegacyDummy: () => void;
  onChangeAdminCredentials: (opts: {
    currentPassword: string;
    newUsername: string;
    newName: string;
    newEmail: string;
    newPassword?: string;
  }) => Promise<void>;
  onResetPassword: (userId: string, newPassword: string) => void;
  onToggleStatus: (userId: string) => void;
  onToggleSekretarisByUserId: (userId: string) => void;
  onDeleteUser?: (userId: string) => void;
  onSyncCounselorsToUsers?: () => void;
  onActivateStudentAccounts?: () => Promise<{
    activatedCount: number;
    skippedCount: number;
  }>;
  onAddGuruBkAccount?: (opts: {
    nama: string;
    nip: string;
    email: string;
    noHp: string;
    pendidikan: string;
    password: string;
  }) => void;
}

export const UsersManagementView: React.FC<UsersManagementViewProps> = ({
  db,
  adminUser,
  usingEnvAdmin,
  hasLegacyDummy,
  onPurgeLegacyDummy,
  onChangeAdminCredentials,
  onResetPassword,
  onToggleStatus,
  onToggleSekretarisByUserId,
  onDeleteUser,
  onSyncCounselorsToUsers,
  onActivateStudentAccounts,
  onAddGuruBkAccount,
}) => {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | Exclude<UserRole, 'guest'>>('ALL');

  const [resetTarget, setResetTarget] = useState<UserAccount | null>(null);
  const [resetValue, setResetValue] = useState('');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(null);

  // Add Guru BK modal
  const [showAddGuruBkModal, setShowAddGuruBkModal] = useState(false);
  const [newBkNama, setNewBkNama] = useState('');
  const [newBkNip, setNewBkNip] = useState('');
  const [newBkPendidikan, setNewBkPendidikan] = useState('S1 Bimbingan dan Konseling');
  const [newBkEmail, setNewBkEmail] = useState('');
  const [newBkHp, setNewBkHp] = useState('');
  const [newBkPassword, setNewBkPassword] = useState('');
  const [syncSuccessNotice, setSyncSuccessNotice] = useState<string | null>(null);

  // Dedicated Admin credential modal
  const [showAdminCredModal, setShowAdminCredModal] = useState(false);
  const [adminCurrentPass, setAdminCurrentPass] = useState('');
  const [adminNewUsername, setAdminNewUsername] = useState(adminUser.username);
  const [adminNewName, setAdminNewName] = useState(adminUser.name);
  const [adminNewEmail, setAdminNewEmail] = useState(adminUser.email);
  const [adminNewPass, setAdminNewPass] = useState('');
  const [adminCredLoading, setAdminCredLoading] = useState(false);
  const [adminCredError, setAdminCredError] = useState<string | null>(null);
  const [adminCredSuccess, setAdminCredSuccess] = useState<string | null>(null);

  const [activatingStudents, setActivatingStudents] = useState(false);

  const unsyncedCounselorsCount = useMemo(() => {
    const userNips = new Set(db.users.map((u) => u.nipOrNis).filter(Boolean));
    const userUsernames = new Set(db.users.map((u) => u.username.toLowerCase()));
    const userLinks = new Set(db.users.map((u) => u.linkedId).filter(Boolean));
    return db.counselors.filter(
      (c) =>
        !userLinks.has(c.id) &&
        !userNips.has(c.nip) &&
        !userUsernames.has(c.nip.toLowerCase())
    ).length;
  }, [db.counselors, db.users]);

  const inactiveOrMissingStudentsCount = useMemo(() => {
    return db.students.filter((s) => {
      const nis = s.nis.trim();
      const nisn = s.nisn.trim();
      if (s.status !== 'Aktif' || !nis || !nisn) return false;
      const matched = db.users.find(
        (u) =>
          u.linkedId === s.id ||
          (u.nipOrNis && u.nipOrNis.toLowerCase() === nis.toLowerCase()) ||
          u.username.toLowerCase() === nis.toLowerCase()
      );
      if (!matched) return true;
      return (
        matched.status !== 'Aktif' ||
        matched.username !== nis ||
        matched.nipOrNis !== nis
      );
    }).length;
  }, [db.students, db.users]);

  const eligibleActiveStudentsCount = useMemo(
    () =>
      db.students.filter(
        (s) => s.status === 'Aktif' && s.nis.trim() !== '' && s.nisn.trim() !== ''
      ).length,
    [db.students]
  );

  const handleActivateStudentsClick = async () => {
    if (!onActivateStudentAccounts || activatingStudents) return;
    setActivatingStudents(true);
    try {
      const res = await onActivateStudentAccounts();
      setSyncSuccessNotice(
        `${res.activatedCount} akun siswa aktif dengan ID Login = NIS dan Kata Sandi = NISN.${
          res.skippedCount > 0
            ? ` (${res.skippedCount} siswa nonaktif atau belum memiliki NIS/NISN dilewati.)`
            : ''
        }`
      );
      setTimeout(() => setSyncSuccessNotice(null), 5000);
    } finally {
      setActivatingStudents(false);
    }
  };

  const visibleUsers = useMemo(() => {
    return db.users
      .filter((u) => u.role !== 'admin')
      .filter((u) => {
        if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            u.name.toLowerCase().includes(q) ||
            u.username.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q) ||
            u.nipOrNis.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [db.users, roleFilter, search]);

  const handleConfirmReset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || !resetValue.trim()) return;
    onResetPassword(resetTarget.id, resetValue.trim());
    setResetTarget(null);
    setResetValue('');
  };

  const openAdminCredModal = () => {
    setAdminCurrentPass('');
    setAdminNewUsername(adminUser.username);
    setAdminNewName(adminUser.name);
    setAdminNewEmail(adminUser.email);
    setAdminNewPass('');
    setAdminCredError(null);
    setShowAdminCredModal(true);
  };

  const handleSaveAdminCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminCredError(null);
    setAdminCredSuccess(null);
    if (!adminCurrentPass) {
      setAdminCredError('Masukkan kata sandi Admin saat ini.');
      return;
    }
    if (adminNewPass && adminNewPass.length < 8) {
      setAdminCredError('Kata sandi Admin baru minimal 8 karakter.');
      return;
    }
    setAdminCredLoading(true);
    try {
      await onChangeAdminCredentials({
        currentPassword: adminCurrentPass,
        newUsername: adminNewUsername.trim(),
        newName: adminNewName.trim(),
        newEmail: adminNewEmail.trim(),
        newPassword: adminNewPass || undefined,
      });
      setShowAdminCredModal(false);
      setAdminCredSuccess('Username & kata sandi khusus Administrator berhasil diperbarui.');
    } catch (err) {
      setAdminCredError(
        err instanceof Error ? err.message : 'Gagal memperbarui kredensial Admin.'
      );
    } finally {
      setAdminCredLoading(false);
    }
  };

  const exportHeaders = ['ID Login', 'Nama', 'Peran', 'Email', 'NIP/NIS', 'Kelas', 'Status'];
  const exportRows = visibleUsers.map((u) => [
    u.username,
    u.name,
    u.role,
    u.email,
    u.nipOrNis,
    u.kelas || (u.assignedClasses?.join(', ') || '-'),
    u.status,
  ]);

  return (
    <div className="space-y-4">
      {/* Legacy Dummy Purge Banner */}
      {hasLegacyDummy && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">Terdeteksi Akun & Data Dummy Bawaan Lama</p>
              <p className="mt-0.5 text-amber-800">
                Bersihkan seluruh akun dan data dummy bawaan sebelumnya dari database agar sistem hanya menggunakan akun resmi sekolah.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onPurgeLegacyDummy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus Semua Akun & Data Dummy
          </button>
        </div>
      )}

      {/* Unsynced Counselors -> User Management Banner */}
      {unsyncedCounselorsCount > 0 && onSyncCounselorsToUsers && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-xs text-teal-950">
          <div className="flex items-start gap-2.5">
            <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
            <div>
              <p className="font-bold">
                {unsyncedCounselorsCount} Data Guru BK Belum Terdaftar di Manajemen User
              </p>
              <p className="mt-0.5 text-teal-800">
                Klik tombol di samping untuk memasukkan seluruh Guru BK ke Manajemen User sebagai peran Guru BK dan mengaktifkan login NIP mereka.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onSyncCounselorsToUsers();
              setSyncSuccessNotice('Seluruh Guru BK berhasil dimasukkan ke Manajemen User.');
              setTimeout(() => setSyncSuccessNotice(null), 4000);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Masukkan Guru BK ke Manajemen User
          </button>
        </div>
      )}

      {/* Unsynced / Inactive Students -> NIS/NISN Activation Banner */}
      {inactiveOrMissingStudentsCount > 0 && onActivateStudentAccounts && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-xs text-blue-950">
          <div className="flex items-start gap-2.5">
            <GraduationCap className="mt-0.5 h-4 w-4 shrink-0 text-[#0f52ba]" />
            <div>
              <p className="font-bold">
                {inactiveOrMissingStudentsCount} Akun Siswa Belum Diaktifkan / Belum Tersinkron
              </p>
              <p className="mt-0.5 text-blue-800">
                Aktifkan akun seluruh siswa secara otomatis menggunakan{' '}
                <strong className="font-mono">Username = NIS</strong> dan{' '}
                <strong className="font-mono">Kata Sandi = NISN</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={activatingStudents}
            onClick={() => void handleActivateStudentsClick()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f52ba] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0a3d91] disabled:opacity-60"
          >
            <GraduationCap className="h-3.5 w-3.5" />
            {activatingStudents
              ? 'Mengaktifkan...'
              : 'Aktifkan Akun Siswa (NIS / NISN)'}
          </button>
        </div>
      )}

      {syncSuccessNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          <span>{syncSuccessNotice}</span>
        </div>
      )}

      {/* Dedicated Administrator Credentials Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-blue-200 bg-gradient-to-r from-[#eef4ff] to-white p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0f52ba] text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Akun Khusus Administrator
              </h3>
              <span className="rounded bg-blue-100 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0a369d]">
                {usingEnvAdmin ? 'ENV SECRETS' : 'SERVER AUTH'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600">
              Nama: <strong className="text-slate-900">{adminUser.name}</strong> · Username:{' '}
              <strong className="font-mono text-[#0a369d]">{adminUser.username}</strong> · Email:{' '}
              <span>{adminUser.email}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {usingEnvAdmin
                ? 'Username & kata sandi Admin sedang dikelola melalui Environment Secrets (ADMIN_USERNAME / ADMIN_PASSWORD).'
                : 'Kata sandi Admin disimpan terenkripsi (scrypt hash) di server dan terpisah dari daftar akun siswa/guru.'}
            </p>
            {adminCredSuccess && (
              <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {adminCredSuccess}
              </p>
            )}
          </div>
        </div>

        {!usingEnvAdmin && (
          <button
            type="button"
            onClick={openAdminCredModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f52ba] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0a3d91]"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Ubah Username & Sandi Admin
          </button>
        )}
      </div>

      {/* Main Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Manajemen Akun Guru BK & Siswa ({visibleUsers.length} Akun)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Guru BK masuk dengan <strong className="font-mono text-slate-700">NIP</strong>, sedangkan Siswa/Sekretaris masuk dengan{' '}
            <strong className="font-mono text-[#0a369d]">User = NIS</strong> &amp;{' '}
            <strong className="font-mono text-[#0a369d]">Password = NISN</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRowsToCsv('daftar-user-sapa-bk', exportHeaders, exportRows)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportSectionsToExcel('daftar-user-sapa-bk', [
                { title: 'Daftar User', headers: exportHeaders, rows: exportRows },
              ])
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" /> XLS
          </button>
          <button
            type="button"
            onClick={() =>
              void exportSectionsToPdf(
                'daftar-user-sapa-bk',
                'Daftar Akun Pengguna Sapa BK',
                `Total ${visibleUsers.length} Akun`,
                applyActiveUserToSettings(db.settings, adminUser, db.counselors),
                [{ title: 'Daftar User', headers: exportHeaders, rows: exportRows }]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-rose-700" /> PDF
          </button>
          <button
            type="button"
            onClick={() =>
              void exportSectionsToWord(
                'daftar-user-sapa-bk',
                'Daftar Akun Pengguna Sapa BK',
                `Total ${visibleUsers.length} Akun`,
                applyActiveUserToSettings(db.settings, adminUser, db.counselors),
                [{ title: 'Daftar User', headers: exportHeaders, rows: exportRows }]
              )
            }
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5 text-blue-700" /> Word
          </button>
          {onSyncCounselorsToUsers && (
            <button
              type="button"
              onClick={() => {
                onSyncCounselorsToUsers();
                setSyncSuccessNotice('Data Guru BK tersinkron ke daftar Manajemen User.');
                setTimeout(() => setSyncSuccessNotice(null), 4000);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Sinkron Guru BK
            </button>
          )}
          {onActivateStudentAccounts && eligibleActiveStudentsCount > 0 && (
            <button
              type="button"
              disabled={activatingStudents}
              onClick={() => void handleActivateStudentsClick()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0a369d] hover:bg-blue-100 disabled:opacity-60"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              {activatingStudents ? 'Mengaktifkan...' : 'Aktifkan Akun Siswa (NIS/NISN)'}
            </button>
          )}
          {onAddGuruBkAccount && (
            <button
              type="button"
              onClick={() => {
                setNewBkNama('');
                setNewBkNip('');
                setNewBkPendidikan('S1 Bimbingan dan Konseling');
                setNewBkEmail('');
                setNewBkHp('');
                setNewBkPassword('');
                setShowAddGuruBkModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <UserPlus className="h-3.5 w-3.5" /> Tambah Guru BK
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, username, NIS/NIP..."
            className="w-64 rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              { id: 'ALL', label: 'Semua' },
              { id: 'guru_bk', label: 'Guru BK' },
              { id: 'sekretaris', label: 'Sekretaris' },
              { id: 'siswa', label: 'Siswa' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                roleFilter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 font-semibold">Nama Pengguna</th>
                <th className="px-4 py-3 font-semibold">ID Login</th>
                <th className="px-4 py-3 font-semibold">Peran</th>
                <th className="px-4 py-3 font-semibold">Kelas / Ampuan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Kontrol Akses</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">
                    Belum ada akun Guru BK atau Siswa terdaftar. Tambahkan data Guru BK pada menu Guru BK &amp; Ampuan atau siswa pada menu Data Siswa.
                  </td>
                </tr>
              ) : (
                visibleUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{u.name}</div>
                      <div className="text-[11px] text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">
                      <div>{u.username}</div>
                      {(u.role === 'siswa' || u.role === 'sekretaris') && (
                        <div className="font-sans text-[10px] text-slate-400">
                          Sandi: NISN
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">
                      {u.role === 'guru_bk'
                        ? 'Guru BK'
                        : u.role === 'sekretaris'
                        ? 'Sekretaris Kelas'
                        : 'Siswa'}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {u.kelas || (u.assignedClasses?.join(', ') || '-')}
                    </td>
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => onToggleStatus(u.id)}
                        className={`font-semibold ${
                          u.status === 'Aktif'
                            ? 'text-emerald-700 hover:underline'
                            : 'text-rose-600 hover:underline'
                        }`}
                      >
                        {u.status}
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-3">
                      {(u.role === 'siswa' || u.role === 'sekretaris') && (
                        <button
                          type="button"
                          onClick={() => onToggleSekretarisByUserId(u.id)}
                          className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                          {u.role === 'sekretaris'
                            ? 'Cabut Sekretaris'
                            : 'Jadikan Sekretaris'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setResetValue('');
                        }}
                        className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-teal-700 hover:underline"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        Reset Sandi / NISN
                      </button>
                      {onDeleteUser && (
                        confirmDeleteUserId === u.id ? (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteUser(u.id);
                                setConfirmDeleteUserId(null);
                              }}
                              className="font-bold text-rose-700 hover:underline"
                            >
                              Hapus
                            </button>
                            <span className="text-slate-400">·</span>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="text-slate-600 hover:underline"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteUserId(u.id)}
                            className="inline-flex items-center gap-1 font-medium text-rose-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Hapus
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal: Ubah Kredensial Khusus Admin */}
      {showAdminCredModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Ubah Kredensial Khusus Administrator
              </h3>
              <button
                type="button"
                onClick={() => setShowAdminCredModal(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={(e) => void handleSaveAdminCreds(e)} className="space-y-3 p-6">
              {adminCredError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {adminCredError}
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Admin *
                </label>
                <input
                  required
                  value={adminNewName}
                  onChange={(e) => setAdminNewName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Username Khusus Admin *
                </label>
                <input
                  required
                  value={adminNewUsername}
                  onChange={(e) => setAdminNewUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Admin
                </label>
                <input
                  type="email"
                  value={adminNewEmail}
                  onChange={(e) => setAdminNewEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kata Sandi Admin Saat Ini *
                </label>
                <input
                  required
                  type="password"
                  value={adminCurrentPass}
                  onChange={(e) => setAdminCurrentPass(e.target.value)}
                  placeholder="Verifikasi kata sandi saat ini"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kata Sandi Admin Baru (opsional, min. 8 karakter)
                </label>
                <input
                  type="password"
                  value={adminNewPass}
                  onChange={(e) => setAdminNewPass(e.target.value)}
                  placeholder="Kosongkan jika hanya mengubah username"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdminCredModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={adminCredLoading}
                  className="rounded-lg bg-[#0f52ba] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0a3d91] disabled:opacity-60"
                >
                  {adminCredLoading ? 'Menyimpan...' : 'Simpan Kredensial'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset User Password */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Reset Sandi / NISN: {resetTarget.name}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReset} className="space-y-3 p-5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {resetTarget.role === 'siswa' || resetTarget.role === 'sekretaris'
                    ? 'NISN / Kata Sandi Baru'
                    : 'Kata Sandi Baru'}
                </label>
                <input
                  required
                  type="text"
                  value={resetValue}
                  onChange={(e) => setResetValue(e.target.value)}
                  placeholder="Masukkan kata sandi baru..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Tambah Akun Guru BK */}
      {showAddGuruBkModal && onAddGuruBkAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-semibold text-slate-900">
                Tambah Akun Guru BK Baru
              </h3>
              <button
                type="button"
                onClick={() => setShowAddGuruBkModal(false)}
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleanNip = newBkNip.trim();
                const cleanNama = newBkNama.trim();
                if (!cleanNip || !cleanNama) return;
                onAddGuruBkAccount({
                  nama: cleanNama,
                  nip: cleanNip,
                  email: newBkEmail.trim(),
                  noHp: newBkHp.trim(),
                  pendidikan: newBkPendidikan.trim() || 'S1 Bimbingan dan Konseling',
                  password:
                    newBkPassword.trim() || `bk${cleanNip.slice(-4) || '1234'}`,
                });
                setShowAddGuruBkModal(false);
                setSyncSuccessNotice(
                  `Akun Guru BK ${cleanNama} (${cleanNip}) berhasil ditambahkan.`
                );
                setTimeout(() => setSyncSuccessNotice(null), 4000);
              }}
              className="space-y-3 p-6"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Guru BK *
                </label>
                <input
                  required
                  value={newBkNama}
                  onChange={(e) => setNewBkNama(e.target.value)}
                  placeholder="cth. Budi Santoso, S.Pd."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  NIP (ID Login) *
                </label>
                <input
                  required
                  value={newBkNip}
                  onChange={(e) => setNewBkNip(e.target.value)}
                  placeholder="18 digit NIP"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pendidikan
                  </label>
                  <input
                    value={newBkPendidikan}
                    onChange={(e) => setNewBkPendidikan(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    No. HP / WhatsApp
                  </label>
                  <input
                    value={newBkHp}
                    onChange={(e) => setNewBkHp(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email (Opsional)
                </label>
                <input
                  type="email"
                  value={newBkEmail}
                  onChange={(e) => setNewBkEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Kata Sandi Awal (kosongkan untuk default bk+4 digit akhir NIP)
                </label>
                <input
                  type="text"
                  value={newBkPassword}
                  onChange={(e) => setNewBkPassword(e.target.value)}
                  placeholder="cth. bk2026"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddGuruBkModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  Simpan Akun Guru BK
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
