import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  collection,
  doc,
  Firestore,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  createInitialDatabase,
  INITIAL_BK_JOURNALS,
  INITIAL_BK_SERVICES,
  OFFICIAL_COUNSELORS,
  OFFICIAL_COUNSELOR_USERS,
} from '../data/seedData';
import { splitTempatTanggalLahir } from '../utils/birthDateUtils';
import {
  ActivityLog,
  AppSettings,
  AttendanceRecord,
  BkJournalEntry,
  BkServiceRecord,
  ChatThread,
  CloudConfig,
  Counselor,
  GuestbookEntry,
  GuidanceSession,
  SapaBkDatabase,
  Student,
  StudentPerwalianData,
  UserAccount,
} from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import { VALID_PAPER_SIZES } from '../utils/paperUtils';
import {
  resolvePrintVisibility,
  resolveSignatureLayout,
  sanitizeLegacySignatureSettings,
} from '../utils/signatureUtils';
import {
  getFirebaseServices,
  getProvisionedFirebaseConfig,
  handleFirestoreError,
  OperationType,
  testFirebaseConnection,
} from './firebaseClient';

let firestoreWriteQueue: Promise<unknown> = Promise.resolve();
let inFlightFirestoreWrites = 0;
const snapshotStateUpdaters = new Set<(nextDb: SapaBkDatabase) => void>();

function enqueueFirestoreWrite<T>(task: () => Promise<T>): Promise<T> {
  inFlightFirestoreWrites++;
  const run = firestoreWriteQueue.then(task, task);
  firestoreWriteQueue = run.catch(() => undefined);
  return run.finally(() => {
    inFlightFirestoreWrites = Math.max(0, inFlightFirestoreWrites - 1);
  });
}

