import { ALL_CLASSES } from '../data/seedData.ts';
import type {
  AttendanceCode,
  AttendanceRecord,
  BkJournalEntry,
  BkServiceField,
  BkServiceRecord,
  ChatThread,
  Counselor,
  GuestbookEntry,
  GuidanceSession,
  SapaBkDatabase,
  Student,
} from '../types.ts';
import type {
  AttendanceTrendPoint,
  ClassBarDatum,
  DonutSliceDatum,
} from '../components/DashboardCharts.tsx';

export interface PublicDistItem {
  label: string;
  count: number;
  pct: number;
}

export interface PublicClassRow {
  kelas: string;
  activeStudents: number;
  maleCount: number;
  femaleCount: number;
  attendancePct: number;
  perwalianPct: number;
  aidCount: number;
}

export interface PublicAgendaItem {
  id: string;
  tanggal: string;
  waktu: string;
  jenis: string;
  topik: string;
  targetClasses: string[];
  counselorName: string;
  status: string;
}

export interface PublicCounselorItem {
  id: string;
  nama: string;
  jabatan: string;
  foto: string;
  kelasAmpuan: string[];
  nip: string;
  pendidikan: string;
  email: string;
  noHp: string;
  totalSiswaAmpu: number;
  totalLayananBk: number;
  totalBimbingan: number;
  totalJurnal: number;
}

export interface PublicStatsSnapshot {
  scopeClass: string;
  totalActiveStudents: number;
  totalAllStudents: number;
  maleCount: number;
  femaleCount: number;
  perwalianAvgPct: number;
  perwalianFilledStudents: number;
  attendancePct: number;
  attendanceCounts: Record<AttendanceCode, number>;
  attendanceTotalRecords: number;
  trendPoints: AttendanceTrendPoint[];
  livingStatusDist: PublicDistItem[];
  transportDist: PublicDistItem[];
  avgDistanceKm: number | null;
  avgTravelMinutes: number | null;
  distanceMeasuredCount: number;
  housingDist: PublicDistItem[];
  aidStatus: {
    ya: number;
    tidak: number;
    belumDiisi: number;
  };
  aidTypesDist: PublicDistItem[];
  economicConstraintCount: number;
  bloodTypeDist: PublicDistItem[];
  healthSummary: {
    chronicHistoryCount: number;
    allergyCount: number;
    specialAidCount: number;
    psychosocialSupportCount: number;
    socialVulnerabilityCount: number;
  };
  learningStyleDist: PublicDistItem[];
  postGradPlanDist: PublicDistItem[];
  serviceFieldSlices: DonutSliceDatum[];
  totalBkServices: number;
  totalGuidanceSessions: number;
  totalJournals: number;
  totalCounselingThreads: number;
  totalGuestbookEntries: number;
}

export interface PublicDisplayStats {
  hasData: boolean;
  lastUpdatedAt: string;
  schoolMeta: {
    appName: string;
    appSubtitle: string;
    appLogoUrl: string;
    institutionLine: string;
    signCity: string;
  };
  availableClasses: string[];
  overall: PublicStatsSnapshot;
  byClass: Record<string, PublicStatsSnapshot>;
  classComparison: ClassBarDatum[];
  classTableRows: PublicClassRow[];
  upcomingAgenda: PublicAgendaItem[];
  counselorsDirectory: PublicCounselorItem[];
}

const SHORT_MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MEI',
  'JUN',
  'JUL',
  'AGU',
  'SEP',
  'OKT',
  'NOV',
  'DES',
];

function formatShortDate(isoDate: string): string {
  const parts = String(isoDate || '').split('-');
  if (parts.length === 3) {
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    const mon = SHORT_MONTHS[mIdx] || '';
    return `${Number(parts[2])} ${mon.charAt(0) + mon.slice(1).toLowerCase()}`;
  }
  return isoDate || '-';
}

function isSubstantiveText(val?: string): boolean {
  const clean = (val || '').trim();
  if (!clean) return false;
  const lower = clean.toLowerCase();
  if (
    lower === '-' ||
    lower === 'tidak' ||
    lower === 'tidak ada' ||
    lower === 'nihil' ||
    lower === 'normal' ||
    lower === 'sehat' ||
    lower === 'baik' ||
    lower === 'belum ada' ||
    lower === 'belum diketahui'
  ) {
    return false;
  }
  return true;
}

