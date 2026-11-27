import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  Globe,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  MessageSquare,
  NotebookPen,
  Phone,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Shield,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import sidebarBadgeImg from './assets/images/sidebar_education_badge_1795436702090.jpg';
import { ResilientImage } from './components/ResilientImage';
import { AttendanceView } from './components/AttendanceView';
import { BioPopupModal } from './components/BioPopupModal';
import { BkServicesView } from './components/BkServicesView';
import { CounselingChatView } from './components/CounselingChatView';
import { CounselorsManagementView } from './components/CounselorsManagementView';
import { DashboardView } from './components/DashboardView';
import { DatabaseConfigModal } from './components/DatabaseConfigModal';
import { GuestbookActivityView } from './components/GuestbookActivityView';
import { GuestbookModal } from './components/GuestbookModal';
import { GuidanceSessionsView } from './components/GuidanceSessionsView';
import { LoginView } from './components/LoginView';
import { PrintReportsView, ReportType } from './components/PrintReportsView';
import { ProfileView } from './components/ProfileView';
import { PublicDisplayView } from './components/PublicDisplayView';
import { SettingsView } from './components/SettingsView';
import { StudentsManagementView } from './components/StudentsManagementView';
import { TeacherJournalView } from './components/TeacherJournalView';
import { UsersManagementView } from './components/UsersManagementView';
import {
  activateStudentAccountsOnServer,
  changeAdminCredentials,
  clearChatMessagesOnServer,
  deleteChatMessageOnServer,
  deleteChatThreadOnServer,
  fetchAuthStatus,
  fetchServerDatabaseState,
  getAuthToken,
  logoutFromServer,
  pushServerDatabaseState,
  setAuthToken,
  submitGuestbookToServer,
  syncUsersToServer,
} from './services/apiClient';
import {
  hasLegacyDummyRecords,
  loadCloudConfig,
  loadLocalDatabase,
  markOfficialCounselorsCloudSynced,
  mergeOfficialCounselorsIfNeeded,
  pullDatabaseFromCloud,
  purgeLegacyDummyRecords,
  pushDatabaseToCloud,
  sanitizeDocId,
  saveCloudConfig,
  subscribeRealtimeSync,
} from './services/cloudSync';
import {
  makeInitialsAvatarDataUri,
  pickAvatarColor,
} from './utils/imageUrlUtils';
import {
  parseAnyDateToIso,
  splitTempatTanggalLahir,
} from './utils/birthDateUtils';
import {
  ActivityLog,
  AppSettings,
  AttendanceCode,
  BioTarget,
  BkJournalEntry,
  BkServiceRecord,
  CloudConfig,
  CounselingCategory,
  Counselor,
  GuestbookEntry,
  GuidanceSession,
  SapaBkDatabase,
  Student,
  UserAccount,
  UserRole,
} from './types';

interface NavItem {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  roles: Array<Exclude<UserRole, 'guest'>>;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: ['admin', 'guru_bk', 'sekretaris', 'siswa'],
  },
  {
    id: 'counseling',
    label: 'Konseling Privat',
    icon: MessageSquare,
    roles: ['admin', 'guru_bk', 'sekretaris', 'siswa'],
  },
  {
    id: 'bk_services',
    label: 'Layanan-Layanan BK',
    icon: Layers,
    roles: ['admin', 'guru_bk', 'sekretaris', 'siswa'],
  },
  {
    id: 'bk_journal',
    label: 'Jurnal Guru BK',
    icon: NotebookPen,
    roles: ['admin', 'guru_bk'],
  },
  {
    id: 'attendance',
    label: 'Kehadiran Siswa',
    icon: CalendarCheck,
    roles: ['admin', 'guru_bk', 'sekretaris'],
  },
  {
    id: 'guidance',
    label: 'Bimbingan Klasikal',
    icon: BookOpen,
    roles: ['admin', 'guru_bk', 'sekretaris', 'siswa'],
  },
  {
    id: 'students',
    label: 'Data Siswa',
    icon: GraduationCap,
    roles: ['admin', 'guru_bk'],
  },
  {
    id: 'counselors',
    label: 'Guru BK & Ampuan',
    icon: Users,
    roles: ['admin'],
  },
  {
    id: 'users',
    label: 'Manajemen User',
    icon: Shield,
    roles: ['admin'],
  },
  {
    id: 'guestbook_activity',
    label: 'Buku Tamu & Aktivitas',
    icon: ClipboardList,
    roles: ['admin', 'guru_bk'],
  },
  {
    id: 'reports',
    label: 'Cetak Laporan',
    icon: Printer,
    roles: ['admin', 'guru_bk'],
  },
  {
    id: 'profile',
    label: 'Profil Saya',
    icon: UserCircle,
    roles: ['sekretaris', 'siswa', 'guru_bk', 'admin'],
  },
  {
    id: 'settings',
    label: 'Pengaturan',
    icon: Settings,
    roles: ['admin'],
  },
];