function normalizeDatabase(raw: SapaBkDatabase): SapaBkDatabase {
  const normalizedGuidance: GuidanceSession[] = Array.isArray(raw.guidanceSessions)
    ? raw.guidanceSessions.map((g) => ({
        id: sanitizeDocId(String(g.id || `guid-${Date.now()}`)),
        tanggal: String(g.tanggal || new Date().toISOString().slice(0, 10)).slice(0, 32),
        waktu: String(g.waktu ?? '').slice(0, 64),
        jenis: g.jenis || 'Bimbingan Klasikal',
        topik: String(g.topik || 'Agenda Bimbingan').slice(0, 500),
        deskripsi: String(g.deskripsi ?? '').slice(0, 5000),
        lokasi: String(g.lokasi ?? '').slice(0, 160),
        counselorId: String(g.counselorId ?? '').slice(0, 128),
        counselorName: String(g.counselorName ?? '').slice(0, 160),
        targetClasses: Array.isArray(g.targetClasses)
          ? g.targetClasses.slice(0, 100).map((c) => String(c).slice(0, 32))
          : [],
        targetStudentIds: Array.isArray(g.targetStudentIds)
          ? g.targetStudentIds.slice(0, 1000).map((id) => String(id).slice(0, 128))
          : [],
        status: g.status || 'Terjadwal',
        ...(g.scopeMode ? { scopeMode: g.scopeMode } : {}),
      }))
    : [];

  const normalizedServices: BkServiceRecord[] = (
    Array.isArray(raw.bkServices) ? raw.bkServices : INITIAL_BK_SERVICES
  ).map((s) => ({
    id: sanitizeDocId(String(s.id || `svc-${Date.now()}`)),
    tanggal: String(s.tanggal || new Date().toISOString().slice(0, 10)).slice(0, 32),
    jenisLayanan: String(s.jenisLayanan || 'Layanan Informasi').slice(0, 100) as BkServiceRecord['jenisLayanan'],
    bidangLayanan: s.bidangLayanan || 'Pribadi',
    topik: String(s.topik || 'Layanan BK').slice(0, 500),
    counselorId: String(s.counselorId ?? '').slice(0, 128),
    counselorName: String(s.counselorName ?? '').slice(0, 160),
    studentIds: Array.isArray(s.studentIds)
      ? s.studentIds.slice(0, 1000).map((id) => String(id).slice(0, 128))
      : [],
    studentNames: Array.isArray(s.studentNames)
      ? s.studentNames.slice(0, 1000).map((n) => String(n).slice(0, 160))
      : [],
    kelasList: Array.isArray(s.kelasList)
      ? s.kelasList.slice(0, 100).map((k) => String(k).slice(0, 32))
      : [],
    uraianPermasalahan: String(s.uraianPermasalahan ?? '').slice(0, 5000),
    tindakanHasil: String(s.tindakanHasil ?? '').slice(0, 5000),
    tindakLanjut: String(s.tindakLanjut ?? '').slice(0, 5000),
    lokasi: String(s.lokasi ?? '').slice(0, 160),
    status: s.status || 'Terjadwal',
    ...(s.submittedByRole ? { submittedByRole: s.submittedByRole } : {}),
    ...(s.scopeMode ? { scopeMode: s.scopeMode } : {}),
  }));

  const normalizedJournals: BkJournalEntry[] = (
    Array.isArray(raw.bkJournals) ? raw.bkJournals : INITIAL_BK_JOURNALS
  ).map((j) => {
    const entries = Array.isArray(j.attendanceEntries)
      ? j.attendanceEntries.slice(0, 120).map((e) => ({
          studentId: String(e.studentId ?? '').slice(0, 128),
          nis: String(e.nis ?? '').slice(0, 40),
          studentName: String(e.studentName ?? '').slice(0, 160),
          status: (['H', 'S', 'I', 'A', 'D'].includes(e.status) ? e.status : 'H') as BkJournalEntry['attendanceEntries'][number]['status'],
          keterangan: String(e.keterangan ?? '').slice(0, 300),
        }))
      : [];
    const summary = entries.reduce(
      (acc, cur) => {
        acc[cur.status]++;
        acc.total++;
        return acc;
      },
      { H: 0, S: 0, I: 0, A: 0, D: 0, total: 0 }
    );
    return {
      id: sanitizeDocId(String(j.id || `jrn-${Date.now()}`)),
      tanggal: String(j.tanggal || new Date().toISOString().slice(0, 10)).slice(0, 32),
      jamKe: String(j.jamKe || '1 - 2').slice(0, 40),
      kelas: String(j.kelas || 'X-1').slice(0, 32),
      mapel: String(j.mapel || 'BK').slice(0, 80),
      materiPokok: String(j.materiPokok || 'Materi Layanan BK').slice(0, 500),
      kegiatanKelas: String(j.kegiatanKelas ?? '').slice(0, 5000),
      counselorId: String(j.counselorId ?? '').slice(0, 128),
      counselorName: String(j.counselorName ?? '').slice(0, 160),
      attendanceEntries: entries,
      summary: j.summary && typeof j.summary.total === 'number' ? summary : summary,
      createdBy: String(j.createdBy ?? '').slice(0, 160),
      updatedAt: String(j.updatedAt || new Date().toISOString()).slice(0, 64),
    };
  });

  const rawSettings = raw.settings;
  const normalizedSettings: AppSettings = rawSettings
    ? sanitizeLegacySignatureSettings({
        ...rawSettings,
        appName: String(rawSettings.appName || 'Sapa BK').slice(0, 200),
        appSubtitle: String(rawSettings.appSubtitle ?? '').slice(0, 500),
        appLogoUrl: String(rawSettings.appLogoUrl ?? '').slice(0, 900000),
        kopLogoLeft: String(rawSettings.kopLogoLeft ?? '').slice(0, 900000),
        kopLogoRight: String(rawSettings.kopLogoRight ?? '').slice(0, 900000),
        kopLines: Array.isArray(rawSettings.kopLines)
          ? rawSettings.kopLines.slice(0, 12)
          : [],
        signCity: String(rawSettings.signCity ?? '').slice(0, 160),
        signDate: String(rawSettings.signDate ?? '').slice(0, 160),
        reportDateMode: rawSettings.reportDateMode === 'manual' ? 'manual' : 'auto',
        signLeftTitle: String(rawSettings.signLeftTitle ?? '').slice(0, 500),
        signLeftName: String(rawSettings.signLeftName ?? '').slice(0, 240),
        signLeftNip: String(rawSettings.signLeftNip ?? '').slice(0, 160),
        signRightTitle: String(rawSettings.signRightTitle ?? '').slice(0, 500),
        signRightName: String(rawSettings.signRightName ?? '').slice(0, 240),
        signRightNip: String(rawSettings.signRightNip ?? '').slice(0, 160),
        printOrientation: rawSettings.printOrientation === 'landscape' ? 'landscape' : 'portrait',
        printPaperSize:
          rawSettings.printPaperSize && VALID_PAPER_SIZES.includes(rawSettings.printPaperSize)
            ? rawSettings.printPaperSize
            : 'A4',
        printVisibility: resolvePrintVisibility(rawSettings),
        ...(rawSettings.printReportDefaults && typeof rawSettings.printReportDefaults === 'object'
          ? { printReportDefaults: rawSettings.printReportDefaults }
          : {}),
        classes: getSchoolClasses(rawSettings).slice(0, 100),
        ...(typeof rawSettings.schoolLat === 'string' && rawSettings.schoolLat.trim()
          ? { schoolLat: rawSettings.schoolLat.trim().slice(0, 32) }
          : {}),
        ...(typeof rawSettings.schoolLng === 'string' && rawSettings.schoolLng.trim()
          ? { schoolLng: rawSettings.schoolLng.trim().slice(0, 32) }
          : {}),
        signatureLayout: resolveSignatureLayout(rawSettings),
      })
    : raw.settings;

const PERWALIAN_KEYS: Array<keyof StudentPerwalianData> = [
  'namaPanggilan',
  'nik',
  'agama',
  'mediaSosial',
  'rtRw',
  'kelurahan',
  'kecamatan',
  'kabupatenKota',
  'kodePos',
  'alamatDomisili',
  'statusTempatTinggal',
  'koordinatLat',
  'koordinatLng',
  'googleMapsUrl',
  'jarakTempuhKm',
  'waktuTempuhMenit',
  'modaTransportasi',
  'namaAyah',
  'statusAyah',
  'noHpAyah',
  'pendidikanAyah',
  'pekerjaanAyah',
  'penghasilanAyah',
  'namaIbu',
  'statusIbu',
  'noHpIbu',
  'pendidikanIbu',
  'pekerjaanIbu',
  'penghasilanIbu',
  'namaWali',
  'hubunganWali',
  'noHpWali',
  'alamatWali',
  'namaKontakDarurat',
  'noHpKontakDarurat',
  'anakKe',
  'jumlahSaudara',
  'kepemilikanRumah',
  'penerimaBantuan',
  'jenisBantuan',
  'nomorKartuBantuan',
  'kendalaEkonomi',
  'golonganDarah',
  'tinggiBadanCm',
  'beratBadanKg',
  'riwayatPenyakit',
  'riwayatAlergi',
  'alatBantuKhusus',
  'kondisiPsikologis',
  'kerentananSosial',
  'asalSekolah',
  'mapelDisukai',
  'mapelSulit',
  'gayaBelajar',
  'hobiBakat',
  'prestasi',
  'ekstrakurikuler',
  'citaCitaRencana',
  'aktivitasLuarSekolah',
  'aksesGawaiInternet',
];

function normalizePerwalianData(
  raw?: StudentPerwalianData
): StudentPerwalianData | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const cleaned: StudentPerwalianData = {};
  let hasValue = false;
  for (const key of PERWALIAN_KEYS) {
    const val = raw[key];
    if (typeof val === 'string') {
      const trimmed = val.trim().slice(0, 600);
      if (trimmed) {
        cleaned[key] = trimmed;
        hasValue = true;
      }
    }
  }
  return hasValue ? cleaned : undefined;
}

  const normalizedStudents: Student[] = Array.isArray(raw.students)
    ? raw.students.map((s) => {
        const cleanPerwalian = normalizePerwalianData(s.perwalian);
        const birth = splitTempatTanggalLahir(s.tempat, s.tanggalLahir);
        const next: Student = {
          ...s,
          tempat: birth.tempat.slice(0, 120),
          tanggalLahir: birth.tanggalLahir.slice(0, 30),
          foto: String(s.foto ?? '').slice(0, 250000),
          alamat: String(s.alamat ?? '').slice(0, 300),
          noHp: String(s.noHp ?? '').slice(0, 40),
          email: String(s.email ?? '').slice(0, 160),
        };
        if (cleanPerwalian) {
          next.perwalian = cleanPerwalian;
        } else {
          delete next.perwalian;
        }
        return next;
      })
    : [];

  const normalizedCounselors: Counselor[] = Array.isArray(raw.counselors)
    ? raw.counselors.map((c) => {
        const cleanTtd =
          typeof c.ttdUrl === 'string' ? c.ttdUrl.trim().slice(0, 250000) : '';
        const next: Counselor = {
          ...c,
          foto: String(c.foto ?? '').slice(0, 250000),
        };
        if (cleanTtd) {
          next.ttdUrl = cleanTtd;
        } else {
          delete next.ttdUrl;
        }
        return next;
      })
    : [];

  return {
    ...raw,
    students: normalizedStudents,
    counselors: normalizedCounselors,
    guidanceSessions: normalizedGuidance,
    bkServices: normalizedServices,
    bkJournals: normalizedJournals,
    settings: normalizedSettings,
  };
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
}

