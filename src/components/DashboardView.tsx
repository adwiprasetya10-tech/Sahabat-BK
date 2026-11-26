import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Layers,
  Megaphone,
  MessageSquare,
  MoreVertical,
  NotebookPen,
  Printer,
  Send,
  TrendingUp,
  UserCircle,
  Users,
} from 'lucide-react';
import heroBannerImg from '../assets/images/hero_counseling_banner_1795436702199.jpg';
import { BioTarget, SapaBkDatabase, UserAccount } from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import {
  AttendanceTrendCard,
  AttendanceTrendPoint,
  DonutOverviewCard,
  DonutSliceDatum,
} from './DashboardCharts';
import { ResilientImage } from './ResilientImage';

interface DashboardViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount;
  onOpenBio: (target: BioTarget) => void;
  onNavigate: (tab: string) => void;
  onStartChatWithCounselor: (counselorId: string) => void;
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

function formatDateBox(isoDate: string): { day: string; month: string } {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    return {
      day: parts[2].padStart(2, '0'),
      month: SHORT_MONTHS[mIdx] || 'BLN',
    };
  }
  return { day: '--', month: 'BK' };
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
    const mon = SHORT_MONTHS[mIdx] || '';
    return `${Number(parts[2])} ${mon.charAt(0) + mon.slice(1).toLowerCase()}`;
  }
  return isoDate;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  db,
  currentUser,
  onOpenBio,
  onNavigate,
  onStartChatWithCounselor,
}) => {
  const isStaff = currentUser.role === 'admin' || currentUser.role === 'guru_bk';
  const schoolClasses = useMemo(() => getSchoolClasses(db.settings), [db.settings]);

  const scopedClasses = useMemo(() => {
    if (
      currentUser.role === 'guru_bk' &&
      (currentUser.assignedClasses?.length || 0) > 0
    ) {
      return currentUser.assignedClasses!;
    }
    return schoolClasses;
  }, [currentUser.role, currentUser.assignedClasses, schoolClasses]);

  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [announcementIdx, setAnnouncementIdx] = useState<number>(0);

  // Linked entity for avatar, profile completion, and personalized labels
  const linkedStudent = useMemo(
    () =>
      !isStaff && currentUser.linkedId
        ? db.students.find((s) => s.id === currentUser.linkedId)
        : undefined,
    [isStaff, currentUser.linkedId, db.students]
  );

  const linkedCounselor = useMemo(
    () =>
      isStaff && currentUser.linkedId
        ? db.counselors.find((c) => c.id === currentUser.linkedId)
        : undefined,
    [isStaff, currentUser.linkedId, db.counselors]
  );

  // Profile completion calculation from real profile fields
  const profileCompletionPct = useMemo(() => {
    if (linkedStudent) {
      const checks = [
        Boolean(linkedStudent.nama),
        Boolean(linkedStudent.nis),
        Boolean(linkedStudent.nisn),
        Boolean(linkedStudent.kelas),
        Boolean(linkedStudent.email),
        Boolean(linkedStudent.noHp),
        Boolean(linkedStudent.alamat),
        Boolean(linkedStudent.tempat && linkedStudent.tanggalLahir),
        Boolean(linkedStudent.foto),
      ];
      return Math.round((checks.filter(Boolean).length / checks.length) * 100);
    }
    if (linkedCounselor) {
      const checks = [
        Boolean(linkedCounselor.nama),
        Boolean(linkedCounselor.nip),
        Boolean(linkedCounselor.email),
        Boolean(linkedCounselor.noHp),
        Boolean(linkedCounselor.jabatan),
        Boolean(linkedCounselor.pendidikan),
        Boolean(linkedCounselor.foto),
      ];
      return Math.round((checks.filter(Boolean).length / checks.length) * 100);
    }
    const adminChecks = [
      Boolean(currentUser.name),
      Boolean(currentUser.email),
      Boolean(currentUser.username),
      Boolean(currentUser.nipOrNis),
    ];
    return Math.round((adminChecks.filter(Boolean).length / adminChecks.length) * 100);
  }, [linkedStudent, linkedCounselor, currentUser]);

  // Scoped metrics & filters
  const activeFilterClasses = useMemo(() => {
    if (!isStaff) {
      return linkedStudent?.kelas ? [linkedStudent.kelas] : [];
    }
    if (selectedClassFilter !== 'ALL' && scopedClasses.includes(selectedClassFilter)) {
      return [selectedClassFilter];
    }
    return scopedClasses;
  }, [isStaff, linkedStudent?.kelas, selectedClassFilter, scopedClasses]);

  const filteredStudents = useMemo(() => {
    if (!isStaff) return linkedStudent ? [linkedStudent] : [];
    return db.students.filter(
      (s) => s.status === 'Aktif' && activeFilterClasses.includes(s.kelas)
    );
  }, [isStaff, linkedStudent, db.students, activeFilterClasses]);

  const filteredAttendance = useMemo(() => {
    if (!isStaff) {
      return linkedStudent
        ? db.attendance.filter((a) => a.studentId === linkedStudent.id)
        : [];
    }
    return db.attendance.filter((a) => activeFilterClasses.includes(a.kelas));
  }, [isStaff, linkedStudent, db.attendance, activeFilterClasses]);

  const hadirCount = useMemo(
    () => filteredAttendance.filter((a) => a.status === 'H').length,
    [filteredAttendance]
  );

  const attendancePct = useMemo(() => {
    if (filteredAttendance.length === 0) return isStaff ? 0 : 100;
    return Math.round((hadirCount / filteredAttendance.length) * 100);
  }, [filteredAttendance.length, hadirCount, isStaff]);

  const trendPoints: AttendanceTrendPoint[] = useMemo(() => {
    const byDate = new Map<string, { hadir: number; total: number }>();
    filteredAttendance.forEach((a) => {
      const cur = byDate.get(a.date) || { hadir: 0, total: 0 };
      cur.total += 1;
      if (a.status === 'H') cur.hadir += 1;
      byDate.set(a.date, cur);
    });
    return Array.from(byDate.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-10)
      .map(([date, stat]) => ({
        date,
        label: formatShortDate(date),
        pct: stat.total > 0 ? Math.round((stat.hadir / stat.total) * 100) : 0,
        hadir: stat.hadir,
        total: stat.total,
      }));
  }, [filteredAttendance]);

  const filteredChats = useMemo(() => {
    if (!isStaff) {
      return linkedStudent
        ? db.chats.filter((c) => c.studentId === linkedStudent.id)
        : [];
    }
    return db.chats.filter((c) => activeFilterClasses.includes(c.studentClass));
  }, [isStaff, linkedStudent, db.chats, activeFilterClasses]);

  const filteredServices = useMemo(() => {
    const all = db.bkServices || [];
    if (!isStaff) {
      return linkedStudent
        ? all.filter(
            (s) =>
              s.studentIds.includes(linkedStudent.id) ||
              s.kelasList.includes(linkedStudent.kelas)
          )
        : [];
    }
    if (selectedClassFilter === 'ALL') return all;
    return all.filter(
      (s) =>
        s.kelasList.length === 0 || s.kelasList.includes(selectedClassFilter)
    );
  }, [isStaff, db.bkServices, linkedStudent, selectedClassFilter]);

  const filteredJournals = useMemo(() => {
    const all = db.bkJournals || [];
    if (!isStaff) {
      return linkedStudent
        ? all.filter((j) => j.kelas === linkedStudent.kelas)
        : [];
    }
    return all.filter((j) => activeFilterClasses.includes(j.kelas));
  }, [isStaff, db.bkJournals, linkedStudent, activeFilterClasses]);

  const upcomingSessions = useMemo(() => {
    const list = !isStaff && linkedStudent
      ? db.guidanceSessions.filter(
          (g) =>
            g.targetStudentIds.includes(linkedStudent.id) ||
            g.targetClasses.includes(linkedStudent.kelas)
        )
      : db.guidanceSessions;
    return [...list].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  }, [isStaff, linkedStudent, db.guidanceSessions]);

  const nearestSession =
    upcomingSessions.find((s) => s.status !== 'Selesai') || upcomingSessions[0];

  const donutData: DonutSliceDatum[] = useMemo(() => {
    if (!isStaff) {
      return [
        { label: 'Layanan BK', value: filteredServices.length, color: '#0f52ba' },
        { label: 'Konseling Privat', value: filteredChats.length, color: '#10b981' },
        { label: 'Bimbingan Klasikal', value: upcomingSessions.length, color: '#f97316' },
        { label: 'Jurnal Kelas', value: filteredJournals.length, color: '#7c3aed' },
      ];
    }
    return [
      { label: 'Layanan BK', value: filteredServices.length, color: '#0f52ba' },
      { label: 'Konseling Privat', value: filteredChats.length, color: '#10b981' },
      { label: 'Jurnal Guru BK', value: filteredJournals.length, color: '#f97316' },
      { label: 'Bimbingan Klasikal', value: upcomingSessions.length, color: '#7c3aed' },
    ];
  }, [
    isStaff,
    filteredServices.length,
    filteredChats.length,
    filteredJournals.length,
    upcomingSessions.length,
  ]);

  // Carousel announcements built from real recent logs & scheduled BK events
  const announcements = useMemo(() => {
    const items: Array<{ title: string; body: string; meta: string }> = [];
    db.activityLogs.slice(0, 4).forEach((log) => {
      items.push({
        title: `${log.kategori} · ${log.actorName}`,
        body: log.deskripsi,
        meta: new Date(log.timestamp).toLocaleString('id-ID', {
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    });
    if (items.length === 0) {
      items.push({
        title: 'Layanan Sapa BK Aktif',
        body: 'Seluruh data layanan konseling, jurnal, dan kehadiran siswa tersinkron otomatis ke cloud.',
        meta: 'Info Sistem',
      });
    }
    return items;
  }, [db.activityLogs]);

  const safeAnnouncementIdx =
    announcements.length > 0 ? announcementIdx % announcements.length : 0;
  const activeAnnouncement = announcements[safeAnnouncementIdx];

  const userPhoto = linkedStudent?.foto || linkedCounselor?.foto || '';
  const userSubLine1 = linkedStudent
    ? `NIS ${linkedStudent.nis} · NISN ${linkedStudent.nisn}`
    : linkedCounselor
    ? `NIP ${linkedCounselor.nip}`
    : `Username: ${currentUser.username}`;
  const userSubLine2 = linkedStudent
    ? `Kelas ${linkedStudent.kelas} · ${
        linkedStudent.isSekretaris ? 'Sekretaris Kelas' : 'Peserta Didik'
      }`
    : linkedCounselor
    ? `${linkedCounselor.jabatan} (${linkedCounselor.kelasAmpuan.length} kelas)`
    : `${db.settings.appName} · ${currentUser.email}`;

  const heroSubtitle = isStaff
    ? 'Siap mendampingi siswa hari ini? Catat layanan konseling, jurnal kelas, dan pantau kehadiran siswa secara real-time.'
    : currentUser.role === 'sekretaris'
    ? `Siap bertugas untuk kelas ${linkedStudent?.kelas || currentUser.kelas}? Input presensi harian dan akses layanan bimbingan konseling.`
    : 'Butuh ruang cerita, layanan belajar, atau bimbingan karir? Terhubung langsung dengan Guru BK Anda kapan saja.';

  return (
    <div className="space-y-5">
      {/* HERO BANNER matching screenshot reference */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#073795] via-[#0f52ba] to-[#1761dd] text-white shadow-[0_12px_30px_rgba(15,82,186,0.2)]">
        {/* Background generated portrait anchored right */}
        <img
          src={heroBannerImg}
          alt="Ilustrasi Layanan Sapa BK"
          className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-full object-cover object-right opacity-90 md:block lg:w-[66%]"
        />
        {/* Seamless gradient blend from left royal blue into photography */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#073795] via-[#0b45b5]/95 to-[#0b45b5]/20 md:via-[#0b45b5]/80 md:to-transparent" />
        {/* Subtle grid dots overlay */}
        <div
          className="pointer-events-none absolute inset-0 opacity-15"
          style={{
            backgroundImage: 'radial-gradient(#ffffff 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />

        <div className="relative z-10 grid items-center gap-6 px-6 py-6 sm:px-8 sm:py-7 lg:grid-cols-12">
          {/* Left Hero Copy & CTA */}
          <div className="lg:col-span-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[28px] sm:leading-tight">
              Selamat Datang Kembali,
              <br />
              {currentUser.name}!
            </h1>
            <p className="mt-2.5 max-w-md text-xs leading-relaxed text-blue-100 sm:text-sm">
              {heroSubtitle}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onNavigate(isStaff ? 'bk_services' : 'counseling')
                }
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#0a369d] shadow-md transition-colors hover:bg-blue-50 whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {isStaff ? 'Catat Layanan BK' : 'Mulai Konseling Privat'}
                </span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              {isStaff ? (
                <button
                  type="button"
                  onClick={() => onNavigate('bk_journal')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap"
                >
                  <NotebookPen className="h-3.5 w-3.5" />
                  <span>Jurnal Guru BK</span>
                </button>
              ) : currentUser.role === 'sekretaris' ? (
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/30 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition-colors hover:bg-white/20 whitespace-nowrap"
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  <span>Absensi {linkedStudent?.kelas}</span>
                </button>
              ) : null}
            </div>
          </div>

          {/* Right Floating Glass Summary Cards (strictly grounded in live data) */}
          <div className="flex flex-wrap items-end justify-start gap-3 lg:col-span-6 lg:justify-end">
            <button
              type="button"
              onClick={() => onNavigate('guidance')}
              className="w-full max-w-[215px] rounded-2xl border border-white/60 bg-white/95 p-3.5 text-left text-slate-900 shadow-lg backdrop-blur-md transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#0f52ba]">
                  <Clock className="h-4 w-4" />
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  Agenda Terdekat
                </span>
              </div>
              <div className="mt-2 font-mono text-base font-bold text-slate-900 tabular-nums">
                {nearestSession ? nearestSession.waktu : 'Belum Ada'}
              </div>
              <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                {nearestSession
                  ? `${nearestSession.topik}`
                  : 'Jadwalkan bimbingan klasikal'}
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onNavigate(
                  isStaff || currentUser.role === 'sekretaris'
                    ? 'attendance'
                    : 'bk_services'
                )
              }
              className="w-full max-w-[180px] rounded-2xl border border-white/60 bg-white/95 p-3.5 text-left text-slate-900 shadow-lg backdrop-blur-md transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
                <span className="text-[11px] font-semibold text-slate-600">
                  {isStaff ? 'Kehadiran Siswa' : 'Kehadiran Saya'}
                </span>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {attendancePct}%
                </span>
                <svg width="54" height="22" viewBox="0 0 54 22" className="shrink-0">
                  <path
                    d="M2 18 L14 13 L24 15 L36 8 L51 3"
                    fill="none"
                    stroke="#0f52ba"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <p className="mt-0.5 text-[10px] font-medium text-slate-500 tabular-nums">
                {hadirCount} dari {filteredAttendance.length} entri hadir
              </p>
            </button>
          </div>
        </div>
      </section>

      {/* MAIN 2-COLUMN WORKSPACE SPLIT */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* LEFT MAIN COLUMN (8/12) */}
        <div className="space-y-5 xl:col-span-8">
          {/* 4 Pastel Quick-Action Feature Cards matching mockup */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Blue Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-blue-100/90 bg-[#eef4ff] p-4 shadow-[0_2px_10px_rgba(15,82,186,0.04)]">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f52ba] shadow-xs">
                  <Layers className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {isStaff ? 'Layanan BK' : 'Konseling Privat'}
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    {isStaff
                      ? 'Catat 12 layanan individu & klasikal'
                      : 'Chat rahasia dengan Guru BK'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isStaff ? 'bk_services' : 'counseling')}
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#0f52ba] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#0a3d91]"
              >
                <span>{isStaff ? 'Buka Layanan' : 'Mulai Chat'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Mint Green Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-emerald-100/90 bg-[#eafaf1] p-4 shadow-[0_2px_10px_rgba(16,185,129,0.04)]">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600 shadow-xs">
                  {isStaff ? (
                    <NotebookPen className="h-5 w-5" />
                  ) : (
                    <CalendarCheck className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {isStaff
                      ? 'Jurnal Guru BK'
                      : currentUser.role === 'sekretaris'
                      ? 'Absensi Kelas'
                      : 'Layanan BK'}
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    {isStaff
                      ? 'Materi pokok & presensi kelas'
                      : currentUser.role === 'sekretaris'
                      ? 'Input kehadiran harian kelas'
                      : 'Ajukan bimbingan & konseling'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    isStaff
                      ? 'bk_journal'
                      : currentUser.role === 'sekretaris'
                      ? 'attendance'
                      : 'bk_services'
                  )
                }
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#16a34a] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#15803d]"
              >
                <span>
                  {isStaff
                    ? 'Isi Jurnal'
                    : currentUser.role === 'sekretaris'
                    ? 'Input Absen'
                    : 'Ajukan Layanan'}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Lavender Purple Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-violet-100/90 bg-[#f4efff] p-4 shadow-[0_2px_10px_rgba(124,58,237,0.04)]">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-violet-600 shadow-xs">
                  {isStaff ? (
                    <Printer className="h-5 w-5" />
                  ) : (
                    <BookOpen className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {isStaff ? 'Cetak Laporan' : 'Bimbingan'}
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    {isStaff
                      ? 'Laporan resmi & asisten AI'
                      : 'Agenda klasikal & jadwal'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isStaff ? 'reports' : 'guidance')}
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#7c3aed] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#6d28d9]"
              >
                <span>{isStaff ? 'Cetak Laporan' : 'Lihat Jadwal'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Peach Orange Card */}
            <div className="flex flex-col justify-between rounded-2xl border border-orange-100/90 bg-[#fff4e8] p-4 shadow-[0_2px_10px_rgba(249,115,22,0.04)]">
              <div className="flex items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-orange-500 shadow-xs">
                  {isStaff ? (
                    <Users className="h-5 w-5" />
                  ) : (
                    <UserCircle className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    {isStaff ? 'Data Siswa' : 'Profil Saya'}
                  </h3>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                    {isStaff
                      ? 'Kelola rombel & status siswa'
                      : 'Lengkapi biodata & foto'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isStaff ? 'students' : 'profile')}
                className="mt-4 flex w-full items-center justify-between rounded-xl bg-[#f97316] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition-colors hover:bg-[#ea580c]"
              >
                <span>{isStaff ? 'Lihat Siswa' : 'Buka Profil'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* PERFORMANCE OVERVIEW CARD (4 Stat Tiles + Trend Chart + Donut Chart) */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Ringkasan Kinerja & Layanan BK
                </h2>
                <p className="text-xs text-slate-500">
                  {isStaff
                    ? 'Statistik layanan, kehadiran harian, dan jurnal guru BK terpadu'
                    : `Ringkasan keaktifan & layanan kelas ${linkedStudent?.kelas || '-'}`}
                </p>
              </div>

              {isStaff ? (
                <select
                  aria-label="Filter kelas ringkasan kinerja"
                  value={selectedClassFilter}
                  onChange={(e) => setSelectedClassFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-[#f8fafc] px-3 py-1.5 text-xs font-semibold text-slate-700 focus:border-[#0f52ba] focus:outline-none"
                >
                  <option value="ALL">Semua Kelas ({scopedClasses.length})</option>
                  {scopedClasses.map((k) => (
                    <option key={k} value={k}>
                      Kelas {k}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="rounded-xl border border-slate-200 bg-[#f8fafc] px-3 py-1.5 text-xs font-semibold text-slate-700">
                  Kelas {linkedStudent?.kelas || currentUser.kelas || '-'}
                </span>
              )}
            </div>

            {/* 4 Metric Sub-Cards matching screenshot */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200/70 bg-[#fbfcfe] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0f52ba] text-white shadow-xs">
                    <ClipboardCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {filteredServices.length}
                    </div>
                    <div className="truncate text-[11px] font-medium text-slate-500">
                      Layanan BK
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 tabular-nums">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {filteredServices.filter((s) => s.status === 'Selesai').length} selesai
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/70 bg-[#fbfcfe] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#16a34a] text-white shadow-xs">
                    <CalendarCheck className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {attendancePct}%
                    </div>
                    <div className="truncate text-[11px] font-medium text-slate-500">
                      Rata-rata Hadir
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-600 tabular-nums">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {hadirCount} / {filteredAttendance.length} entri
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/70 bg-[#fbfcfe] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#7c3aed] text-white shadow-xs">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {filteredChats.length}/{filteredJournals.length}
                    </div>
                    <div className="truncate text-[11px] font-medium text-slate-500">
                      Konseling / Jurnal
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-violet-600 tabular-nums">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {filteredChats.filter((c) => c.status === 'Aktif').length} sesi aktif
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/70 bg-[#fbfcfe] p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#f97316] text-white shadow-xs">
                    <Users className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-mono text-xl font-bold text-slate-900 tabular-nums">
                      {isStaff ? filteredStudents.length : upcomingSessions.length}
                    </div>
                    <div className="truncate text-[11px] font-medium text-slate-500">
                      {isStaff ? 'Siswa Aktif' : 'Agenda Bimbingan'}
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-orange-600 tabular-nums">
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isStaff
                      ? `${activeFilterClasses.length} kelas terpantau`
                      : `${db.guestbook.length} buku tamu`}
                  </span>
                </div>
              </div>
            </div>

            {/* 2 Charts Grid: Trend Line + Donut Breakdown */}
            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <AttendanceTrendCard
                  trendPoints={trendPoints}
                  title="Tren Kehadiran Harian"
                  subtitle={
                    isStaff && selectedClassFilter !== 'ALL'
                      ? `Grafik persentase hadir Kelas ${selectedClassFilter}`
                      : 'Grafik persentase hadir berdasarkan tanggal tercatat'
                  }
                />
              </div>
              <div className="lg:col-span-5">
                <DonutOverviewCard
                  donutData={donutData}
                  title="Distribusi Layanan BK"
                />
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT RAIL COLUMN (4/12) matching Profile + Upcoming + Announcements */}
        <aside className="space-y-5 xl:col-span-4">
          {/* 1. User Profile Card */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                {isStaff ? 'Profil Pengampu BK' : 'Profil Siswa'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                title="Buka halaman profil"
                aria-label="Buka halaman profil"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3.5">
              <ResilientImage
                src={userPhoto}
                alt={currentUser.name}
                fallbackName={currentUser.name}
                className="h-14 w-14 shrink-0 rounded-full border-2 border-blue-100 object-cover shadow-xs"
              />
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (linkedStudent) {
                      onOpenBio({ kind: 'student', id: linkedStudent.id });
                    } else if (linkedCounselor) {
                      onOpenBio({ kind: 'counselor', id: linkedCounselor.id });
                    } else {
                      onNavigate('profile');
                    }
                  }}
                  className="truncate text-left font-display text-sm font-bold text-slate-900 hover:text-[#0f52ba] hover:underline"
                >
                  {currentUser.name}
                </button>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  {userSubLine1}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-slate-600">
                  {userSubLine2}
                </p>
              </div>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-500">Kelengkapan Profil</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {profileCompletionPct}%
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e8eefb]">
                <div
                  className="h-full rounded-full bg-[#0f52ba] transition-all duration-300"
                  style={{ width: `${profileCompletionPct}%` }}
                />
              </div>
            </div>
          </section>

          {/* 2. Upcoming Guidance Sessions Card */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Agenda Bimbingan
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('guidance')}
                className="text-xs font-semibold text-[#0f52ba] hover:underline whitespace-nowrap"
              >
                Lihat Semua
              </button>
            </div>

            {upcomingSessions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Belum ada agenda bimbingan terjadwal.
              </p>
            ) : (
              <div className="space-y-2.5">
                {upcomingSessions.slice(0, 3).map((g) => {
                  const dateBox = formatDateBox(g.tanggal);
                  const statusColor =
                    g.status === 'Berlangsung'
                      ? 'bg-emerald-50 text-emerald-700'
                      : g.status === 'Selesai'
                      ? 'bg-slate-100 text-slate-600'
                      : 'bg-amber-50 text-amber-700';

                  return (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#fbfcfe] p-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-[#eef4ff] text-[#0f52ba]">
                          <span className="font-mono text-sm font-bold leading-none tabular-nums">
                            {dateBox.day}
                          </span>
                          <span className="mt-0.5 text-[9px] font-bold tracking-wide">
                            {dateBox.month}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-slate-900">
                            {g.topik}
                          </p>
                          <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500 tabular-nums">
                            {g.waktu} · {g.jenis}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-lg px-2 py-1 text-[10px] font-bold whitespace-nowrap ${statusColor}`}
                      >
                        {g.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 3. Announcements / Recent Activity Carousel Card */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Pengumuman & Aktivitas
              </h3>
              <button
                type="button"
                onClick={() =>
                  onNavigate(isStaff ? 'guestbook_activity' : 'bk_services')
                }
                className="text-xs font-semibold text-[#0f52ba] hover:underline whitespace-nowrap"
              >
                Lihat Semua
              </button>
            </div>

            {activeAnnouncement && (
              <div className="rounded-xl border border-slate-100 bg-[#f8faff] p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-[#0f52ba] shadow-2xs">
                    <Megaphone className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-900">
                      {activeAnnouncement.title}
                    </p>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                      {activeAnnouncement.body}
                    </p>
                    <p className="mt-1.5 font-mono text-[10px] text-slate-400">
                      {activeAnnouncement.meta}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {announcements.length > 1 && (
              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setAnnouncementIdx(
                      (prev) => (prev - 1 + announcements.length) % announcements.length
                    )
                  }
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Aktivitas sebelumnya"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {announcements.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setAnnouncementIdx(idx)}
                      aria-label={`Pilih pengumuman ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === safeAnnouncementIdx
                          ? 'w-4 bg-[#0f52ba]'
                          : 'w-2 bg-slate-300 hover:bg-slate-400'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setAnnouncementIdx((prev) => (prev + 1) % announcements.length)
                  }
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Aktivitas berikutnya"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </section>

          {/* 4. Compact Tim Guru BK Shortcut (for instant chat or bio view) */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_14px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between pb-3">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Tim Guru BK Sekolah
              </h3>
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onNavigate('counselors')}
                  className="text-xs font-semibold text-[#0f52ba] hover:underline whitespace-nowrap"
                >
                  Kelola
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {db.counselors.slice(0, 4).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ResilientImage
                      src={c.foto}
                      alt={c.nama}
                      fallbackName={c.nama}
                      className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
                    />
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenBio({ kind: 'counselor', id: c.id })}
                        className="truncate text-left text-xs font-bold text-slate-900 hover:text-[#0f52ba] hover:underline"
                      >
                        {c.nama}
                      </button>
                      <p className="truncate text-[10px] text-slate-500">
                        {c.kelasAmpuan.length > 0
                          ? `Ampuan: ${c.kelasAmpuan.join(', ')}`
                          : c.jabatan}
                      </p>
                    </div>
                  </div>

                  {!isStaff ? (
                    <button
                      type="button"
                      onClick={() => onStartChatWithCounselor(c.id)}
                      className="shrink-0 rounded-lg bg-[#eef4ff] px-2.5 py-1 text-[11px] font-bold text-[#0f52ba] transition-colors hover:bg-blue-100"
                    >
                      Chat
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenBio({ kind: 'counselor', id: c.id })}
                      className="shrink-0 text-[11px] font-semibold text-slate-500 hover:text-[#0f52ba]"
                    >
                      Profil
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
};