function computeStudentPerwalianPct(stu: Student): number {
  const p = stu.perwalian || {};
  const vals = [
    stu.nama,
    p.namaPanggilan,
    stu.nis,
    stu.nisn,
    p.nik,
    stu.tempat,
    stu.tanggalLahir,
    stu.jenisKelamin,
    p.agama,
    stu.noHp,
    stu.email,
    p.alamatDomisili,
    p.statusTempatTinggal,
    p.modaTransportasi,
    p.jarakTempuhKm,
    p.namaAyah,
    p.namaIbu,
    p.kepemilikanRumah,
    p.penerimaBantuan,
    p.golonganDarah,
    p.gayaBelajar,
    p.citaCitaRencana,
  ];
  const filled = vals.filter((v) => {
    const c = String(v || '').trim();
    return c.length > 0 && c !== '-';
  }).length;
  return Math.round((filled / vals.length) * 100);
}

function toDistList(
  counts: Map<string, number>,
  totalBase: number,
  maxItems = 8
): PublicDistItem[] {
  const denom = Math.max(1, totalBase);
  return Array.from(counts.entries())
    .filter(([, c]) => c > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxItems)
    .map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / denom) * 100),
    }));
}

function classifyPostGradGoal(raw?: string): string {
  const lower = (raw || '').trim().toLowerCase();
  if (!lower || lower === '-') return 'Belum Diisi';
  if (/(kuliah|universitas|kampus|sarjana|s1|d3|d4|politeknik|kedokteran|teknik|pendidikan|hukum|ekonomi|informatika)/.test(lower)) {
    return 'Kuliah / Pendidikan Tinggi';
  }
  if (/(tni|polri|akmil|akpol|ipdn|stan|stis|kedinasan|taruna|abdi negara)/.test(lower)) {
    return 'Kedinasan / TNI / Polri';
  }
  if (/(wirausaha|usaha|bisnis|entrepreneur|dagang|kuliner|toko)/.test(lower)) {
    return 'Wirausaha / Bisnis';
  }
  if (/(kerja|bekerja|karyawan|industri|pabrik|kantor)/.test(lower)) {
    return 'Langsung Bekerja';
  }
  return 'Minat Khusus Lainnya';
}