export function sanitizeDocId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return (cleaned || `doc_${Date.now()}`).slice(0, 128);
}

const LEGACY_DUMMY_USER_IDS = new Set(['usr-admin-1', 'usr-admin-2']);
const LEGACY_DUMMY_COUNSELOR_IDS = new Set([
  'bk-1',
  'bk-2',
  'bk-3',
  'bk-4',
  'bk-5',
  'bk-6',
  'bk-7',
]);
const LEGACY_DUMMY_THREAD_IDS = new Set([
  'thread-1',
  'thread-2',
  'thread-3',
  'thread-4',
  'thread-5',
  'thread-6',
]);
const LEGACY_DUMMY_GUIDANCE_IDS = new Set([
  'guid-1',
  'guid-2',
  'guid-3',
  'guid-4',
  'guid-5',
]);
const LEGACY_DUMMY_SERVICE_IDS = new Set([
  'svc-1',
  'svc-2',
  'svc-3',
  'svc-4',
  'svc-5',
  'svc-6',
  'svc-7',
  'svc-8',
  'svc-9',
  'svc-10',
  'svc-11',
  'svc-12',
]);
const LEGACY_DUMMY_JOURNAL_IDS = new Set(['jrn-1', 'jrn-2']);
const LEGACY_DUMMY_GUESTBOOK_IDS = new Set(['gb-1', 'gb-2', 'gb-3', 'gb-4', 'gb-5']);
const LEGACY_DUMMY_LOG_IDS = new Set(['act-1', 'act-2', 'act-3', 'act-4', 'act-5']);

function isLegacyDummyStudent(s: Student): boolean {
  return (
    s.email.toLowerCase().endsWith('@siswa.sapabk.sch.id') &&
    s.id.startsWith('stu-')
  );
}

function isLegacyDummyCounselor(c: Counselor): boolean {
  return (
    LEGACY_DUMMY_COUNSELOR_IDS.has(c.id) &&
    c.email.toLowerCase().endsWith('@sapabk.sch.id')
  );
}

function isLegacyDummyUser(u: UserAccount): boolean {
  if (LEGACY_DUMMY_USER_IDS.has(u.id)) return true;
  if (u.role === 'admin' && (u.username === 'admin' || u.username === 'operator.bk') && u.email.endsWith('@sapabk.sch.id')) {
    return true;
  }
  if (u.email.toLowerCase().endsWith('@siswa.sapabk.sch.id')) return true;
  if (u.linkedId && LEGACY_DUMMY_COUNSELOR_IDS.has(u.linkedId) && u.email.toLowerCase().endsWith('@sapabk.sch.id')) {
    return true;
  }
  return false;
}

export function hasLegacyDummyRecords(db: SapaBkDatabase): boolean {
  return (
    db.users.some(isLegacyDummyUser) ||
    db.students.some(isLegacyDummyStudent) ||
    db.counselors.some(isLegacyDummyCounselor)
  );
}