export default function App() {
  const [cloudConfig, setCloudConfig] = useState<CloudConfig>(() => loadCloudConfig());
  const [db, setDb] = useState<SapaBkDatabase>(() => loadLocalDatabase());
  const dbRef = useRef<SapaBkDatabase>(db);
  const [syncBadge, setSyncBadge] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [usingEnvAdmin, setUsingEnvAdmin] = useState(false);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [reportStudentId, setReportStudentId] = useState<string | null>(null);
  const [initialReportType, setInitialReportType] = useState<ReportType>('ALL');
  const [initialChatThreadId, setInitialChatThreadId] = useState<string | null>(null);
  const [bioTarget, setBioTarget] = useState<BioTarget | null>(null);
  const [showGuestbookModal, setShowGuestbookModal] = useState(false);
  const [showPublicDisplay, setShowPublicDisplay] = useState(false);
  const [showCloudModal, setShowCloudModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => {
      window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
    };
  }, []);

  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  useEffect(() => {
    void fetchAuthStatus()
      .then((status) => {
        setUsingEnvAdmin(status.usingEnvAdmin);
      })
      .catch(() => undefined);
  }, []);

  // Pull from cloud on config change + subscribe realtime across all accounts
  useEffect(() => {
    let active = true;
    if (cloudConfig.provider !== 'local') {
      setSyncBadge('syncing');
      setSyncError(null);
      void pullDatabaseFromCloud(cloudConfig)
        .then((remote) => {
          if (active && remote) {
            dbRef.current = remote;
            setDb(remote);
            setSyncBadge('synced');
            setSyncError(null);
            if (getAuthToken()) {
              void pushServerDatabaseState(remote).catch(() => undefined);
            }
          }
        })
        .catch((err) => {
          if (active) {
            setSyncBadge('error');
            setSyncError(
              err instanceof Error ? err.message : 'Gagal memuat data dari cloud.'
            );
          }
        });
    } else {
      setSyncBadge('synced');
      setSyncError(null);
    }

    const unsubscribe = subscribeRealtimeSync(cloudConfig, (remoteDb) => {
      if (active) {
        dbRef.current = remoteDb;
        setDb(remoteDb);
        setSyncBadge('synced');
        setSyncError(null);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [cloudConfig]);

  // Keep non-admin currentUser synced if their account role, assignedClasses, or status changes remotely
  useEffect(() => {
    if (!currentUser || currentUser.role === 'admin') return;
    const latest = db.users.find((u) => u.id === currentUser.id);
    if (!latest) return;
    if (latest.status !== 'Aktif') {
      void logoutFromServer();
      setAuthToken(null);
      setCurrentUser(null);
      return;
    }
    if (
      latest.name !== currentUser.name ||
      latest.role !== currentUser.role ||
      latest.email !== currentUser.email ||
      latest.kelas !== currentUser.kelas ||
      JSON.stringify(latest.assignedClasses || []) !==
        JSON.stringify(currentUser.assignedClasses || [])
    ) {
      setCurrentUser({ ...latest, password: '[PROTECTED]' });
    }
  }, [db.users, currentUser]);

  const sanitizeDbUsers = (inputDb: SapaBkDatabase): SapaBkDatabase => ({
    ...inputDb,
    users: inputDb.users
      .filter((u) => u.role !== 'admin')
      .map((u) => ({ ...u, password: '[PROTECTED]' })),
  });

  const ensureStudentUsersInDb = (
    inputDb: SapaBkDatabase,
    opts?: { forceActivate?: boolean }
  ): { db: SapaBkDatabase; changed: boolean } => {
    let changed = false;
    const nextUsers = [...inputDb.users];

    for (const stu of inputDb.students) {
      const nis = stu.nis.trim();
      const nisn = stu.nisn.trim();
      if (!nis || !nisn) continue;
      if (stu.status !== 'Aktif') continue;

      const expectedId = sanitizeDocId(`usr-${stu.id}`);
      const expectedRole: UserAccount['role'] = stu.isSekretaris ? 'sekretaris' : 'siswa';
      const idx = nextUsers.findIndex(
        (u) =>
          u.linkedId === stu.id ||
          u.id === expectedId ||
          (u.nipOrNis && u.nipOrNis.toLowerCase() === nis.toLowerCase()) ||
          u.username.toLowerCase() === nis.toLowerCase()
      );

      if (idx < 0) {
        nextUsers.push({
          id: expectedId,
          username: nis,
          password: '[PROTECTED]',
          name: stu.nama,
          role: expectedRole,
          email: stu.email || '',
          nipOrNis: nis,
          status: 'Aktif',
          linkedId: stu.id,
          kelas: stu.kelas,
        });
        changed = true;
      } else {
        const cur = nextUsers[idx];
        const nextStatus = opts?.forceActivate ? 'Aktif' : cur.status;
        if (
          cur.username !== nis ||
          cur.name !== stu.nama ||
          cur.role !== expectedRole ||
          cur.nipOrNis !== nis ||
          cur.kelas !== stu.kelas ||
          cur.linkedId !== stu.id ||
          (opts?.forceActivate && cur.status !== 'Aktif')
        ) {
          nextUsers[idx] = {
            ...cur,
            username: nis,
            name: stu.nama,
            role: expectedRole,
            email: stu.email || cur.email,
            nipOrNis: nis,
            status: nextStatus,
            linkedId: stu.id,
            kelas: stu.kelas,
          };
          changed = true;
        }
      }
    }

    if (!changed) return { db: inputDb, changed: false };
    return {
      changed: true,
      db: {
        ...inputDb,
        users: nextUsers,
        lastUpdatedAt: new Date().toISOString(),
      },
    };
  };

  const mutateDb = useCallback(
    (updater: (prev: SapaBkDatabase) => SapaBkDatabase) => {
      const prevSnapshot = dbRef.current;
      const updatedRaw = updater(prevSnapshot);
      const next: SapaBkDatabase = sanitizeDbUsers({
        ...updatedRaw,
        lastUpdatedAt: new Date().toISOString(),
      });
      dbRef.current = next;
      setDb(next);
      setSyncBadge('syncing');
      setSyncError(null);

      if (getAuthToken()) {
        void pushServerDatabaseState(next).catch(() => undefined);
      }

      void pushDatabaseToCloud(next, cloudConfig, prevSnapshot).then((res) => {
        if (res.ok) {
          setSyncBadge('synced');
          setSyncError(null);
        } else {
          setSyncBadge('error');
          setSyncError(
            res.error || 'Gagal menyinkronkan perubahan ke database cloud.'
          );
        }
      });
    },
    [cloudConfig]
  );

  const makeActivity = (
    actorName: string,
    actorRole: UserRole,
    kategori: ActivityLog['kategori'],
    deskripsi: string,
    extra?: { studentId?: string; studentName?: string; kelas?: string }
  ): ActivityLog => ({
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorName,
    actorRole,
    kategori,
    deskripsi,
    ...extra,
  });

  const handleLogout = () => {
    void logoutFromServer();
    setAuthToken(null);
    setCurrentUser(null);
  };

  // Fullstack Authentication Handler
  const handleAuthenticated = async (user: UserAccount, token: string) => {
    setAuthToken(token);
    setCurrentUser(user);
    setActiveTab('dashboard');

    try {
      let cloudPullFailed = false;
      const [status, serverEnv, cloudRemote] = await Promise.all([
        fetchAuthStatus().catch(() => null),
        fetchServerDatabaseState().catch(() => ({ payload: null, updatedAt: null })),
        cloudConfig.provider !== 'local'
          ? pullDatabaseFromCloud(cloudConfig).catch(() => {
              cloudPullFailed = true;
              return null;
            })
          : Promise.resolve(null),
      ]);

      if (status) {
        setUsingEnvAdmin(status.usingEnvAdmin);
      }

      let resolvedDb = dbRef.current;
      const serverPayload = serverEnv.payload;
      if (cloudRemote && serverPayload) {
        resolvedDb =
          cloudRemote.lastUpdatedAt >= serverPayload.lastUpdatedAt
            ? cloudRemote
            : serverPayload;
      } else if (cloudRemote) {
        resolvedDb = cloudRemote;
      } else if (serverPayload) {
        resolvedDb = serverPayload;
      }

      const canSafelyWriteCloud =
        cloudConfig.provider === 'local' || !cloudPullFailed;

      if (user.role === 'admin') {
        const needsPurge =
          hasLegacyDummyRecords(resolvedDb) || !(status?.dummyPurged ?? true);
        if (needsPurge) {
          const prevBeforePurge = resolvedDb;
          const purged = purgeLegacyDummyRecords(resolvedDb);
          const { db: withOfficial } = mergeOfficialCounselorsIfNeeded(purged, {
            force: true,
          });
          const { db: withStudents } = ensureStudentUsersInDb(withOfficial, {
            forceActivate: true,
          });
          const cleaned = sanitizeDbUsers(withStudents);
          dbRef.current = cleaned;
          setDb(cleaned);
          await syncUsersToServer(cleaned.users, true, cleaned.students).catch(
            () => undefined
          );
          await activateStudentAccountsOnServer(cleaned.students).catch(() => undefined);
          await pushServerDatabaseState(cleaned).catch(() => undefined);
          if (canSafelyWriteCloud && hasLegacyDummyRecords(prevBeforePurge)) {
            const pushRes = await pushDatabaseToCloud(
              cleaned,
              cloudConfig,
              prevBeforePurge
            ).catch(() => ({ ok: false }));
            if (pushRes.ok) {
              markOfficialCounselorsCloudSynced();
            }
          }
          return;
        }
        const { db: withOfficial, changed: mergedChanged } =
          mergeOfficialCounselorsIfNeeded(resolvedDb);
        const { db: withStudents, changed: studentsChanged } =
          ensureStudentUsersInDb(withOfficial, { forceActivate: true });
        if (mergedChanged || studentsChanged) {
          const cleaned = sanitizeDbUsers(withStudents);
          dbRef.current = cleaned;
          setDb(cleaned);
          await syncUsersToServer(cleaned.users, true, cleaned.students).catch(
            () => undefined
          );
          await activateStudentAccountsOnServer(cleaned.students).catch(() => undefined);
          await pushServerDatabaseState(cleaned).catch(() => undefined);
          if (canSafelyWriteCloud) {
            const pushRes = await pushDatabaseToCloud(
              cleaned,
              cloudConfig,
              resolvedDb
            ).catch(() => ({ ok: false }));
            if (pushRes.ok) {
              markOfficialCounselorsCloudSynced();
            }
          }
          return;
        }
        await syncUsersToServer(resolvedDb.users, true, resolvedDb.students).catch(
          () => undefined
        );
        await activateStudentAccountsOnServer(resolvedDb.students).catch(() => undefined);
      }

      const { db: withOfficial, changed: mergedChanged } =
        mergeOfficialCounselorsIfNeeded(resolvedDb);
      const { db: withStudents, changed: studentsChanged } =
        ensureStudentUsersInDb(withOfficial);
      const cleanState = sanitizeDbUsers(withStudents);
      dbRef.current = cleanState;
      setDb(cleanState);
      if (!serverPayload || mergedChanged || studentsChanged) {
        await pushServerDatabaseState(cleanState).catch(() => undefined);
      }
      if (canSafelyWriteCloud && (mergedChanged || studentsChanged)) {
        const pushRes = await pushDatabaseToCloud(
          cleanState,
          cloudConfig,
          resolvedDb
        ).catch(() => ({ ok: false }));
        if (pushRes.ok) {
          markOfficialCounselorsCloudSynced();
        }
      } else if (canSafelyWriteCloud) {
        markOfficialCounselorsCloudSynced();
      }
    } catch {
      // Keep running with local snapshot if offline
    }
  };

  // Guestbook submission (available without login and inside app)
  const handleSubmitGuestbook = (
    entry: Omit<GuestbookEntry, 'id' | 'timestamp'>
  ) => {
    const newEntry: GuestbookEntry = {
      ...entry,
      id: `gb-${Date.now()}`,
      timestamp: new Date().toISOString(),
    };
    const log = makeActivity(
      entry.namaPengunjung,
      'guest',
      'Buku Tamu',
      `${entry.metodeCheckIn}: ${entry.namaPengunjung} (${entry.kategori}) menemui ${entry.pihakDitemui} — ${entry.uraianKepentingan}`,
      { studentName: entry.namaSiswaTerkait }
    );
    void submitGuestbookToServer(newEntry).catch(() => undefined);
    mutateDb((prev) => ({
      ...prev,
      guestbook: [newEntry, ...prev.guestbook],
      activityLogs: [log, ...prev.activityLogs],
    }));
  };

  // Toggle Sekretaris Kelas
  const handleToggleSekretaris = (studentId: string) => {
    const targetStu = db.students.find((s) => s.id === studentId);
    if (!targetStu) return;
    const nextStatus = !targetStu.isSekretaris;
    const actor = currentUser?.name || 'Sistem';
    const actorRole = currentUser?.role || 'admin';

    const nextUsers = dbRef.current.users.map((u) =>
      u.linkedId === studentId
        ? { ...u, role: (nextStatus ? 'sekretaris' : 'siswa') as UserAccount['role'] }
        : u
    );
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(nextUsers).catch(() => undefined);
    }

    mutateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, isSekretaris: nextStatus } : s
      ),
      users: prev.users.map((u) =>
        u.linkedId === studentId
          ? { ...u, role: nextStatus ? 'sekretaris' : 'siswa' }
          : u
      ),
      activityLogs: [
        makeActivity(
          actor,
          actorRole,
          'Sistem',
          `${
            nextStatus ? 'Menunjuk' : 'Mencabut akses'
          } ${targetStu.nama} (${targetStu.kelas}) sebagai Sekretaris Kelas.`,
          {
            studentId: targetStu.id,
            studentName: targetStu.nama,
            kelas: targetStu.kelas,
          }
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  // Counseling chat handlers
  const handleCreateOrOpenThread = ({
    studentId,
    counselorId,
    category,
  }: {
    studentId: string;
    counselorId: string;
    category: CounselingCategory;
  }): string => {
    const existing = db.chats.find(
      (t) =>
        t.studentId === studentId &&
        t.counselorId === counselorId &&
        t.category === category
    );
    if (existing) return existing.id;

    const stu = db.students.find((s) => s.id === studentId);
    const bk = db.counselors.find((c) => c.id === counselorId);
    if (!stu || !bk) return '';

    const newId = `thread-${Date.now()}`;
    const newThread = {
      id: newId,
      studentId: stu.id,
      studentName: stu.nama,
      studentClass: stu.kelas,
      counselorId: bk.id,
      counselorName: bk.nama,
      category,
      status: 'Aktif' as const,
      updatedAt: new Date().toISOString(),
      unreadByStudent: 0,
      unreadByCounselor: 0,
      messages: [],
    };
    mutateDb((prev) => ({
      ...prev,
      chats: [newThread, ...prev.chats],
    }));
    return newId;
  };

  const handleSendMessage = (threadId: string, text: string) => {
    if (!currentUser) return;
    const thread = db.chats.find((t) => t.id === threadId);
    if (!thread) return;
    const now = new Date().toISOString();
    const msg = {
      id: `msg-${Date.now()}`,
      senderId: currentUser.linkedId || currentUser.id,
      senderRole: currentUser.role,
      senderName: currentUser.name,
      text,
      timestamp: now,
    };
    const isStaff =
      currentUser.role === 'admin' || currentUser.role === 'guru_bk';

    mutateDb((prev) => ({
      ...prev,
      chats: prev.chats.map((t) =>
        t.id === threadId
          ? {
              ...t,
              updatedAt: now,
              unreadByStudent: isStaff ? t.unreadByStudent + 1 : 0,
              unreadByCounselor: !isStaff ? t.unreadByCounselor + 1 : 0,
              messages: [...t.messages, msg],
            }
          : t
      ),
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Konseling',
          `Mengirim pesan pada ${thread.category} (${thread.studentName} ↔ ${thread.counselorName}).`,
          {
            studentId: thread.studentId,
            studentName: thread.studentName,
            kelas: thread.studentClass,
          }
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleToggleThreadStatus = (threadId: string) => {
    mutateDb((prev) => ({
      ...prev,
      chats: prev.chats.map((t) =>
        t.id === threadId
          ? { ...t, status: t.status === 'Aktif' ? 'Selesai' : 'Aktif' }
          : t
      ),
    }));
  };

  const handleDeleteChatThread = (threadId: string) => {
    if (currentUser?.role !== 'admin') return;
    const target = dbRef.current.chats.find((t) => t.id === threadId);
    void deleteChatThreadOnServer(threadId).catch(() => undefined);
    if (selectedThreadId === threadId) {
      setSelectedThreadId(null);
    }
    mutateDb((prev) => ({
      ...prev,
      chats: prev.chats.filter((t) => t.id !== threadId),
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Konseling',
          target
            ? `Admin menghapus sesi chat konseling (${target.studentName} ↔ ${target.counselorName}).`
            : 'Admin menghapus sesi chat konseling.'
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleDeleteChatMessage = (threadId: string, messageId: string) => {
    if (currentUser?.role !== 'admin') return;
    void deleteChatMessageOnServer(threadId, messageId).catch(() => undefined);
    const now = new Date().toISOString();
    mutateDb((prev) => ({
      ...prev,
      chats: prev.chats.map((t) =>
        t.id === threadId
          ? {
              ...t,
              updatedAt: now,
              messages: t.messages.filter((m) => m.id !== messageId),
            }
          : t
      ),
    }));
  };

  const handleClearChatMessages = (threadId: string) => {
    if (currentUser?.role !== 'admin') return;
    const target = dbRef.current.chats.find((t) => t.id === threadId);
    void clearChatMessagesOnServer(threadId).catch(() => undefined);
    const now = new Date().toISOString();
    mutateDb((prev) => ({
      ...prev,
      chats: prev.chats.map((t) =>
        t.id === threadId ? { ...t, updatedAt: now, messages: [] } : t
      ),
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Konseling',
          target
            ? `Admin mengosongkan isi percakapan (${target.studentName} ↔ ${target.counselorName}).`
            : 'Admin mengosongkan isi percakapan konseling.'
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleBulkSendCounseling = ({
    studentIds,
    counselorId,
    category,
    text,
  }: {
    studentIds: string[];
    counselorId: string;
    category: CounselingCategory;
    text: string;
  }) => {
    if (!currentUser || studentIds.length === 0) return;
    const counselor = dbRef.current.counselors.find((c) => c.id === counselorId);
    if (!counselor) return;
    const now = new Date().toISOString();
    const stamp = Date.now();

    mutateDb((prev) => {
      const nextChats = [...prev.chats];
      studentIds.forEach((stuId, idx) => {
        const stu = prev.students.find((s) => s.id === stuId);
        if (!stu) return;
        const msg = {
          id: `msg-${stamp}-${idx}`,
          senderId: currentUser.linkedId || currentUser.id,
          senderRole: currentUser.role,
          senderName: currentUser.name,
          text,
          timestamp: now,
        };
        const existingIdx = nextChats.findIndex(
          (t) =>
            t.studentId === stuId &&
            t.counselorId === counselorId &&
            t.category === category
        );
        if (existingIdx >= 0) {
          const existing = nextChats[existingIdx];
          nextChats[existingIdx] = {
            ...existing,
            updatedAt: now,
            unreadByStudent: existing.unreadByStudent + 1,
            messages: [...existing.messages, msg],
          };
        } else {
          nextChats.unshift({
            id: `thread-${stamp}-${idx}`,
            studentId: stu.id,
            studentName: stu.nama,
            studentClass: stu.kelas,
            counselorId: counselor.id,
            counselorName: counselor.nama,
            category,
            status: 'Aktif',
            updatedAt: now,
            unreadByStudent: 1,
            unreadByCounselor: 0,
            messages: [msg],
          });
        }
      });

      return {
        ...prev,
        chats: nextChats,
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Konseling',
            `Mengirim pesan konseling menyeluruh (${category}) ke ${studentIds.length} siswa.`
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  // Attendance save
  const handleSaveDailyAttendance = (
    date: string,
    kelas: string,
    entries: Array<{ studentId: string; status: AttendanceCode; keterangan: string }>
  ) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    mutateDb((prev) => {
      const remaining = prev.attendance.filter(
        (a) => !(a.date === date && a.kelas === kelas)
      );
      const updated = entries.map((e) => ({
        id: `${date}__${e.studentId}`,
        date,
        kelas,
        studentId: e.studentId,
        status: e.status,
        keterangan: e.keterangan,
        updatedBy: currentUser.name,
        updatedAt: now,
      }));
      return {
        ...prev,
        attendance: [...remaining, ...updated],
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Kehadiran',
            `Menyimpan kehadiran harian kelas ${kelas} tanggal ${date} (${entries.length} siswa).`,
            { kelas }
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  const handleSaveMatrixAttendance = (
    kelas: string,
    updates: Array<{
      date: string;
      studentId: string;
      status: AttendanceCode;
      keterangan: string;
    }>
  ) => {
    if (!currentUser || updates.length === 0) return;
    const now = new Date().toISOString();
    mutateDb((prev) => {
      const updateMap = new Map<string, (typeof updates)[number]>();
      updates.forEach((u) => {
        updateMap.set(`${u.date}__${u.studentId}`, u);
      });

      const merged = prev.attendance.filter(
        (rec) => !updateMap.has(`${rec.date}__${rec.studentId}`)
      );

      updates.forEach((u) => {
        merged.push({
          id: sanitizeDocId(`${u.date}__${u.studentId}`),
          date: u.date,
          kelas,
          studentId: u.studentId,
          status: u.status,
          keterangan: u.keterangan,
          updatedBy: `${currentUser.name} (Matriks)`,
          updatedAt: now,
        });
      });

      const uniqueDates = Array.from(new Set(updates.map((u) => u.date))).length;
      return {
        ...prev,
        attendance: merged,
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Kehadiran',
            `Memperbarui ${updates.length} entri matriks presensi kelas ${kelas} (${uniqueDates} tanggal).`,
            { kelas }
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  // Guidance Sessions
  const handleCreateGuidance = (session: Omit<GuidanceSession, 'id'>) => {
    if (!currentUser) return;
    const created: GuidanceSession = {
      ...session,
      id: `guid-${Date.now()}`,
    };
    mutateDb((prev) => ({
      ...prev,
      guidanceSessions: [created, ...prev.guidanceSessions],
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Bimbingan Klasikal',
          `Menjadwalkan ${created.jenis}: "${created.topik}" untuk kelas ${
            created.targetClasses.join(', ') || '-'
          }.`
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleCreateManyGuidance = (sessions: Array<Omit<GuidanceSession, 'id'>>) => {
    if (!currentUser || sessions.length === 0) return;
    const stamp = Date.now();
    const createdList: GuidanceSession[] = sessions.map((session, idx) => ({
      ...session,
      id: `guid-${stamp}-${idx}`,
    }));
    mutateDb((prev) => ({
      ...prev,
      guidanceSessions: [...createdList, ...prev.guidanceSessions],
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Bimbingan Klasikal',
          `Menjadwalkan ${createdList.length} agenda individu (${createdList[0].jenis}: "${createdList[0].topik}").`
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  // BK Services CRUD
  const handleCreateBkService = (record: Omit<BkServiceRecord, 'id'>) => {
    if (!currentUser) return;
    const created: BkServiceRecord = {
      ...record,
      id: `svc-${Date.now()}`,
    };
    mutateDb((prev) => ({
      ...prev,
      bkServices: [created, ...(prev.bkServices || [])],
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Layanan BK',
          `${
            created.status === 'Diajukan' ? 'Mengajukan' : 'Mencatat'
          } ${created.jenisLayanan} (${created.bidangLayanan}): "${created.topik}".`
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleCreateManyBkServices = (records: Array<Omit<BkServiceRecord, 'id'>>) => {
    if (!currentUser || records.length === 0) return;
    const stamp = Date.now();
    const createdList: BkServiceRecord[] = records.map((rec, idx) => ({
      ...rec,
      id: `svc-${stamp}-${idx}`,
    }));
    mutateDb((prev) => ({
      ...prev,
      bkServices: [...createdList, ...(prev.bkServices || [])],
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Layanan BK',
          `Mencatat ${createdList.length} layanan individu (${createdList[0].jenisLayanan} · ${createdList[0].bidangLayanan}): "${createdList[0].topik}".`
        ),
        ...prev.activityLogs,
      ],
    }));
  };

  const handleUpdateBkService = (updated: BkServiceRecord) => {
    mutateDb((prev) => ({
      ...prev,
      bkServices: (prev.bkServices || []).map((s) =>
        s.id === updated.id ? updated : s
      ),
    }));
  };

  const handleDeleteBkService = (id: string) => {
    mutateDb((prev) => ({
      ...prev,
      bkServices: (prev.bkServices || []).filter((s) => s.id !== id),
    }));
  };

  // BK Journal CRUD (also syncs daily attendance for selected class & date)
  const handleSaveBkJournal = (
    payload: Omit<BkJournalEntry, 'id' | 'updatedAt' | 'createdBy'>,
    editingId?: string | null
  ) => {
    if (!currentUser) return;
    const now = new Date().toISOString();
    const journalId = editingId || `jrn-${Date.now()}`;
    const savedEntry: BkJournalEntry = {
      ...payload,
      id: journalId,
      createdBy: currentUser.name,
      updatedAt: now,
    };

    mutateDb((prev) => {
      const prevJournals = prev.bkJournals || [];
      const nextJournals = editingId
        ? prevJournals.map((j) => (j.id === editingId ? savedEntry : j))
        : [savedEntry, ...prevJournals];

      const remainingAttendance = prev.attendance.filter(
        (a) => !(a.date === payload.tanggal && a.kelas === payload.kelas)
      );
      const syncedAttendance = payload.attendanceEntries.map((item) => ({
        id: `${payload.tanggal}__${item.studentId}`,
        date: payload.tanggal,
        kelas: payload.kelas,
        studentId: item.studentId,
        status: item.status,
        keterangan: item.keterangan,
        updatedBy: `${currentUser.name} (Jurnal BK)`,
        updatedAt: now,
      }));

      return {
        ...prev,
        bkJournals: nextJournals,
        attendance: [...remainingAttendance, ...syncedAttendance],
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Jurnal Guru BK',
            `${editingId ? 'Memperbarui' : 'Mencatat'} Jurnal Guru BK (${payload.mapel}) kelas ${payload.kelas} tanggal ${payload.tanggal} jam ke ${payload.jamKe}: "${payload.materiPokok}".`,
            { kelas: payload.kelas }
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  const handleDeleteBkJournal = (id: string) => {
    mutateDb((prev) => ({
      ...prev,
      bkJournals: (prev.bkJournals || []).filter((j) => j.id !== id),
    }));
  };

  // Students CRUD
  const handleAddStudent = (stu: Omit<Student, 'id'>) => {
    const cleanNis = stu.nis.trim();
    const cleanNisn = stu.nisn.trim();
    const id = sanitizeDocId(`stu-${cleanNis || Date.now()}`);
    const newStu: Student = { ...stu, id, nis: cleanNis, nisn: cleanNisn };
    const newUsrRaw: UserAccount = {
      id: sanitizeDocId(`usr-${id}`),
      username: cleanNis,
      password: cleanNisn,
      name: newStu.nama,
      role: newStu.isSekretaris ? 'sekretaris' : 'siswa',
      email: newStu.email,
      nipOrNis: cleanNis,
      status: newStu.status === 'Aktif' ? 'Aktif' : 'Nonaktif',
      linkedId: id,
      kelas: newStu.kelas,
    };
    const nextStudents = [newStu, ...dbRef.current.students];
    const nextUsersForServer = [newUsrRaw, ...dbRef.current.users];
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(nextUsersForServer, false, nextStudents).catch(
        () => undefined
      );
    }
    mutateDb((prev) => ({
      ...prev,
      students: [newStu, ...prev.students],
      users: [{ ...newUsrRaw, password: '[PROTECTED]' }, ...prev.users],
    }));
  };

  const handleUpdateStudent = (updated: Student) => {
    const existing = dbRef.current.students.find((s) => s.id === updated.id);
    const isSelfStudentActor =
      currentUser?.role === 'siswa' || currentUser?.role === 'sekretaris';

    let protectedUpdated = updated;
    if (isSelfStudentActor && existing) {
      const known = (val?: string) => {
        const clean = (val || '').trim();
        return clean.length > 0 && clean !== '-';
      };
      const baseBirth = splitTempatTanggalLahir(
        existing.tempat,
        existing.tanggalLahir
      );
      const nextBirth = splitTempatTanggalLahir(
        updated.tempat,
        updated.tanggalLahir
      );
      protectedUpdated = {
        ...updated,
        nama: known(existing.nama) ? existing.nama : updated.nama,
        nis: existing.nis,
        nisn: existing.nisn,
        kelas: existing.kelas,
        noAbsen: existing.noAbsen,
        status: existing.status,
        waliKelas: existing.waliKelas,
        guruBk: existing.guruBk,
        isSekretaris: existing.isSekretaris,
        jenisKelamin:
          existing.jenisKelamin === 'L' || existing.jenisKelamin === 'P'
            ? existing.jenisKelamin
            : updated.jenisKelamin,
        tempat: known(baseBirth.tempat) ? baseBirth.tempat : nextBirth.tempat,
        tanggalLahir: parseAnyDateToIso(baseBirth.tanggalLahir)
          ? baseBirth.tanggalLahir
          : nextBirth.tanggalLahir,
        perwalian: {
          ...(updated.perwalian || {}),
          ...(known(existing.perwalian?.nik)
            ? { nik: existing.perwalian!.nik }
            : {}),
          ...(known(existing.perwalian?.agama)
            ? { agama: existing.perwalian!.agama }
            : {}),
        },
      };
    }

    const cleanNis = protectedUpdated.nis.trim();
    const cleanNisn = protectedUpdated.nisn.trim();
    const normalizedUpdated: Student = {
      ...protectedUpdated,
      nis: cleanNis,
      nisn: cleanNisn,
    };
    const expectedUserId = sanitizeDocId(`usr-${normalizedUpdated.id}`);
    const nextRole: UserAccount['role'] = normalizedUpdated.isSekretaris
      ? 'sekretaris'
      : 'siswa';
    const nextStatus: 'Aktif' | 'Nonaktif' =
      normalizedUpdated.status === 'Aktif' ? 'Aktif' : 'Nonaktif';

    const upsertStudentUser = (
      usersList: UserAccount[],
      rawPassword: string
    ): UserAccount[] => {
      const idx = usersList.findIndex(
        (u) => u.linkedId === normalizedUpdated.id || u.id === expectedUserId
      );
      if (idx >= 0) {
        return usersList.map((u, i) =>
          i === idx
            ? {
                ...u,
                username: cleanNis,
                password: rawPassword,
                name: normalizedUpdated.nama,
                email: normalizedUpdated.email,
                nipOrNis: cleanNis,
                kelas: normalizedUpdated.kelas,
                linkedId: normalizedUpdated.id,
                role: nextRole,
                status: nextStatus,
              }
            : u
        );
      }
      return [
        {
          id: expectedUserId,
          username: cleanNis,
          password: rawPassword,
          name: normalizedUpdated.nama,
          role: nextRole,
          email: normalizedUpdated.email,
          nipOrNis: cleanNis,
          status: nextStatus,
          linkedId: normalizedUpdated.id,
          kelas: normalizedUpdated.kelas,
        },
        ...usersList,
      ];
    };

    const nextStudents = dbRef.current.students.map((s) =>
      s.id === normalizedUpdated.id ? normalizedUpdated : s
    );
    const updatedUsersForServer = upsertStudentUser(dbRef.current.users, cleanNisn);
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(updatedUsersForServer, false, nextStudents).catch(
        () => undefined
      );
    }
    mutateDb((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === normalizedUpdated.id ? normalizedUpdated : s
      ),
      users: upsertStudentUser(prev.users, '[PROTECTED]'),
    }));
  };

  const handleDeleteStudents = (studentIds: string[]) => {
    const remainingStudents = dbRef.current.students.filter(
      (s) => !studentIds.includes(s.id)
    );
    const remainingUsers = dbRef.current.users.filter(
      (u) => !u.linkedId || !studentIds.includes(u.linkedId)
    );
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(remainingUsers, false, remainingStudents).catch(
        () => undefined
      );
    }
    mutateDb((prev) => ({
      ...prev,
      students: prev.students.filter((s) => !studentIds.includes(s.id)),
      users: prev.users.filter((u) => !u.linkedId || !studentIds.includes(u.linkedId)),
    }));
  };

  const handleImportStudents = (list: Omit<Student, 'id'>[]) => {
    const stamp = Date.now();
    const newStudents: Student[] = list.map((s, idx) => ({
      ...s,
      nis: s.nis.trim(),
      nisn: s.nisn.trim(),
      id: sanitizeDocId(`stu-imp-${stamp}-${idx}`),
    }));
    const newUsersRaw: UserAccount[] = newStudents.map((s) => ({
      id: sanitizeDocId(`usr-${s.id}`),
      username: s.nis,
      password: s.nisn,
      name: s.nama,
      role: s.isSekretaris ? 'sekretaris' : 'siswa',
      email: s.email,
      nipOrNis: s.nis,
      status: s.status === 'Aktif' ? 'Aktif' : 'Nonaktif',
      linkedId: s.id,
      kelas: s.kelas,
    }));
    const nextStudents = [...newStudents, ...dbRef.current.students];
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(
        [...newUsersRaw, ...dbRef.current.users],
        false,
        nextStudents
      ).catch(() => undefined);
    }
    mutateDb((prev) => ({
      ...prev,
      students: [...newStudents, ...prev.students],
      users: [
        ...newUsersRaw.map((u) => ({ ...u, password: '[PROTECTED]' })),
        ...prev.users,
      ],
    }));
  };

  // Counselors CRUD
  const handleAddCounselor = (c: Omit<Counselor, 'id'>) => {
    const id = `bk-${Date.now()}`;
    const created: Counselor = { ...c, id };
    const createdUserRaw: UserAccount = {
      id: `usr-${id}`,
      username: created.nip,
      password: `bk${created.nip.slice(-4) || '1234'}`,
      name: created.nama,
      role: 'guru_bk',
      email: created.email,
      nipOrNis: created.nip,
      status: created.status,
      linkedId: id,
      assignedClasses: created.kelasAmpuan,
    };
    if (currentUser?.role === 'admin') {
      void syncUsersToServer([...dbRef.current.users, createdUserRaw]).catch(
        () => undefined
      );
    }
    mutateDb((prev) => ({
      ...prev,
      counselors: [...prev.counselors, created],
      users: [...prev.users, { ...createdUserRaw, password: '[PROTECTED]' }],
    }));
  };

  const handleUpdateCounselor = (updated: Counselor) => {
    const nextUsers = dbRef.current.users.map((u) =>
      u.linkedId === updated.id
        ? {
            ...u,
            name: updated.nama,
            username: updated.nip,
            email: updated.email,
            nipOrNis: updated.nip,
            assignedClasses: updated.kelasAmpuan,
            status: updated.status,
          }
        : u
    );
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(nextUsers).catch(() => undefined);
    }
    mutateDb((prev) => ({
      ...prev,
      counselors: prev.counselors.map((c) => (c.id === updated.id ? updated : c)),
      users: prev.users.map((u) =>
        u.linkedId === updated.id
          ? {
              ...u,
              name: updated.nama,
              username: updated.nip,
              email: updated.email,
              nipOrNis: updated.nip,
              assignedClasses: updated.kelasAmpuan,
              status: updated.status,
            }
          : u
      ),
      students: prev.students.map((s) =>
        updated.kelasAmpuan.includes(s.kelas)
          ? { ...s, guruBk: updated.nama }
          : s
      ),
    }));
  };

  const handleDeleteCounselor = (id: string) => {
    const remainingUsers = dbRef.current.users.filter((u) => u.linkedId !== id);
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(remainingUsers).catch(() => undefined);
    }
    mutateDb((prev) => ({
      ...prev,
      counselors: prev.counselors.filter((c) => c.id !== id),
      users: prev.users.filter((u) => u.linkedId !== id),
    }));
  };

  const handleAssignClassCounselor = (kelas: string, counselorId: string) => {
    const targetCounselor = dbRef.current.counselors.find(
      (c) => c.id === counselorId
    );
    const actor = currentUser?.name || 'Admin';
    const actorRole = currentUser?.role || 'admin';

    mutateDb((prev) => {
      const nextCounselors = prev.counselors.map((c) => {
        const cleaned = c.kelasAmpuan.filter((k) => k !== kelas);
        if (c.id === counselorId) {
          return { ...c, kelasAmpuan: [...cleaned, kelas] };
        }
        return { ...c, kelasAmpuan: cleaned };
      });

      const counselorClassMap = new Map<string, string[]>();
      nextCounselors.forEach((c) => counselorClassMap.set(c.id, c.kelasAmpuan));

      const nextUsers = prev.users.map((u) =>
        u.role === 'guru_bk' && u.linkedId && counselorClassMap.has(u.linkedId)
          ? { ...u, assignedClasses: counselorClassMap.get(u.linkedId) }
          : u
      );

      if (currentUser?.role === 'admin') {
        void syncUsersToServer(nextUsers).catch(() => undefined);
      }

      const nextStudents = prev.students.map((s) =>
        s.kelas === kelas
          ? { ...s, guruBk: targetCounselor ? targetCounselor.nama : '-' }
          : s
      );

      return {
        ...prev,
        counselors: nextCounselors,
        users: nextUsers,
        students: nextStudents,
        activityLogs: [
          makeActivity(
            actor,
            actorRole,
            'Sistem',
            targetCounselor
              ? `Menetapkan ${targetCounselor.nama} sebagai Guru BK pengampu kelas ${kelas}.`
              : `Mengosongkan penugasan Guru BK untuk kelas ${kelas}.`,
            { kelas }
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  const handleImportCounselors = (list: Omit<Counselor, 'id'>[]) => {
    const stamp = Date.now();
    const created: Counselor[] = list.map((c, i) => ({
      ...c,
      id: `bk-imp-${stamp}-${i}`,
    }));
    const usersRaw: UserAccount[] = created.map((c) => ({
      id: `usr-${c.id}`,
      username: c.nip,
      password: `bk${c.nip.slice(-4) || '1234'}`,
      name: c.nama,
      role: 'guru_bk',
      email: c.email,
      nipOrNis: c.nip,
      status: c.status,
      linkedId: c.id,
      assignedClasses: c.kelasAmpuan,
    }));
    if (currentUser?.role === 'admin') {
      void syncUsersToServer([...dbRef.current.users, ...usersRaw]).catch(
        () => undefined
      );
    }
    mutateDb((prev) => ({
      ...prev,
      counselors: [...prev.counselors, ...created],
      users: [
        ...prev.users,
        ...usersRaw.map((u) => ({ ...u, password: '[PROTECTED]' })),
      ],
    }));
  };

  // Users Management
  const handleResetPassword = (userId: string, newPassword: string) => {
    const target = db.users.find((u) => u.id === userId);
    const updatedUsersForServer = dbRef.current.users.map((u) =>
      u.id === userId ? { ...u, password: newPassword } : u
    );
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(updatedUsersForServer).catch(() => undefined);
    }
    mutateDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId ? { ...u, password: '[PROTECTED]' } : u
      ),
      students:
        target?.linkedId && (target.role === 'siswa' || target.role === 'sekretaris')
          ? prev.students.map((s) =>
              s.id === target.linkedId ? { ...s, nisn: newPassword } : s
            )
          : prev.students,
    }));
  };

  const handleToggleUserStatus = (userId: string) => {
    const nextUsers = dbRef.current.users.map((u) =>
      u.id === userId
        ? {
            ...u,
            status: (u.status === 'Aktif' ? 'Nonaktif' : 'Aktif') as 'Aktif' | 'Nonaktif',
          }
        : u
    );
    if (currentUser?.role === 'admin') {
      void syncUsersToServer(nextUsers).catch(() => undefined);
    }
    mutateDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId
          ? { ...u, status: u.status === 'Aktif' ? 'Nonaktif' : 'Aktif' }
          : u
      ),
    }));
  };

  const handleDeleteUser = (userId: string) => {
    if (currentUser?.role !== 'admin') return;
    const remainingUsers = dbRef.current.users.filter((u) => u.id !== userId);
    void syncUsersToServer(remainingUsers).catch(() => undefined);
    mutateDb((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.id !== userId),
    }));
  };

  const handleSyncCounselorsToUsers = () => {
    if (currentUser?.role !== 'admin') return;
    const { db: withOfficial } = mergeOfficialCounselorsIfNeeded(dbRef.current, {
      force: true,
    });

    const nextUsersForServer: UserAccount[] = [...withOfficial.users];
    const nextUsersForDb: UserAccount[] = withOfficial.users.map((u) => ({
      ...u,
      password: '[PROTECTED]',
    }));
    let addedCount = 0;

    withOfficial.counselors.forEach((c) => {
      const existingIdx = nextUsersForDb.findIndex(
        (u) =>
          u.linkedId === c.id ||
          (c.nip &&
            (u.nipOrNis === c.nip ||
              u.username.toLowerCase() === c.nip.toLowerCase()))
      );

      if (existingIdx >= 0) {
        const existing = nextUsersForDb[existingIdx];
        const updatedUser: UserAccount = {
          ...existing,
          name: c.nama,
          role: 'guru_bk',
          email: c.email || existing.email,
          nipOrNis: c.nip || existing.nipOrNis,
          status: c.status,
          linkedId: c.id,
          assignedClasses: c.kelasAmpuan,
        };
        nextUsersForDb[existingIdx] = { ...updatedUser, password: '[PROTECTED]' };
        nextUsersForServer[existingIdx] = updatedUser;
      } else {
        const userId = sanitizeDocId(`usr-${c.id}`);
        const rawPass = `bk${(c.nip || '1234').slice(-4) || '1234'}`;
        const baseUser: UserAccount = {
          id: userId,
          username: c.nip || c.id,
          password: rawPass,
          name: c.nama,
          role: 'guru_bk',
          email: c.email || '',
          nipOrNis: c.nip || '',
          status: c.status,
          linkedId: c.id,
          assignedClasses: c.kelasAmpuan,
        };
        nextUsersForServer.push(baseUser);
        nextUsersForDb.push({ ...baseUser, password: '[PROTECTED]' });
        addedCount++;
      }
    });

    void syncUsersToServer(nextUsersForServer).catch(() => undefined);
    markOfficialCounselorsCloudSynced();

    mutateDb(() => ({
      ...withOfficial,
      users: nextUsersForDb,
      activityLogs: [
        makeActivity(
          currentUser.name,
          currentUser.role,
          'Sistem',
          `Menyinkronkan ${withOfficial.counselors.length} Guru BK ke Manajemen User (${addedCount} akun baru ditambahkan).`
        ),
        ...withOfficial.activityLogs,
      ],
    }));
  };

  const handleAddGuruBkAccount = (opts: {
    nama: string;
    nip: string;
    email: string;
    noHp: string;
    pendidikan: string;
    password: string;
  }) => {
    if (currentUser?.role !== 'admin') return;
    const cleanNip = opts.nip.trim();
    const cleanNama = opts.nama.trim();
    const rawPass = opts.password.trim() || `bk${cleanNip.slice(-4) || '1234'}`;

    const existingCounselor = dbRef.current.counselors.find(
      (c) => c.nip === cleanNip
    );
    const counselorId =
      existingCounselor?.id || sanitizeDocId(`bk-${cleanNip || Date.now()}`);

    const counselorRecord: Counselor = existingCounselor
      ? {
          ...existingCounselor,
          nama: cleanNama,
          email: opts.email || existingCounselor.email,
          noHp: opts.noHp || existingCounselor.noHp,
          pendidikan: opts.pendidikan || existingCounselor.pendidikan,
          status: 'Aktif',
        }
      : {
          id: counselorId,
          nip: cleanNip,
          nama: cleanNama,
          email: opts.email,
          noHp: opts.noHp,
          jabatan: 'Guru Bimbingan & Konseling',
          pendidikan: opts.pendidikan || 'S1 Bimbingan dan Konseling',
          foto: makeInitialsAvatarDataUri(cleanNama, pickAvatarColor(cleanNama)),
          kelasAmpuan: [],
          status: 'Aktif',
        };

    const userId = sanitizeDocId(`usr-${counselorId}`);
    const newUserRaw: UserAccount = {
      id: userId,
      username: cleanNip,
      password: rawPass,
      name: cleanNama,
      role: 'guru_bk',
      email: opts.email,
      nipOrNis: cleanNip,
      status: 'Aktif',
      linkedId: counselorId,
      assignedClasses: counselorRecord.kelasAmpuan,
    };

    const existingUserIdx = dbRef.current.users.findIndex(
      (u) =>
        u.id === userId ||
        u.linkedId === counselorId ||
        u.nipOrNis === cleanNip ||
        u.username.toLowerCase() === cleanNip.toLowerCase()
    );

    const nextUsersForServer = [...dbRef.current.users];
    if (existingUserIdx >= 0) {
      nextUsersForServer[existingUserIdx] = {
        ...nextUsersForServer[existingUserIdx],
        ...newUserRaw,
        id: nextUsersForServer[existingUserIdx].id,
      };
    } else {
      nextUsersForServer.push(newUserRaw);
    }
    void syncUsersToServer(nextUsersForServer).catch(() => undefined);

    mutateDb((prev) => {
      const nextCounselors = existingCounselor
        ? prev.counselors.map((c) =>
            c.id === counselorId ? counselorRecord : c
          )
        : [...prev.counselors, counselorRecord];

      const maskedUser: UserAccount = { ...newUserRaw, password: '[PROTECTED]' };
      const idx = prev.users.findIndex(
        (u) =>
          u.id === userId ||
          u.linkedId === counselorId ||
          u.nipOrNis === cleanNip ||
          u.username.toLowerCase() === cleanNip.toLowerCase()
      );
      const nextUsers =
        idx >= 0
          ? prev.users.map((u, i) =>
              i === idx ? { ...u, ...maskedUser, id: u.id } : u
            )
          : [...prev.users, maskedUser];

      return {
        ...prev,
        counselors: nextCounselors,
        users: nextUsers,
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Sistem',
            `Menambahkan akun Guru BK: ${cleanNama} (NIP ${cleanNip}) ke Manajemen User.`
          ),
          ...prev.activityLogs,
        ],
      };
    });
  };

  const handleActivateStudentAccounts = async (): Promise<{
    activatedCount: number;
    skippedCount: number;
  }> => {
    if (currentUser?.role !== 'admin') {
      return { activatedCount: 0, skippedCount: 0 };
    }
    const allStudents = dbRef.current.students;
    const eligibleCount = allStudents.filter(
      (s) => s.status === 'Aktif' && s.nis.trim() !== '' && s.nisn.trim() !== ''
    ).length;
    const skippedCount = allStudents.length - eligibleCount;

    const serverRes = await activateStudentAccountsOnServer(allStudents).catch(() => ({
      ok: false,
      activatedCount: eligibleCount,
      totalUsers: 0,
    }));

    mutateDb((prev) => {
      const { db: withStudents } = ensureStudentUsersInDb(prev, {
        forceActivate: true,
      });
      return {
        ...withStudents,
        activityLogs: [
          makeActivity(
            currentUser.name,
            currentUser.role,
            'Sistem',
            `Mengaktifkan ${eligibleCount} akun siswa dengan ID Login NIS dan kata sandi NISN.`
          ),
          ...withStudents.activityLogs,
        ],
      };
    });

    return {
      activatedCount: serverRes.activatedCount || eligibleCount,
      skippedCount,
    };
  };

  const handlePurgeLegacyDummy = () => {
    if (currentUser?.role !== 'admin') return;
    mutateDb((prev) => {
      const cleaned = sanitizeDbUsers(purgeLegacyDummyRecords(prev));
      void syncUsersToServer(cleaned.users, true, cleaned.students).catch(
        () => undefined
      );
      return cleaned;
    });
  };

  const handleChangeAdminCredentials = async (opts: {
    currentPassword: string;
    newUsername: string;
    newName: string;
    newEmail: string;
    newPassword?: string;
  }) => {
    const res = await changeAdminCredentials(opts);
    setAuthToken(res.token);
    setCurrentUser(res.user);
  };

  // Cloud config save
  const handleSaveCloudConfig = async (nextConfig: CloudConfig) => {
    saveCloudConfig(nextConfig);
    setCloudConfig(nextConfig);
    if (nextConfig.provider !== 'local') {
      const remote = await pullDatabaseFromCloud(nextConfig);
      if (remote) {
        dbRef.current = remote;
        setDb(remote);
      } else {
        await pushDatabaseToCloud(dbRef.current, nextConfig);
      }
    }
  };

  const handlePullLatestData = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const remote = await pullDatabaseFromCloud(cloudConfig);
      if (remote) {
        dbRef.current = remote;
        setDb(remote);
        setSyncBadge('synced');
        return { ok: true };
      }
      return { ok: false, error: 'Belum ada data di cloud atau menggunakan mode lokal.' };
    } catch (err) {
      setSyncBadge('error');
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Gagal menarik data dari cloud.',
      };
    }
  };

  // Bio quick chat navigation
  const handleStartChatFromBio = ({
    studentId,
    counselorId,
  }: {
    studentId?: string;
    counselorId?: string;
  }) => {
    if (!currentUser) return;
    if (studentId) {
      const bkId =
        currentUser.role === 'guru_bk' && currentUser.linkedId
          ? currentUser.linkedId
          : db.counselors[0]?.id;
      if (bkId) {
        const id = handleCreateOrOpenThread({
          studentId,
          counselorId: bkId,
          category: 'Konseling Pribadi',
        });
        setSelectedThreadId(id);
        setActiveTab('counseling');
      }
    } else if (counselorId && currentUser.linkedId) {
      const id = handleCreateOrOpenThread({
        studentId: currentUser.linkedId,
        counselorId,
        category: 'Konseling Pribadi',
      });
      setSelectedThreadId(id);
      setActiveTab('counseling');
    }
  };

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) =>
      item.roles.includes(currentUser.role as Exclude<UserRole, 'guest'>)
    );
  }, [currentUser]);

  const roleLabel =
    currentUser?.role === 'admin'
      ? 'Administrator'
      : currentUser?.role === 'guru_bk'
      ? 'Guru BK'
      : currentUser?.role === 'sekretaris'
      ? 'Sekretaris Kelas'
      : 'Siswa';

  const quickSearchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q || !currentUser) return [];
    const results: Array<{ id: string; label: string; sub: string; kind: 'student' | 'counselor' }> = [];
    db.counselors
      .filter((c) => c.nama.toLowerCase().includes(q) || c.nip.includes(q))
      .slice(0, 4)
      .forEach((c) =>
        results.push({ id: c.id, label: c.nama, sub: `Guru BK · ${c.jabatan}`, kind: 'counselor' })
      );
    if (currentUser.role === 'admin' || currentUser.role === 'guru_bk') {
      db.students
        .filter(
          (s) =>
            s.nama.toLowerCase().includes(q) ||
            s.nis.toLowerCase().includes(q) ||
            s.kelas.toLowerCase().includes(q)
        )
        .slice(0, 6)
        .forEach((s) =>
          results.push({ id: s.id, label: s.nama, sub: `Siswa · ${s.kelas} · NIS ${s.nis}`, kind: 'student' })
        );
    }
    return results;
  }, [globalSearch, currentUser, db.counselors, db.students]);

  const currentUserPhoto = useMemo(() => {
    if (!currentUser?.linkedId) return '';
    if (currentUser.role === 'siswa' || currentUser.role === 'sekretaris') {
      return db.students.find((s) => s.id === currentUser.linkedId)?.foto || '';
    }
    return db.counselors.find((c) => c.id === currentUser.linkedId)?.foto || '';
  }, [currentUser, db.students, db.counselors]);

  const unreadMessagesCount = useMemo(() => {
    if (!currentUser) return 0;
    const isStaffUser = currentUser.role === 'admin' || currentUser.role === 'guru_bk';
    if (isStaffUser) {
      return db.chats.reduce((acc, t) => acc + (t.unreadByCounselor || 0), 0);
    }
    return db.chats
      .filter((t) => t.studentId === currentUser.linkedId)
      .reduce((acc, t) => acc + (t.unreadByStudent || 0), 0);
  }, [currentUser, db.chats]);

  const pendingServicesCount = useMemo(() => {
    if (!currentUser) return 0;
    const isStaffUser = currentUser.role === 'admin' || currentUser.role === 'guru_bk';
    if (isStaffUser) {
      return (db.bkServices || []).filter((s) => s.status === 'Diajukan').length;
    }
    return db.guidanceSessions.filter((g) => g.status !== 'Selesai').length;
  }, [currentUser, db.bkServices, db.guidanceSessions]);

  const firstName = useMemo(() => {
    if (!currentUser?.name) return 'Pengguna';
    return currentUser.name.trim().split(/\s+/)[0] || currentUser.name;
  }, [currentUser?.name]);

  return (
    <>
      {gmpQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      {showPublicDisplay ? (
        <PublicDisplayView
          db={db}
          currentUser={currentUser}
          onClose={() => setShowPublicDisplay(false)}
          onOpenGuestbook={() => setShowGuestbookModal(true)}
        />
      ) : !currentUser ? (
        <LoginView
          settings={db.settings}
          cloudConfig={cloudConfig}
          onAuthenticated={(user, token) => {
            setShowPublicDisplay(false);
            handleAuthenticated(user, token);
          }}
          onOpenGuestbook={() => setShowGuestbookModal(true)}
          onOpenPublicDisplay={() => setShowPublicDisplay(true)}
          onOpenCloudConfig={() => setShowCloudModal(true)}
        />
      ) : (
        <div className="flex min-h-screen bg-[#f4f7fe]">
          {/* Desktop Sidebar */}
          <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white lg:flex">
            <div className="flex items-center gap-3 px-5 py-5">
              <ResilientImage
                src={db.settings.appLogoUrl}
                alt={db.settings.appName}
                fallbackName={db.settings.appName}
                className="h-10 w-10 rounded-xl bg-[#eef4ff] object-contain p-1"
              />
              <div className="min-w-0">
                <div className="truncate font-display text-base font-extrabold tracking-tight text-[#0a369d]">
                  {db.settings.appName}
                </div>
                <div className="truncate text-[11px] font-semibold text-slate-500">
                  {roleLabel}
                </div>
              </div>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-1">
              {allowedNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-[#0f52ba] text-white shadow-[0_4px_12px_rgba(15,82,186,0.28)]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleLogout}
                className="mt-2 flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold text-slate-600 transition-colors hover:bg-rose-50 hover:text-rose-700 whitespace-nowrap"
              >
                <LogOut className="h-4 w-4 shrink-0 text-slate-400" />
                <span>Keluar</span>
              </button>
            </nav>

            <div className="p-4">
              <div className="overflow-hidden rounded-2xl border border-blue-100 bg-[#eef4ff] p-4 text-center">
                <img
                  src={sidebarBadgeImg}
                  alt="Ilustrasi Pendidikan Sapa BK"
                  className="mx-auto h-24 w-24 rounded-xl object-cover"
                />
                <p className="mt-2.5 font-display text-xs font-extrabold text-[#0a369d]">
                  Bimbing. Dampingi. Berdaya.
                </p>
                <p className="mt-1 text-[11px] leading-snug text-slate-600">
                  {syncBadge === 'syncing'
                    ? 'Menyinkronkan data antar akun...'
                    : syncBadge === 'error'
                    ? 'Periksa sinkronisasi cloud.'
                    : cloudConfig.provider === 'firebase'
                    ? 'Firebase Cloud aktif & sinkron.'
                    : cloudConfig.provider === 'supabase'
                    ? 'Supabase Cloud aktif & sinkron.'
                    : 'Mode penyimpanan lokal aktif.'}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    currentUser.role === 'admin'
                      ? setShowCloudModal(true)
                      : setActiveTab('counseling')
                  }
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0f52ba] px-3 py-2 text-[11px] font-bold text-white shadow-xs transition-colors hover:bg-[#0a3d91]"
                >
                  <span>
                    {currentUser.role === 'admin'
                      ? 'Konfigurasi Cloud'
                      : 'Buka Konseling'}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </aside>

          {/* Mobile Drawer */}
          {mobileMenuOpen && (
            <div className="no-print fixed inset-0 z-40 flex lg:hidden">
              <div
                className="fixed inset-0 bg-slate-900/50"
                onClick={() => setMobileMenuOpen(false)}
              />
              <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5">
                  <span className="font-display text-base font-bold text-slate-900">
                    {db.settings.appName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    className="rounded p-1 text-slate-500"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                  <ResilientImage
                    src={currentUserPhoto}
                    alt={currentUser.name}
                    fallbackName={currentUser.name}
                    className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-slate-900">
                      {currentUser.name}
                    </div>
                    <div className="truncate text-[11px] font-medium text-slate-500">
                      {roleLabel}
                    </div>
                  </div>
                </div>
                <nav className="flex-1 space-y-1 overflow-y-auto p-3">
                  {allowedNavItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveTab(item.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold ${
                          active
                            ? 'bg-[#0f52ba] text-white shadow-xs'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-white' : 'text-slate-400'
                          }`}
                        />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="border-t border-slate-200 p-4">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleLogout();
                    }}
                    className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Keluar
                  </button>
                </div>
              </aside>
            </div>
          )}

          {/* Main Workspace */}
          <div className="flex min-w-0 flex-1 flex-col">
            <header className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 border-b border-slate-200/80 bg-white px-3.5 py-2.5 sm:px-6 md:flex-nowrap md:gap-4 md:py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
                  aria-label="Buka menu navigasi"
                >
                  <Menu className="h-5 w-5" />
                </button>

                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-extrabold tracking-tight text-[#0a369d] sm:text-lg">
                    {db.settings.appName}
                  </div>
                  <div className="hidden truncate text-[11px] font-medium text-slate-500 sm:block">
                    {db.settings.appSubtitle}
                  </div>
                </div>
              </div>

              {/* Center Search Bar (Full width row on small phones, centered on tablet/desktop) */}
              <div className="relative order-last w-full md:order-none md:w-auto md:flex-1 md:max-w-sm">
                <input
                  type="text"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder={
                    currentUser.role === 'admin' || currentUser.role === 'guru_bk'
                      ? 'Cari siswa, NIS, kelas, atau Guru BK...'
                      : 'Cari Guru BK...'
                  }
                  className="w-full rounded-xl border border-slate-200/90 bg-[#f4f7fe] py-2 pr-9 pl-4 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0f52ba] focus:bg-white focus:outline-none"
                />
                <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />

                {quickSearchResults.length > 0 && (
                  <div className="absolute top-full left-0 z-30 mt-1.5 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <div className="divide-y divide-slate-100">
                      {quickSearchResults.map((res) => (
                        <button
                          key={`${res.kind}-${res.id}`}
                          type="button"
                          onClick={() => {
                            setBioTarget({ kind: res.kind, id: res.id });
                            setGlobalSearch('');
                          }}
                          className="flex w-full flex-col px-4 py-2.5 text-left hover:bg-blue-50/60"
                        >
                          <span className="text-xs font-bold text-slate-900">
                            {res.label}
                          </span>
                          <span className="text-[11px] text-slate-500">{res.sub}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Alerts, Messages, Public Display, Profile & Logout */}
              <div className="flex items-center gap-2 shrink-0 sm:gap-3">
                <button
                  type="button"
                  onClick={() => setShowPublicDisplay(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-[#f4f7fe] px-2.5 py-1.5 text-xs font-semibold text-[#0a369d] transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0"
                  title="Buka Display Publik Statistik Kondisi Anak"
                >
                  <BarChart3 className="h-3.5 w-3.5 text-[#0f52ba]" />
                  <span className="hidden sm:inline">Display Publik</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('bk_services')}
                  className="relative rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0f52ba]"
                  title="Lihat Pengajuan & Agenda Layanan BK"
                  aria-label="Notifikasi Layanan BK"
                >
                  <Bell className="h-4.5 w-4.5" />
                  {pendingServicesCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {pendingServicesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('counseling')}
                  className="relative rounded-xl p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-[#0f52ba]"
                  title="Buka Pesan Konseling Privat"
                  aria-label="Pesan Konseling"
                >
                  <Mail className="h-4.5 w-4.5" />
                  {unreadMessagesCount > 0 && (
                    <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#0f52ba] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                      {unreadMessagesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="hidden items-center gap-2.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-slate-50 sm:flex"
                  title="Buka Profil Saya"
                >
                  <ResilientImage
                    src={currentUserPhoto}
                    alt={currentUser.name}
                    fallbackName={currentUser.name}
                    className="h-9 w-9 rounded-full border border-slate-200 object-cover"
                  />
                  <div className="text-left leading-tight">
                    <div className="max-w-[140px] truncate text-xs font-bold text-slate-900">
                      Halo, {firstName}
                    </div>
                    <div className="text-[11px] font-medium text-slate-500">{roleLabel}</div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  title="Keluar dari akun"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Keluar</span>
                </button>
              </div>
            </header>

            <main className="flex-1 p-3.5 sm:p-6">
              <div className="mx-auto max-w-[1280px]">
                {syncError && (
                  <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span className="truncate font-medium">
                        Sinkronisasi cloud terkendala: {syncError}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSyncBadge('syncing');
                          setSyncError(null);
                          void pushDatabaseToCloud(dbRef.current, cloudConfig).then((res) => {
                            if (res.ok) {
                              setSyncBadge('synced');
                              setSyncError(null);
                            } else {
                              setSyncBadge('error');
                              setSyncError(res.error || 'Masih gagal menyinkronkan ke cloud.');
                            }
                          });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-800"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Coba Sinkronkan Ulang
                      </button>
                      <button
                        type="button"
                        onClick={() => setSyncError(null)}
                        className="rounded-lg p-1 text-amber-700 hover:bg-amber-100"
                        aria-label="Tutup peringatan sinkronisasi"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
                {activeTab === 'dashboard' && (
                  <DashboardView
                    db={db}
                    currentUser={currentUser}
                    onOpenBio={setBioTarget}
                    onNavigate={setActiveTab}
                    onStartChatWithCounselor={(cId) => {
                      if (!currentUser.linkedId) return;
                      const id = handleCreateOrOpenThread({
                        studentId: currentUser.linkedId,
                        counselorId: cId,
                        category: 'Konseling Pribadi',
                      });
                      setSelectedThreadId(id);
                      setActiveTab('counseling');
                    }}
                  />
                )}

                {activeTab === 'counseling' && (
                  <CounselingChatView
                    db={db}
                    currentUser={currentUser}
                    selectedThreadId={selectedThreadId}
                    onSelectThread={setSelectedThreadId}
                    onSendMessage={handleSendMessage}
                    onCreateOrOpenThread={handleCreateOrOpenThread}
                    onBulkSendCounseling={handleBulkSendCounseling}
                    onToggleThreadStatus={handleToggleThreadStatus}
                    onDeleteThread={handleDeleteChatThread}
                    onDeleteMessage={handleDeleteChatMessage}
                    onClearThreadMessages={handleClearChatMessages}
                    onPrintChatThread={(thread) => {
                      setReportStudentId(null);
                      setInitialReportType('COUNSELING');
                      setInitialChatThreadId(thread.id);
                      setActiveTab('reports');
                    }}
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'bk_services' && (
                  <BkServicesView
                    db={db}
                    currentUser={currentUser}
                    onCreateService={handleCreateBkService}
                    onCreateManyServices={handleCreateManyBkServices}
                    onUpdateService={handleUpdateBkService}
                    onDeleteService={handleDeleteBkService}
                    onOpenBio={setBioTarget}
                    onOpenOfficialReport={() => {
                      setReportStudentId(null);
                      setInitialChatThreadId(null);
                      setInitialReportType('BK_SERVICES');
                      setActiveTab('reports');
                    }}
                  />
                )}

                {activeTab === 'bk_journal' &&
                  (currentUser.role === 'admin' || currentUser.role === 'guru_bk') && (
                    <TeacherJournalView
                      db={db}
                      currentUser={currentUser}
                      onSaveJournal={handleSaveBkJournal}
                      onDeleteJournal={handleDeleteBkJournal}
                      onOpenBio={setBioTarget}
                      onOpenOfficialReport={() => {
                        setReportStudentId(null);
                        setInitialChatThreadId(null);
                        setInitialReportType('JOURNAL');
                        setActiveTab('reports');
                      }}
                    />
                  )}

                {activeTab === 'attendance' && (
                  <AttendanceView
                    db={db}
                    currentUser={currentUser}
                    onSaveDailyAttendance={handleSaveDailyAttendance}
                    onSaveMatrixAttendance={handleSaveMatrixAttendance}
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'guidance' && (
                  <GuidanceSessionsView
                    db={db}
                    currentUser={currentUser}
                    onCreateSession={handleCreateGuidance}
                    onCreateManySessions={handleCreateManyGuidance}
                    onUpdateStatus={(id, status) =>
                      mutateDb((prev) => ({
                        ...prev,
                        guidanceSessions: prev.guidanceSessions.map((g) =>
                          g.id === id ? { ...g, status } : g
                        ),
                      }))
                    }
                    onDeleteSession={(id) =>
                      mutateDb((prev) => ({
                        ...prev,
                        guidanceSessions: prev.guidanceSessions.filter(
                          (g) => g.id !== id
                        ),
                      }))
                    }
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'students' && (
                  <StudentsManagementView
                    db={db}
                    currentUser={currentUser}
                    onAddStudent={handleAddStudent}
                    onUpdateStudent={handleUpdateStudent}
                    onDeleteStudents={handleDeleteStudents}
                    onImportStudents={handleImportStudents}
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'counselors' && currentUser.role === 'admin' && (
                  <CounselorsManagementView
                    db={db}
                    currentUser={currentUser}
                    onAddCounselor={handleAddCounselor}
                    onUpdateCounselor={handleUpdateCounselor}
                    onDeleteCounselor={handleDeleteCounselor}
                    onImportCounselors={handleImportCounselors}
                    onAssignClassCounselor={handleAssignClassCounselor}
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'users' && currentUser.role === 'admin' && (
                  <UsersManagementView
                    db={db}
                    adminUser={currentUser}
                    usingEnvAdmin={usingEnvAdmin}
                    hasLegacyDummy={hasLegacyDummyRecords(db)}
                    onPurgeLegacyDummy={handlePurgeLegacyDummy}
                    onChangeAdminCredentials={handleChangeAdminCredentials}
                    onResetPassword={handleResetPassword}
                    onToggleStatus={handleToggleUserStatus}
                    onToggleSekretarisByUserId={(userId) => {
                      const usr = db.users.find((u) => u.id === userId);
                      if (usr?.linkedId) handleToggleSekretaris(usr.linkedId);
                    }}
                    onDeleteUser={handleDeleteUser}
                    onSyncCounselorsToUsers={handleSyncCounselorsToUsers}
                    onActivateStudentAccounts={handleActivateStudentAccounts}
                    onAddGuruBkAccount={handleAddGuruBkAccount}
                  />
                )}

                {activeTab === 'guestbook_activity' && (
                  <GuestbookActivityView
                    db={db}
                    currentUser={currentUser}
                    onOpenGuestbookModal={() => setShowGuestbookModal(true)}
                    onOpenBio={setBioTarget}
                  />
                )}

                {activeTab === 'reports' && (
                  <PrintReportsView
                    db={db}
                    currentUser={currentUser}
                    initialStudentId={reportStudentId}
                    initialReportType={initialReportType}
                    initialChatThreadId={initialChatThreadId}
                    onSavePrintSettings={(nextSettings: AppSettings) =>
                      mutateDb((prev) => ({ ...prev, settings: nextSettings }))
                    }
                  />
                )}

                {activeTab === 'profile' && (
                  <ProfileView
                    db={db}
                    currentUser={currentUser}
                    onUpdateStudentProfile={handleUpdateStudent}
                    onUpdateCounselorProfile={handleUpdateCounselor}
                  />
                )}

                {activeTab === 'settings' && currentUser.role === 'admin' && (
                  <SettingsView
                    settings={db.settings}
                    cloudConfig={cloudConfig}
                    onSaveSettings={(nextSettings: AppSettings) =>
                      mutateDb((prev) => ({ ...prev, settings: nextSettings }))
                    }
                    onOpenCloudConfig={() => setShowCloudModal(true)}
                  />
                )}
              </div>
            </main>

            {/* Royal Blue Portal Footer Bar */}
            <footer className="no-print bg-gradient-to-r from-[#073795] via-[#0f52ba] to-[#073795] px-4 pt-3.5 pb-20 text-xs text-blue-50 sm:px-6 lg:pb-3.5">
              <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Globe className="h-3.5 w-3.5 text-blue-200" />
                    <span>{db.settings.appName}</span>
                  </span>
                  {db.counselors[0]?.noHp && (
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Phone className="h-3.5 w-3.5 text-blue-200" />
                      <span>{db.counselors[0].noHp}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-blue-200" />
                    <span>
                      {db.settings.kopLines?.[1]?.text || db.settings.appSubtitle}
                      {db.settings.signCity ? ` · ${db.settings.signCity}` : ''}
                    </span>
                  </span>
                </div>
                <span className="text-[11px] text-blue-100">
                  © {new Date().getFullYear()} {db.settings.appName}. Layanan Bimbingan & Konseling Terpadu.
                </span>
              </div>
            </footer>

            {/* Mobile & Tablet Bottom Quick Navigation Bar */}
            <nav
              aria-label="Navigasi cepat mobile"
              className="no-print fixed right-0 bottom-0 left-0 z-30 flex items-stretch justify-around border-t border-slate-200 bg-white/95 px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(15,23,42,0.08)] backdrop-blur lg:hidden"
            >
              {allowedNavItems.slice(0, 4).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                const shortLabel =
                  item.id === 'dashboard'
                    ? 'Beranda'
                    : item.id === 'counseling'
                    ? 'Konseling'
                    : item.id === 'bk_services'
                    ? 'Layanan'
                    : item.id === 'attendance'
                    ? 'Absensi'
                    : item.id === 'bk_journal'
                    ? 'Jurnal'
                    : item.label.split(' ')[0];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold transition-colors ${
                      active
                        ? 'text-[#0f52ba]'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Icon
                      className={`h-4.5 w-4.5 ${
                        active ? 'text-[#0f52ba]' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{shortLabel}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-semibold text-slate-500 hover:text-slate-800"
              >
                <Menu className="h-4.5 w-4.5 text-slate-400" />
                <span>Menu</span>
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* Global Modals */}
      <GuestbookModal
        isOpen={showGuestbookModal}
        onClose={() => setShowGuestbookModal(false)}
        counselors={db.counselors}
        studentNames={db.students.map((s) => `${s.nama} (${s.kelas})`)}
        onSubmitGuest={handleSubmitGuestbook}
      />

      <DatabaseConfigModal
        isOpen={showCloudModal}
        onClose={() => setShowCloudModal(false)}
        config={cloudConfig}
        onSaveConfig={handleSaveCloudConfig}
        onPushCurrentData={() => pushDatabaseToCloud(dbRef.current, cloudConfig)}
        onPullLatestData={handlePullLatestData}
      />

      {currentUser && (
        <BioPopupModal
          target={bioTarget}
          onClose={() => setBioTarget(null)}
          students={db.students}
          counselors={db.counselors}
          currentUser={currentUser}
          onToggleSekretaris={handleToggleSekretaris}
          onStartChat={handleStartChatFromBio}
          onPrintIndividualReport={(stuId) => {
            setReportStudentId(stuId);
            setInitialChatThreadId(null);
            setInitialReportType('ALL');
            setActiveTab('reports');
          }}
        />
      )}
    </>
  );
}