function buildSnapshot(
  scopeClass: string,
  students: Student[],
  attendance: AttendanceRecord[],
  bkServices: BkServiceRecord[],
  guidanceSessions: GuidanceSession[],
  bkJournals: BkJournalEntry[],
  chats: ChatThread[],
  guestbookCount: number
): PublicStatsSnapshot {
  const activeStudents = students.filter((s) => s.status === 'Aktif');
  const pool = activeStudents.length > 0 ? activeStudents : students;

  const maleCount = pool.filter((s) => s.jenisKelamin === 'L').length;
  const femaleCount = pool.filter((s) => s.jenisKelamin === 'P').length;

  let perwalianSum = 0;
  let perwalianFilledStudents = 0;
  pool.forEach((s) => {
    const pct = computeStudentPerwalianPct(s);
    perwalianSum += pct;
    if (s.perwalian && Object.values(s.perwalian).some((v) => String(v || '').trim().length > 0)) {
      perwalianFilledStudents += 1;
    }
  });
  const perwalianAvgPct = pool.length > 0 ? Math.round(perwalianSum / pool.length) : 0;

  const attCounts: Record<AttendanceCode, number> = { H: 0, S: 0, I: 0, A: 0, D: 0 };
  const byDate = new Map<string, { hadir: number; total: number }>();
  attendance.forEach((a) => {
    if (a.status in attCounts) {
      attCounts[a.status] += 1;
    }
    const cur = byDate.get(a.date) || { hadir: 0, total: 0 };
    cur.total += 1;
    if (a.status === 'H') cur.hadir += 1;
    byDate.set(a.date, cur);
  });

  const attTotal = attendance.length;
  const attendancePct =
    attTotal > 0 ? Math.round((attCounts.H / attTotal) * 100) : 0;

  const trendPoints: AttendanceTrendPoint[] = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-10)
    .map(([date, stat]) => ({
      date,
      label: formatShortDate(date),
      pct: stat.total > 0 ? Math.round((stat.hadir / stat.total) * 100) : 0,
      hadir: stat.hadir,
      total: stat.total,
    }));

  const livingMap = new Map<string, number>();
  const transportMap = new Map<string, number>();
  const housingMap = new Map<string, number>();
  const aidTypesMap = new Map<string, number>();
  const bloodMap = new Map<string, number>();
  const learningMap = new Map<string, number>();
  const goalMap = new Map<string, number>();

  let distSum = 0;
  let distCount = 0;
  let timeSum = 0;
  let timeCount = 0;

  let aidYa = 0;
  let aidTidak = 0;
  let aidBelum = 0;
  let economicConstraintCount = 0;

  let chronicHistoryCount = 0;
  let allergyCount = 0;
  let specialAidCount = 0;
  let psychosocialSupportCount = 0;
  let socialVulnerabilityCount = 0;

  pool.forEach((stu) => {
    const p = stu.perwalian || {};

    const living = (p.statusTempatTinggal || '').trim() || 'Belum diisi';
    livingMap.set(living, (livingMap.get(living) || 0) + 1);

    const transport = (p.modaTransportasi || '').trim() || 'Belum diisi';
    transportMap.set(transport, (transportMap.get(transport) || 0) + 1);

    const distNum = Number.parseFloat(String(p.jarakTempuhKm || '').replace(',', '.'));
    if (Number.isFinite(distNum) && distNum >= 0 && distNum <= 250) {
      distSum += distNum;
      distCount += 1;
    }
    const timeNum = Number.parseFloat(String(p.waktuTempuhMenit || '').replace(',', '.'));
    if (Number.isFinite(timeNum) && timeNum >= 0 && timeNum <= 300) {
      timeSum += timeNum;
      timeCount += 1;
    }

    const housing = (p.kepemilikanRumah || '').trim() || 'Belum diisi';
    housingMap.set(housing, (housingMap.get(housing) || 0) + 1);

    if (p.penerimaBantuan === 'Ya') {
      aidYa += 1;
      const jenis = (p.jenisBantuan || '').trim();
      if (jenis && jenis !== 'Tidak Ada') {
        aidTypesMap.set(jenis, (aidTypesMap.get(jenis) || 0) + 1);
      } else {
        aidTypesMap.set('Bantuan Lainnya', (aidTypesMap.get('Bantuan Lainnya') || 0) + 1);
      }
    } else if (p.penerimaBantuan === 'Tidak') {
      aidTidak += 1;
    } else {
      aidBelum += 1;
    }

    if (isSubstantiveText(p.kendalaEkonomi)) {
      economicConstraintCount += 1;
    }

    const blood = (p.golonganDarah || '').trim() || 'Belum diketahui';
    bloodMap.set(blood, (bloodMap.get(blood) || 0) + 1);

    if (isSubstantiveText(p.riwayatPenyakit)) chronicHistoryCount += 1;
    if (isSubstantiveText(p.riwayatAlergi)) allergyCount += 1;
    if (isSubstantiveText(p.alatBantuKhusus)) specialAidCount += 1;
    if (isSubstantiveText(p.kondisiPsikologis)) psychosocialSupportCount += 1;
    if (isSubstantiveText(p.kerentananSosial)) socialVulnerabilityCount += 1;

    const learning = (p.gayaBelajar || '').trim() || 'Belum diisi';
    learningMap.set(learning, (learningMap.get(learning) || 0) + 1);

    const goal = classifyPostGradGoal(p.citaCitaRencana);
    goalMap.set(goal, (goalMap.get(goal) || 0) + 1);
  });

  const fieldCount: Record<BkServiceField, number> = {
    Pribadi: 0,
    Sosial: 0,
    Belajar: 0,
    Karir: 0,
  };
  bkServices.forEach((svc) => {
    if (svc.bidangLayanan in fieldCount) {
      fieldCount[svc.bidangLayanan] += 1;
    }
  });

  const serviceFieldSlices: DonutSliceDatum[] = [
    { label: 'Pribadi', value: fieldCount.Pribadi, color: '#6366f1' },
    { label: 'Sosial', value: fieldCount.Sosial, color: '#38bdf8' },
    { label: 'Belajar', value: fieldCount.Belajar, color: '#fbbf24' },
    { label: 'Karir', value: fieldCount.Karir, color: '#fb7185' },
  ];

  const totalN = pool.length;

  return {
    scopeClass,
    totalActiveStudents: activeStudents.length,
    totalAllStudents: students.length,
    maleCount,
    femaleCount,
    perwalianAvgPct,
    perwalianFilledStudents,
    attendancePct,
    attendanceCounts: attCounts,
    attendanceTotalRecords: attTotal,
    trendPoints,
    livingStatusDist: toDistList(livingMap, totalN, 6),
    transportDist: toDistList(transportMap, totalN, 7),
    avgDistanceKm: distCount > 0 ? Number((distSum / distCount).toFixed(1)) : null,
    avgTravelMinutes: timeCount > 0 ? Math.round(timeSum / timeCount) : null,
    distanceMeasuredCount: distCount,
    housingDist: toDistList(housingMap, totalN, 6),
    aidStatus: {
      ya: aidYa,
      tidak: aidTidak,
      belumDiisi: aidBelum,
    },
    aidTypesDist: toDistList(aidTypesMap, Math.max(1, aidYa), 8),
    economicConstraintCount,
    bloodTypeDist: toDistList(bloodMap, totalN, 6),
    healthSummary: {
      chronicHistoryCount,
      allergyCount,
      specialAidCount,
      psychosocialSupportCount,
      socialVulnerabilityCount,
    },
    learningStyleDist: toDistList(learningMap, totalN, 6),
    postGradPlanDist: toDistList(goalMap, totalN, 6),
    serviceFieldSlices,
    totalBkServices: bkServices.length,
    totalGuidanceSessions: guidanceSessions.length,
    totalJournals: bkJournals.length,
    totalCounselingThreads: chats.length,
    totalGuestbookEntries: guestbookCount,
  };
}