export function purgeLegacyDummyRecords(db: SapaBkDatabase): SapaBkDatabase {
  const removedStudentIds = new Set(
    db.students.filter(isLegacyDummyStudent).map((s) => s.id)
  );
  return {
    ...db,
    users: db.users.filter((u) => !isLegacyDummyUser(u)),
    students: db.students.filter((s) => !isLegacyDummyStudent(s)),
    counselors: db.counselors.filter((c) => !isLegacyDummyCounselor(c)),
    chats: db.chats.filter((t) => !LEGACY_DUMMY_THREAD_IDS.has(t.id)),
    attendance: db.attendance.filter((a) => !removedStudentIds.has(a.studentId)),
    guidanceSessions: db.guidanceSessions.filter(
      (g) => !LEGACY_DUMMY_GUIDANCE_IDS.has(g.id)
    ),
    bkServices: (db.bkServices || []).filter(
      (s) => !LEGACY_DUMMY_SERVICE_IDS.has(s.id)
    ),
    bkJournals: (db.bkJournals || []).filter(
      (j) => !LEGACY_DUMMY_JOURNAL_IDS.has(j.id)
    ),
    guestbook: db.guestbook.filter((g) => !LEGACY_DUMMY_GUESTBOOK_IDS.has(g.id)),
    activityLogs: db.activityLogs.filter((l) => !LEGACY_DUMMY_LOG_IDS.has(l.id)),
    settings: db.settings ? sanitizeLegacySignatureSettings(db.settings) : db.settings,
    lastUpdatedAt: new Date().toISOString(),
  };
}

const DB_STORAGE_KEY = 'sapa_bk_database_v1';
const CONFIG_STORAGE_KEY = 'sapa_bk_cloud_config_v1';
const OFFICIAL_COUNSELOR_CLOUD_KEY = 'sapa_bk_official_counselors_v2_synced';
const BROADCAST_CHANNEL_NAME = 'sapa-bk-realtime-sync';

export function mergeOfficialCounselorsIfNeeded(
  db: SapaBkDatabase,
  opts?: { markCloudSynced?: boolean; force?: boolean }
): {
  db: SapaBkDatabase;
  changed: boolean;
} {
  if (!opts?.force) {
    try {
      if (localStorage.getItem(OFFICIAL_COUNSELOR_CLOUD_KEY) === '1') {
        return { db, changed: false };
      }
    } catch {
      // ignore storage access issues
    }
  }

  let changed = false;
  const nextCounselors = [...db.counselors];
  const counselorByNip = new Map<string, Counselor>();
  nextCounselors.forEach((c) => {
    if (c.nip) counselorByNip.set(c.nip, c);
  });

  OFFICIAL_COUNSELORS.forEach((oc) => {
    if (!counselorByNip.has(oc.nip)) {
      nextCounselors.push(oc);
      counselorByNip.set(oc.nip, oc);
      changed = true;
    }
  });

  const existingUserIds = new Set(db.users.map((u) => u.id));
  const existingUsernames = new Set(db.users.map((u) => u.username.toLowerCase()));
  const existingLinkedIds = new Set(
    db.users.map((u) => u.linkedId).filter(Boolean) as string[]
  );
  const existingNips = new Set(db.users.map((u) => u.nipOrNis).filter(Boolean));
  const nextUsers = [...db.users];

  OFFICIAL_COUNSELOR_USERS.forEach((ou) => {
    const matchedCounselor = counselorByNip.get(ou.nipOrNis);
    const linkedId = matchedCounselor?.id || ou.linkedId;
    const assignedClasses = matchedCounselor?.kelasAmpuan || ou.assignedClasses || [];

    const alreadyHasUser =
      existingUserIds.has(ou.id) ||
      existingUsernames.has(ou.username.toLowerCase()) ||
      existingNips.has(ou.nipOrNis) ||
      (linkedId ? existingLinkedIds.has(linkedId) : false);

    if (!alreadyHasUser) {
      const userRecord: UserAccount = {
        ...ou,
        id: linkedId ? `usr-${linkedId}` : ou.id,
        linkedId,
        assignedClasses,
      };
      nextUsers.push(userRecord);
      existingUserIds.add(userRecord.id);
      existingUsernames.add(userRecord.username.toLowerCase());
      if (userRecord.nipOrNis) existingNips.add(userRecord.nipOrNis);
      if (linkedId) existingLinkedIds.add(linkedId);
      changed = true;
    }
  });

  if (opts?.markCloudSynced) {
    try {
      localStorage.setItem(OFFICIAL_COUNSELOR_CLOUD_KEY, '1');
    } catch {
      // ignore storage access issues
    }
  }

  if (!changed) {
    return { db, changed: false };
  }

  return {
    changed: true,
    db: {
      ...db,
      counselors: nextCounselors,
      users: nextUsers,
      lastUpdatedAt: new Date().toISOString(),
    },
  };
}

export function markOfficialCounselorsCloudSynced(): void {
  try {
    localStorage.setItem(OFFICIAL_COUNSELOR_CLOUD_KEY, '1');
  } catch {
    // ignore storage access issues
  }
}

export function getDefaultCloudConfig(): CloudConfig {
  const envSupabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
  const envSupabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
  const envFirebase = import.meta.env.VITE_FIREBASE_CONFIG || '';
  const provisionedFirebase = getProvisionedFirebaseConfig();
  const provisionedJson = provisionedFirebase
    ? JSON.stringify(provisionedFirebase, null, 2)
    : envFirebase;

  let provider: CloudConfig['provider'] = 'local';
  if (provisionedJson) {
    provider = 'firebase';
  } else if (envSupabaseUrl && envSupabaseKey) {
    provider = 'supabase';
  }

  return {
    provider,
    supabaseUrl: envSupabaseUrl,
    supabaseAnonKey: envSupabaseKey,
    firebaseConfigJson: provisionedJson,
  };
}

export function loadCloudConfig(): CloudConfig {
  const defaults = getDefaultCloudConfig();
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CloudConfig>;

    // Upgrade old local default automatically once Firebase is provisioned
    if (
      defaults.provider === 'firebase' &&
      (!parsed.provider || (parsed.provider === 'local' && !parsed.firebaseConfigJson))
    ) {
      const upgraded: CloudConfig = {
        ...defaults,
        supabaseUrl: parsed.supabaseUrl ?? defaults.supabaseUrl,
        supabaseAnonKey: parsed.supabaseAnonKey ?? defaults.supabaseAnonKey,
      };
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(upgraded));
      return upgraded;
    }

    return {
      provider: parsed.provider || defaults.provider,
      supabaseUrl: parsed.supabaseUrl ?? defaults.supabaseUrl,
      supabaseAnonKey: parsed.supabaseAnonKey ?? defaults.supabaseAnonKey,
      firebaseConfigJson:
        parsed.firebaseConfigJson && parsed.firebaseConfigJson.trim()
          ? parsed.firebaseConfigJson
          : defaults.firebaseConfigJson,
    };
  } catch {
    return defaults;
  }
}

export function saveCloudConfig(config: CloudConfig): void {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function loadLocalDatabase(): SapaBkDatabase {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (!raw) {
      const seed = createInitialDatabase();
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as SapaBkDatabase;
    if (!parsed || typeof parsed !== 'object' || !parsed.settings) {
      const seed = createInitialDatabase();
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const normalized = normalizeDatabase({
      ...createInitialDatabase(),
      ...parsed,
    });
    const merged = mergeOfficialCounselorsIfNeeded(normalized);
    if (merged.changed) {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(merged.db));
    }
    return merged.db;
  } catch {
    const seed = createInitialDatabase();
    return seed;
  }
}

export function saveLocalDatabase(db: SapaBkDatabase): void {
  localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
}

let cachedSupabaseUrl = '';
let cachedSupabaseKey = '';
let cachedSupabaseClient: SupabaseClient | null = null;

function getSupabaseClient(url: string, anonKey: string): SupabaseClient | null {
  if (!url.trim() || !anonKey.trim()) return null;
  if (
    cachedSupabaseClient &&
    cachedSupabaseUrl === url.trim() &&
    cachedSupabaseKey === anonKey.trim()
  ) {
    return cachedSupabaseClient;
  }
  cachedSupabaseUrl = url.trim();
  cachedSupabaseKey = anonKey.trim();
  cachedSupabaseClient = createClient(cachedSupabaseUrl, cachedSupabaseKey, {
    auth: { persistSession: false },
  });
  return cachedSupabaseClient;
}

const FIRESTORE_COLLECTIONS = [
  'counselors',
  'students',
  'users',
  'chats',
  'attendance',
  'guidance_sessions',
  'bk_services',
  'bk_journals',
  'guestbook',
  'activity_logs',
] as const;

type CollectionKey = (typeof FIRESTORE_COLLECTIONS)[number];

interface BatchOp {
  type: 'set' | 'delete';
  collectionName: string;
  docId: string;
  data?: Record<string, unknown>;
}

async function commitBatchedOps(
  firestore: Firestore,
  ops: BatchOp[],
  configJson?: string
): Promise<void> {
  const CHUNK_SIZE = 380;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(firestore);
    for (const op of chunk) {
      const ref = doc(firestore, op.collectionName, op.docId);
      if (op.type === 'set' && op.data) {
        batch.set(ref, stripUndefinedDeep(op.data));
      } else {
        batch.delete(ref);
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        chunk[0] ? `${chunk[0].collectionName}/${chunk[0].docId} (${chunk[0].type}, ${chunk.length} ops)` : 'batch',
        configJson
      );
    }
  }
}

function buildAllOpsFromDatabase(db: SapaBkDatabase): BatchOp[] {
  const ops: BatchOp[] = [];
  const pushList = (collectionName: string, items: Array<{ id: string }>) => {
    items.forEach((item) => {
      const id = sanitizeDocId(item.id);
      ops.push({
        type: 'set',
        collectionName,
        docId: id,
        data: { ...item, id } as unknown as Record<string, unknown>,
      });
    });
  };

  pushList('counselors', db.counselors);
  pushList('students', db.students);
  pushList('users', db.users);
  pushList('chats', db.chats);
  pushList('attendance', db.attendance);
  pushList('guidance_sessions', db.guidanceSessions);
  pushList('bk_services', db.bkServices || []);
  pushList('bk_journals', db.bkJournals || []);
  pushList('guestbook', db.guestbook);
  pushList('activity_logs', db.activityLogs.slice(0, 200));

  ops.push({
    type: 'set',
    collectionName: 'app_settings',
    docId: 'main',
    data: db.settings as unknown as Record<string, unknown>,
  });

  return ops;
}

function diffCollectionOps<T extends { id: string }>(
  collectionName: string,
  prevList: T[],
  nextList: T[]
): BatchOp[] {
  const ops: BatchOp[] = [];
  const prevMap = new Map<string, string>();
  prevList.forEach((item) => {
    const id = sanitizeDocId(item.id);
    prevMap.set(id, JSON.stringify(stripUndefinedDeep({ ...item, id })));
  });

  const nextIds = new Set<string>();
  nextList.forEach((item) => {
    const id = sanitizeDocId(item.id);
    nextIds.add(id);
    const cleaned = stripUndefinedDeep({ ...item, id });
    const serialized = JSON.stringify(cleaned);
    if (prevMap.get(id) !== serialized) {
      ops.push({
        type: 'set',
        collectionName,
        docId: id,
        data: cleaned as unknown as Record<string, unknown>,
      });
    }
  });

  prevList.forEach((item) => {
    const id = sanitizeDocId(item.id);
    if (!nextIds.has(id)) {
      ops.push({
        type: 'delete',
        collectionName,
        docId: id,
      });
    }
  });

  return ops;
}