export function buildPublicDisplayStats(
  rawDb: Partial<SapaBkDatabase> | null | undefined
): PublicDisplayStats {
  const students: Student[] = Array.isArray(rawDb?.students) ? rawDb.students : [];
  const counselors: Counselor[] = Array.isArray(rawDb?.counselors) ? rawDb.counselors : [];
  const attendance: AttendanceRecord[] = Array.isArray(rawDb?.attendance) ? rawDb.attendance : [];
  const bkServices: BkServiceRecord[] = Array.isArray(rawDb?.bkServices) ? rawDb.bkServices : [];
  const guidanceSessions: GuidanceSession[] = Array.isArray(rawDb?.guidanceSessions)
    ? rawDb.guidanceSessions
    : [];
  const bkJournals: BkJournalEntry[] = Array.isArray(rawDb?.bkJournals) ? rawDb.bkJournals : [];
  const chats: ChatThread[] = Array.isArray(rawDb?.chats) ? rawDb.chats : [];
  const guestbook: GuestbookEntry[] = Array.isArray(rawDb?.guestbook) ? rawDb.guestbook : [];

  const settings = rawDb?.settings;
  const configuredClasses =
    Array.isArray(settings?.classes) && settings.classes.length > 0
      ? settings.classes
      : [...ALL_CLASSES];

  const extraClasses = Array.from(
    new Set(students.map((s) => s.kelas).filter((k) => k && !configuredClasses.includes(k)))
  );
  const availableClasses = [...configuredClasses, ...extraClasses];

  const overall = buildSnapshot(
    'ALL',
    students,
    attendance,
    bkServices,
    guidanceSessions,
    bkJournals,
    chats,
    guestbook.length
  );

  const byClass: Record<string, PublicStatsSnapshot> = {};
  const classComparison: ClassBarDatum[] = [];
  const classTableRows: PublicClassRow[] = [];

  for (const kelas of availableClasses) {
    const clsStudents = students.filter((s) => s.kelas === kelas);
    const clsAttendance = attendance.filter((a) => a.kelas === kelas);
    const clsServices = bkServices.filter(
      (sv) => sv.kelasList.length === 0 || sv.kelasList.includes(kelas)
    );
    const clsGuidance = guidanceSessions.filter(
      (g) => g.targetClasses.length === 0 || g.targetClasses.includes(kelas)
    );
    const clsJournals = bkJournals.filter((j) => j.kelas === kelas);
    const clsChats = chats.filter((c) => c.studentClass === kelas);

    const snap = buildSnapshot(
      kelas,
      clsStudents,
      clsAttendance,
      clsServices,
      clsGuidance,
      clsJournals,
      clsChats,
      guestbook.length
    );
    byClass[kelas] = snap;

    classComparison.push({
      kelas,
      activeStudents: snap.totalActiveStudents,
      attendancePct: snap.attendancePct,
    });

    classTableRows.push({
      kelas,
      activeStudents: snap.totalActiveStudents,
      maleCount: snap.maleCount,
      femaleCount: snap.femaleCount,
      attendancePct: snap.attendancePct,
      perwalianPct: snap.perwalianAvgPct,
      aidCount: snap.aidStatus.ya,
    });
  }

  // Only include non-personal, classical/group public schedules (exclude Panggilan Siswa to preserve privacy)
  const upcomingAgenda: PublicAgendaItem[] = guidanceSessions
    .filter((g) => g.jenis !== 'Panggilan Siswa')
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal))
    .slice(0, 6)
    .map((g) => ({
      id: g.id,
      tanggal: g.tanggal,
      waktu: g.waktu,
      jenis: g.jenis,
      topik: g.topik,
      targetClasses: g.targetClasses,
      counselorName: g.counselorName,
      status: g.status,
    }));

  const counselorsDirectory: PublicCounselorItem[] = counselors
    .filter((c) => c.status === 'Aktif')
    .map((c) => {
      const kelasAmpuan = Array.isArray(c.kelasAmpuan) ? c.kelasAmpuan : [];
      const totalSiswaAmpu =
        kelasAmpuan.length > 0
          ? students.filter(
              (s) => s.status === 'Aktif' && kelasAmpuan.includes(s.kelas)
            ).length
          : students.filter((s) => s.status === 'Aktif').length;
      const totalLayananBk = bkServices.filter(
        (s) => s.counselorId === c.id || s.counselorName === c.nama
      ).length;
      const totalBimbingan = guidanceSessions.filter(
        (g) => g.counselorId === c.id || g.counselorName === c.nama
      ).length;
      const totalJurnal = bkJournals.filter(
        (j) => j.counselorId === c.id || j.counselorName === c.nama
      ).length;

      return {
        id: c.id,
        nama: c.nama,
        jabatan: c.jabatan || 'Guru Bimbingan & Konseling',
        foto: c.foto || '',
        kelasAmpuan,
        nip: c.nip || '-',
        pendidikan: c.pendidikan || '-',
        email: c.email || '-',
        noHp: c.noHp || '-',
        totalSiswaAmpu,
        totalLayananBk,
        totalBimbingan,
        totalJurnal,
      };
    });

  const kopSecondLine = settings?.kopLines?.[1]?.text?.trim() || '';
  const kopThirdLine = settings?.kopLines?.[2]?.text?.trim() || '';

  return {
    hasData: students.length > 0 || attendance.length > 0 || bkServices.length > 0,
    lastUpdatedAt: rawDb?.lastUpdatedAt || new Date().toISOString(),
    schoolMeta: {
      appName: settings?.appName || 'Sapa BK',
      appSubtitle: settings?.appSubtitle || 'Sistem Bimbingan & Konseling Sekolah',
      appLogoUrl: settings?.appLogoUrl || '',
      institutionLine: kopSecondLine || kopThirdLine || settings?.appSubtitle || '',
      signCity: settings?.signCity || '',
    },
    availableClasses,
    overall,
    byClass,
    classComparison,
    classTableRows,
    upcomingAgenda,
    counselorsDirectory,
  };
}