async function readFullDatabaseFromFirestore(
  firestore: Firestore,
  configJson?: string
): Promise<SapaBkDatabase | null> {
  const settingsRef = doc(firestore, 'app_settings', 'main');
  let settingsSnap;
  try {
    settingsSnap = await getDoc(settingsRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'app_settings/main', configJson);
  }

  const readCol = async <T>(colName: CollectionKey): Promise<T[]> => {
    try {
      const snap = await getDocs(query(collection(firestore, colName), limit(5000)));
      return snap.docs.map((d) => d.data() as T);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colName, configJson);
    }
  };

  const [
    counselors,
    students,
    users,
    chats,
    attendance,
    guidanceSessions,
    bkServices,
    bkJournals,
    guestbook,
    activityLogs,
  ] = await Promise.all([
    readCol<Counselor>('counselors'),
    readCol<Student>('students'),
    readCol<UserAccount>('users'),
    readCol<ChatThread>('chats'),
    readCol<AttendanceRecord>('attendance'),
    readCol<GuidanceSession>('guidance_sessions'),
    readCol<BkServiceRecord>('bk_services'),
    readCol<BkJournalEntry>('bk_journals'),
    readCol<GuestbookEntry>('guestbook'),
    readCol<ActivityLog>('activity_logs'),
  ]);

  if (!settingsSnap.exists() && students.length === 0 && counselors.length === 0) {
    return null;
  }

  const base = loadLocalDatabase();
  const settings = settingsSnap.exists()
    ? (settingsSnap.data() as AppSettings)
    : base.settings;

  const sortedLogs = [...activityLogs].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const sortedGuestbook = [...guestbook].sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp)
  );
  const sortedChats = [...chats].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );

  return normalizeDatabase({
    counselors,
    students,
    users,
    chats: sortedChats,
    attendance,
    guidanceSessions,
    bkServices,
    bkJournals,
    guestbook: sortedGuestbook,
    activityLogs: sortedLogs,
    settings,
    lastUpdatedAt: new Date().toISOString(),
  });
}

let seedInFlight: Promise<void> | null = null;

async function ensureFirestoreSeeded(
  firestore: Firestore,
  seedDb: SapaBkDatabase,
  configJson?: string
): Promise<void> {
  if (seedInFlight) {
    return seedInFlight;
  }
  seedInFlight = (async () => {
    try {
      const ops = buildAllOpsFromDatabase(seedDb);
      await commitBatchedOps(firestore, ops, configJson);
    } finally {
      seedInFlight = null;
    }
  })();
  return seedInFlight;
}

export async function testCloudConnection(
  config: CloudConfig
): Promise<{ ok: boolean; message: string }> {
  if (config.provider === 'local') {
    return {
      ok: true,
      message: 'Mode Lokal Real-Time aktif (Sinkronisasi instan antar tab & penyimpanan browser).',
    };
  }

  if (config.provider === 'supabase') {
    try {
      const client = getSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
      if (!client) {
        return { ok: false, message: 'SUPABASE_URL dan SUPABASE_ANON_KEY wajib diisi.' };
      }
      const { error } = await client
        .from('sapa_bk_state')
        .select('id, updated_at')
        .limit(1);
      if (error) {
        return {
          ok: false,
          message: `Terhubung ke Supabase, namun tabel sapa_bk_state belum siap: ${error.message}. Jalankan SQL Schema di bawah terlebih dahulu.`,
        };
      }
      return {
        ok: true,
        message: 'Koneksi Supabase PostgreSQL & Realtime berhasil diverifikasi.',
      };
    } catch (err) {
      return {
        ok: false,
        message: `Gagal menghubungkan ke Supabase: ${err instanceof Error ? err.message : 'Kesalahan jaringan'}`,
      };
    }
  }

  if (config.provider === 'firebase') {
    return testFirebaseConnection(config.firebaseConfigJson);
  }

  return { ok: false, message: 'Provider tidak dikenali.' };
}

export async function pushDatabaseToCloud(
  db: SapaBkDatabase,
  config: CloudConfig,
  prevDb?: SapaBkDatabase
): Promise<{ ok: boolean; error?: string }> {
  const normalizedDb = normalizeDatabase(db);
  saveLocalDatabase(normalizedDb);
  snapshotStateUpdaters.forEach((fn) => fn(normalizedDb));

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.postMessage({ type: 'DB_UPDATE', payload: normalizedDb });
      bc.close();
    } catch {
      // Ignore broadcast channel errors in restricted contexts
    }
  }

  if (config.provider === 'supabase' && config.supabaseUrl && config.supabaseAnonKey) {
    try {
      const client = getSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
      if (client) {
        const { error } = await client.from('sapa_bk_state').upsert({
          id: 'main',
          payload: normalizedDb,
          updated_at: normalizedDb.lastUpdatedAt,
        });
        if (error) return { ok: false, error: error.message };
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Supabase write error' };
    }
  } else if (config.provider === 'firebase') {
    const services = getFirebaseServices(config.firebaseConfigJson);
    if (!services) {
      return { ok: false, error: 'Konfigurasi Firebase belum valid.' };
    }
    try {
      await enqueueFirestoreWrite(async () => {
        const { firestore } = services;
        if (!prevDb) {
          const ops = buildAllOpsFromDatabase(normalizedDb);
          await commitBatchedOps(firestore, ops, config.firebaseConfigJson);
        } else {
          const prevNormalized = normalizeDatabase(prevDb);
          const ops: BatchOp[] = [
            ...diffCollectionOps('counselors', prevNormalized.counselors, normalizedDb.counselors),
            ...diffCollectionOps('students', prevNormalized.students, normalizedDb.students),
            ...diffCollectionOps('users', prevNormalized.users, normalizedDb.users),
            ...diffCollectionOps('chats', prevNormalized.chats, normalizedDb.chats),
            ...diffCollectionOps('attendance', prevNormalized.attendance, normalizedDb.attendance),
            ...diffCollectionOps(
              'guidance_sessions',
              prevNormalized.guidanceSessions,
              normalizedDb.guidanceSessions
            ),
            ...diffCollectionOps(
              'bk_services',
              prevNormalized.bkServices || [],
              normalizedDb.bkServices || []
            ),
            ...diffCollectionOps(
              'bk_journals',
              prevNormalized.bkJournals || [],
              normalizedDb.bkJournals || []
            ),
            ...diffCollectionOps('guestbook', prevNormalized.guestbook, normalizedDb.guestbook),
            ...diffCollectionOps(
              'activity_logs',
              prevNormalized.activityLogs.slice(0, 200),
              normalizedDb.activityLogs.slice(0, 200)
            ),
          ];

          const prevSettings = JSON.stringify(stripUndefinedDeep(prevNormalized.settings));
          const nextSettings = JSON.stringify(stripUndefinedDeep(normalizedDb.settings));
          if (prevSettings !== nextSettings) {
            ops.push({
              type: 'set',
              collectionName: 'app_settings',
              docId: 'main',
              data: normalizedDb.settings as unknown as Record<string, unknown>,
            });
          }

          if (ops.length > 0) {
            await commitBatchedOps(firestore, ops, config.firebaseConfigJson);
          }
        }
      });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Firebase write error' };
    }
  }

  return { ok: true };
}

export async function pullDatabaseFromCloud(
  config: CloudConfig
): Promise<SapaBkDatabase | null> {
  if (config.provider === 'supabase' && config.supabaseUrl && config.supabaseAnonKey) {
    try {
      const client = getSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
      if (!client) return null;
      const { data, error } = await client
        .from('sapa_bk_state')
        .select('payload')
        .eq('id', 'main')
        .maybeSingle();
      if (!error && data?.payload) {
        const remoteDb = normalizeDatabase(data.payload as SapaBkDatabase);
        saveLocalDatabase(remoteDb);
        return remoteDb;
      }
    } catch {
      return null;
    }
  } else if (config.provider === 'firebase') {
    const services = getFirebaseServices(config.firebaseConfigJson);
    if (!services) return null;

    // Startup connection validation required by Firestore skill
    void testFirebaseConnection(config.firebaseConfigJson);

    const existingRemote = await readFullDatabaseFromFirestore(
      services.firestore,
      config.firebaseConfigJson
    );
    if (existingRemote) {
      const { db: mergedRemote, changed } = mergeOfficialCounselorsIfNeeded(existingRemote);
      saveLocalDatabase(mergedRemote);
      if (changed) {
        const pushRes = await pushDatabaseToCloud(mergedRemote, config, existingRemote);
        if (pushRes.ok) {
          markOfficialCounselorsCloudSynced();
        }
      } else {
        markOfficialCounselorsCloudSynced();
      }
      return mergedRemote;
    }

    // Empty newly provisioned Firestore: seed initial database automatically
    const seedDb = loadLocalDatabase();
    await ensureFirestoreSeeded(
      services.firestore,
      seedDb,
      config.firebaseConfigJson
    );
    markOfficialCounselorsCloudSynced();
    return seedDb;
  }
  return null;
}

export function subscribeRealtimeSync(
  config: CloudConfig,
  onRemoteUpdate: (db: SapaBkDatabase) => void
): () => void {
  const cleanups: Array<() => void> = [];

  // 1. Local BroadcastChannel + storage listener (instant multi-tab sync)
  if (typeof BroadcastChannel !== 'undefined') {
    const bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bc.onmessage = (event) => {
      if (event.data?.type === 'DB_UPDATE' && event.data?.payload) {
        const normalized = normalizeDatabase(event.data.payload as SapaBkDatabase);
        saveLocalDatabase(normalized);
        onRemoteUpdate(normalized);
      }
    };
    cleanups.push(() => bc.close());
  }

  const onStorage = (e: StorageEvent) => {
    if (e.key === DB_STORAGE_KEY && e.newValue) {
      try {
        const parsed = normalizeDatabase(JSON.parse(e.newValue) as SapaBkDatabase);
        onRemoteUpdate(parsed);
      } catch {
        // ignore invalid json
      }
    }
  };
  window.addEventListener('storage', onStorage);
  cleanups.push(() => window.removeEventListener('storage', onStorage));

  // 2. Supabase Realtime listener
  if (config.provider === 'supabase' && config.supabaseUrl && config.supabaseAnonKey) {
    try {
      const client = getSupabaseClient(config.supabaseUrl, config.supabaseAnonKey);
      if (client) {
        const channel = client
          .channel('sapa-bk-state-realtime')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'sapa_bk_state',
              filter: 'id=eq.main',
            },
            (payload) => {
              const nextPayload = (payload.new as { payload?: SapaBkDatabase } | null)?.payload;
              if (nextPayload && Array.isArray(nextPayload.students)) {
                const normalized = normalizeDatabase(nextPayload);
                saveLocalDatabase(normalized);
                onRemoteUpdate(normalized);
              }
            }
          )
          .subscribe();
        cleanups.push(() => {
          void client.removeChannel(channel);
        });
      }
    } catch {
      // fallback gracefully
    }
  }

  // 3. Firebase Firestore multi-collection real-time onSnapshot listeners
  if (config.provider === 'firebase') {
    const services = getFirebaseServices(config.firebaseConfigJson);
    if (services) {
      const { firestore } = services;
      let snapshotState: SapaBkDatabase = loadLocalDatabase();
      let flushTimer: number | null = null;
      let bootTimer: number | null = null;
      let active = true;
      let initialBootSettled = false;
      const receivedCollections = new Set<string>();

      const updateSnapshotRef = (nextDb: SapaBkDatabase) => {
        snapshotState = nextDb;
      };
      snapshotStateUpdaters.add(updateSnapshotRef);
      cleanups.push(() => {
        snapshotStateUpdaters.delete(updateSnapshotRef);
      });

      const coreCollections: CollectionKey[] = ['counselors', 'students', 'users'];

      const scheduleFlush = () => {
        if (!active) return;
        const allCoreReady =
          (initialBootSettled && receivedCollections.has('app_settings')) ||
          (coreCollections.every((k) => receivedCollections.has(k)) &&
            receivedCollections.has('app_settings'));

        if (!allCoreReady) return;
        if (inFlightFirestoreWrites > 0) return;

        if (flushTimer !== null) {
          window.clearTimeout(flushTimer);
        }
        flushTimer = window.setTimeout(() => {
          flushTimer = null;
          if (!active || inFlightFirestoreWrites > 0) return;
          const normalized = normalizeDatabase(snapshotState);
          const { db: mergedSnapshot } = mergeOfficialCounselorsIfNeeded(normalized);
          saveLocalDatabase(mergedSnapshot);
          onRemoteUpdate(mergedSnapshot);
        }, 60);
      };

      bootTimer = window.setTimeout(() => {
        initialBootSettled = true;
        if (receivedCollections.size > 0 && receivedCollections.has('app_settings')) {
          scheduleFlush();
        }
      }, 1600);

      const attachCollection = <T>(
        colName: CollectionKey,
        applyDocs: (docs: T[]) => void,
        allowEmptyAfterSync = false
      ) => {
        let hadNonEmptyServerSnapshot = false;
        const unsub = onSnapshot(
          query(collection(firestore, colName), limit(5000)),
          (snap) => {
            receivedCollections.add(colName);
            if (inFlightFirestoreWrites > 0 && snap.metadata.hasPendingWrites) {
              return;
            }
            if (snap.empty) {
              if (
                allowEmptyAfterSync &&
                !snap.metadata.fromCache &&
                (hadNonEmptyServerSnapshot || initialBootSettled)
              ) {
                applyDocs([]);
                scheduleFlush();
              }
              return;
            }
            if (!snap.metadata.fromCache) {
              hadNonEmptyServerSnapshot = true;
            }
            const docs = snap.docs.map((d) => d.data() as T);
            applyDocs(docs);
            scheduleFlush();
          },
          (error) => {
            handleFirestoreError(
              error,
              OperationType.LIST,
              colName,
              config.firebaseConfigJson
            );
          }
        );
        cleanups.push(unsub);
      };

      attachCollection<Counselor>(
        'counselors',
        (docs) => {
          snapshotState = { ...snapshotState, counselors: docs };
        },
        true
      );
      attachCollection<Student>(
        'students',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            students: [...docs].sort((a, b) =>
              a.kelas === b.kelas
                ? a.noAbsen - b.noAbsen
                : a.kelas.localeCompare(b.kelas)
            ),
          };
        },
        true
      );
      attachCollection<UserAccount>(
        'users',
        (docs) => {
          snapshotState = { ...snapshotState, users: docs };
        },
        true
      );
      attachCollection<ChatThread>(
        'chats',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            chats: [...docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
          };
        },
        true
      );
      attachCollection<AttendanceRecord>(
        'attendance',
        (docs) => {
          snapshotState = { ...snapshotState, attendance: docs };
        },
        true
      );
      attachCollection<GuidanceSession>(
        'guidance_sessions',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            guidanceSessions: [...docs].sort((a, b) =>
              b.tanggal.localeCompare(a.tanggal)
            ),
          };
        },
        true
      );
      attachCollection<BkServiceRecord>(
        'bk_services',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            bkServices: [...docs].sort((a, b) =>
              b.tanggal.localeCompare(a.tanggal)
            ),
          };
        },
        true
      );
      attachCollection<BkJournalEntry>(
        'bk_journals',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            bkJournals: [...docs].sort((a, b) =>
              b.tanggal.localeCompare(a.tanggal)
            ),
          };
        },
        true
      );
      attachCollection<GuestbookEntry>(
        'guestbook',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            guestbook: [...docs].sort((a, b) =>
              b.timestamp.localeCompare(a.timestamp)
            ),
          };
        },
        true
      );
      attachCollection<ActivityLog>(
        'activity_logs',
        (docs) => {
          snapshotState = {
            ...snapshotState,
            activityLogs: [...docs].sort((a, b) =>
              b.timestamp.localeCompare(a.timestamp)
            ),
          };
        },
        true
      );

      const unsubSettings = onSnapshot(
        doc(firestore, 'app_settings', 'main'),
        (snap) => {
          receivedCollections.add('app_settings');
          if (inFlightFirestoreWrites > 0 && snap.metadata.hasPendingWrites) {
            return;
          }
          if (snap.exists()) {
            snapshotState = {
              ...snapshotState,
              settings: snap.data() as AppSettings,
            };
            scheduleFlush();
          }
        },
        (error) => {
          handleFirestoreError(
            error,
            OperationType.GET,
            'app_settings/main',
            config.firebaseConfigJson
          );
        }
      );
      cleanups.push(unsubSettings);

      cleanups.push(() => {
        active = false;
        if (flushTimer !== null) {
          window.clearTimeout(flushTimer);
        }
        if (bootTimer !== null) {
          window.clearTimeout(bootTimer);
        }
      });
    }
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

export { setDoc };
