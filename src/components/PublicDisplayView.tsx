import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  animate,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react';
import {
  Activity,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  Compass,
  GraduationCap,
  HeartPulse,
  Home,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppSettings,
  SapaBkDatabase,
  UserAccount,
} from '../types';
import { fetchPublicDisplayStats } from '../services/apiClient';
import {
  buildPublicDisplayStats,
  PublicCounselorItem,
  PublicDisplayStats,
  PublicDistItem,
  PublicStatsSnapshot,
} from '../utils/publicStatsUtils';
import {
  AttendanceTrendCard,
  BarActivityCard,
  DonutOverviewCard,
} from './DashboardCharts';
import { ResilientImage } from './ResilientImage';

interface PublicDisplayViewProps {
  db: SapaBkDatabase;
  currentUser: UserAccount | null;
  onClose: () => void;
  onOpenGuestbook: () => void;
}

const DIST_BAR_GRADIENTS = [
  'linear-gradient(90deg, #8b5cf6 0%, #6366f1 100%)',
  'linear-gradient(90deg, #38bdf8 0%, #2563eb 100%)',
  'linear-gradient(90deg, #fb7185 0%, #e11d48 100%)',
  'linear-gradient(90deg, #fbbf24 0%, #f97316 100%)',
  'linear-gradient(90deg, #34d399 0%, #059669 100%)',
  'linear-gradient(90deg, #e879f9 0%, #9333ea 100%)',
  'linear-gradient(90deg, #22d3ee 0%, #0284c7 100%)',
];

const MEDALLION_GRADIENTS = [
  'bg-gradient-to-br from-rose-400 to-pink-600',
  'bg-gradient-to-br from-violet-500 to-indigo-600',
  'bg-gradient-to-br from-sky-400 to-blue-600',
  'bg-gradient-to-br from-amber-400 to-orange-500',
  'bg-gradient-to-br from-emerald-400 to-teal-600',
];

const BLOOD_TILE_STYLES = [
  'border-rose-100 bg-rose-50/70 text-rose-700',
  'border-sky-100 bg-sky-50/70 text-sky-700',
  'border-violet-100 bg-violet-50/70 text-violet-700',
  'border-amber-100 bg-amber-50/70 text-amber-700',
  'border-emerald-100 bg-emerald-50/70 text-emerald-700',
];

const CLASS_DOT_COLORS = [
  '#7c3aed',
  '#2563eb',
  '#e11d48',
  '#f97316',
  '#059669',
  '#0891b2',
];

const AnimatedNumber: React.FC<{
  value: number;
  decimals?: number;
  suffix?: string;
}> = ({ value, decimals = 0, suffix = '' }) => {
  const shouldReduceMotion = useReducedMotion();
  const [displayValue, setDisplayValue] = useState<number>(value);
  const prevValueRef = useRef<number>(0);

  useEffect(() => {
    if (shouldReduceMotion) {
      prevValueRef.current = value;
      setDisplayValue(value);
      return;
    }
    const from = prevValueRef.current;
    const controls = animate(from, value, {
      duration: 0.7,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplayValue(latest),
    });
    prevValueRef.current = value;
    return () => controls.stop();
  }, [value, shouldReduceMotion]);

  const formatted =
    decimals > 0
      ? displayValue.toFixed(decimals)
      : Math.round(displayValue).toString();

  return <>{`${formatted}${suffix}`}</>;
};

const DistributionBarList: React.FC<{
  items: PublicDistItem[];
  emptyMessage: string;
}> = ({ items, emptyMessage }) => {
  const shouldReduceMotion = useReducedMotion();
  if (items.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-slate-400">{emptyMessage}</p>
    );
  }
  return (
    <div className="space-y-3">
      {items.map((item, idx) => {
        const barGradient = DIST_BAR_GRADIENTS[idx % DIST_BAR_GRADIENTS.length];
        return (
          <div key={item.label} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-700">
                {item.label}
              </span>
              <span className="shrink-0 font-mono font-semibold text-slate-900 tabular-nums">
                <AnimatedNumber value={item.count} />{' '}
                <span className="text-[11px] font-normal text-slate-500">
                  (<AnimatedNumber value={item.pct} suffix="%" />)
                </span>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <motion.div
                className="relative h-full overflow-hidden rounded-full"
                initial={shouldReduceMotion ? false : { width: '0%', opacity: 0.8 }}
                animate={
                  shouldReduceMotion
                    ? { width: `${Math.max(4, item.pct)}%`, opacity: 1 }
                    : {
                        width: [
                          `${Math.max(4, Math.round(item.pct * 0.85))}%`,
                          `${Math.max(4, item.pct)}%`,
                          `${Math.max(4, Math.round(item.pct * 0.85))}%`,
                        ],
                        opacity: 1,
                      }
                }
                transition={{
                  duration: 2.5,
                  delay: (idx % 6) * 0.18,
                  repeat: shouldReduceMotion ? 0 : Infinity,
                  ease: 'easeInOut',
                }}
                style={{
                  background: barGradient,
                }}
              >
                {!shouldReduceMotion && (
                  <motion.div
                    aria-hidden="true"
                    animate={{ x: ['-100%', '220%'] }}
                    transition={{
                      duration: 2.4,
                      delay: (idx % 6) * 0.25,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                  />
                )}
              </motion.div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const PublicDisplayView: React.FC<PublicDisplayViewProps> = ({
  db,
  currentUser,
  onClose,
  onOpenGuestbook,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smoothScrollProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 28,
    restDelta: 0.001,
  });
  const [selectedClass, setSelectedClass] = useState<string>('ALL');
  const [selectedCounselor, setSelectedCounselor] =
    useState<PublicCounselorItem | null>(null);
  const [serverStats, setServerStats] = useState<PublicDisplayStats | null>(null);
  const [loadingServer, setLoadingServer] = useState(false);

  const loadFromServer = async () => {
    setLoadingServer(true);
    try {
      const res = await fetchPublicDisplayStats();
      if (res.stats) {
        setServerStats(res.stats);
      }
    } catch {
      // fallback seamlessly to client state
    } finally {
      setLoadingServer(false);
    }
  };

  useEffect(() => {
    void loadFromServer();
  }, []);

  const localStats = useMemo(() => buildPublicDisplayStats(db), [db]);

  const activeStats: PublicDisplayStats = useMemo(() => {
    if (currentUser) return localStats;
    if (!serverStats || !serverStats.hasData) return localStats;
    const serverTs = Date.parse(serverStats.lastUpdatedAt || '');
    const localTs = Date.parse(localStats.lastUpdatedAt || '');
    if (localStats.hasData && Number.isFinite(localTs) && (!Number.isFinite(serverTs) || localTs > serverTs)) {
      return localStats;
    }
    return serverStats;
  }, [currentUser, localStats, serverStats]);

  const snapshot: PublicStatsSnapshot = useMemo(() => {
    if (selectedClass !== 'ALL' && activeStats.byClass[selectedClass]) {
      return activeStats.byClass[selectedClass];
    }
    return activeStats.overall;
  }, [activeStats, selectedClass]);

  const settingsMeta: Pick<AppSettings, 'appName' | 'appSubtitle' | 'appLogoUrl'> = {
    appName: activeStats.schoolMeta.appName || db.settings.appName,
    appSubtitle: activeStats.schoolMeta.appSubtitle || db.settings.appSubtitle,
    appLogoUrl: activeStats.schoolMeta.appLogoUrl || db.settings.appLogoUrl,
  };

  const formattedUpdatedAt = useMemo(() => {
    const parsed = new Date(activeStats.lastUpdatedAt);
    if (Number.isNaN(parsed.getTime())) return 'Data Terkini';
    return parsed.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [activeStats.lastUpdatedAt]);

  const malePct =
    snapshot.maleCount + snapshot.femaleCount > 0
      ? Math.round((snapshot.maleCount / (snapshot.maleCount + snapshot.femaleCount)) * 100)
      : 0;
  const femalePct =
    snapshot.maleCount + snapshot.femaleCount > 0 ? 100 - malePct : 0;

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-[#f4f6fb] text-slate-900">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/95 shadow-[0_6px_24px_-14px_rgba(79,70,229,0.18)] backdrop-blur">
        {!shouldReduceMotion && (
          <motion.div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2.5px] origin-left bg-gradient-to-r from-violet-500 via-fuchsia-500 to-sky-500"
            style={{ scaleX: smoothScrollProgress }}
          />
        )}
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-3.5 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-100 via-indigo-50 to-sky-100 p-1 shadow-xs">
              <ResilientImage
                src={settingsMeta.appLogoUrl}
                alt={settingsMeta.appName}
                fallbackName={settingsMeta.appName}
                className="h-8 w-8 rounded-lg object-contain"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
                {settingsMeta.appName} · Display Publik
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                <span className="truncate max-w-full">{activeStats.schoolMeta.institutionLine || settingsMeta.appSubtitle}</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="whitespace-nowrap font-mono tabular-nums">Pembaruan {formattedUpdatedAt}</span>
              </div>
            </div>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5 lg:shrink-0">
            <select
              aria-label="Filter kelas display publik"
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="col-span-2 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-violet-300 focus:border-violet-500 focus:bg-white focus:outline-none sm:w-auto sm:py-1.5"
            >
              <option value="ALL">Semua Kelas ({activeStats.availableClasses.length})</option>
              {activeStats.availableClasses.map((kls) => (
                <option key={kls} value={kls}>
                  Kelas {kls}
                </option>
              ))}
            </select>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => void loadFromServer()}
              disabled={loadingServer}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-sky-300 hover:bg-sky-50/60 disabled:opacity-60 whitespace-nowrap sm:py-1.5"
              title="Muat ulang statistik terbaru"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-sky-600 ${loadingServer ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onOpenGuestbook}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50/60 whitespace-nowrap sm:py-1.5"
            >
              <ClipboardCheck className="h-3.5 w-3.5 text-rose-500" />
              <span>Buku Tamu</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onClose}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#4f46e5] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_16px_-6px_rgba(99,102,241,0.55)] transition-all hover:brightness-105 whitespace-nowrap sm:col-span-1 sm:py-1.5"
            >
              {currentUser ? (
                <>
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Kembali ke Workspace</span>
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Masuk Portal</span>
                </>
              )}
            </motion.button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6">
        {/* Intro Header Banner */}
        <motion.section
          initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(79,70,229,0.12)] sm:p-6"
        >
          {!shouldReduceMotion && (
            <motion.div
              aria-hidden="true"
              animate={{ x: [0, 18, 0], y: [0, -10, 0], opacity: [0.35, 0.55, 0.35] }}
              transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute -top-12 -right-12 h-44 w-44 rounded-full bg-gradient-to-br from-violet-200/40 via-indigo-100/30 to-sky-200/40 blur-2xl"
            />
          )}
          <div className="relative flex max-w-3xl items-start gap-4">
            <motion.div
              whileHover={{ scale: 1.06, rotate: -3 }}
              transition={{ duration: 0.2 }}
              className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-indigo-500 to-blue-500 text-white shadow-[0_8px_20px_-6px_rgba(99,102,241,0.5)] sm:flex"
            >
              <BarChart3 className="h-6 w-6" />
            </motion.div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-violet-700">
                <span>Papan Informasi &amp; Statistik Publik Sekolah</span>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700">
                  {selectedClass === 'ALL' ? 'Cakupan Seluruh Rombongan Belajar' : `Fokus Kelas ${selectedClass}`}
                </span>
              </div>
              <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                Ringkasan Statistik Kondisi Peserta Didik &amp; Layanan Bimbingan Konseling
              </h1>
              <p className="text-xs leading-relaxed text-slate-600">
                Menampilkan data agregat kehadiran, demografi, kondisi sosial-ekonomi, mobilitas ke sekolah, kesiapan belajar, serta perhatian kesehatan dan dukungan psikososial siswa secara transparan dan anonim.
              </p>
            </div>
          </div>

          <div className="relative flex items-center gap-2.5 rounded-xl border border-emerald-100 bg-emerald-50/80 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Identitas pribadi siswa terlindungi (agregat anonim)</span>
          </div>
        </motion.section>

        {/* 1. Primary 4-Column Vibrant Gradient KPI Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Card 1: Soft Lavender / Violet */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 1, y: [0, -4, 0], scale: 1 }
            }
            transition={{
              opacity: { duration: 0.42, delay: 0.04 },
              scale: { duration: 0.42, delay: 0.04 },
              y: { duration: 3.2, delay: 0.1, repeat: Infinity, ease: 'easeInOut' },
            }}
            whileHover={{ scale: 1.02, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#9c84f6] via-[#8366ec] to-[#684be2] p-5 text-white shadow-[0_12px_28px_-10px_rgba(104,75,226,0.48)]"
          >
            {!shouldReduceMotion && (
              <motion.div
                aria-hidden="true"
                animate={{ scale: [1, 1.14, 1], opacity: [0.14, 0.26, 0.14] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/30 blur-xl"
              />
            )}
            <div className="relative flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/22 backdrop-blur-xs">
                <GraduationCap className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-2xl font-bold leading-tight tabular-nums">
                  <AnimatedNumber value={snapshot.totalActiveStudents} />
                </div>
                <div className="mt-0.5 text-xs font-semibold text-white/90">
                  Peserta Didik Aktif
                </div>
              </div>
            </div>
            <div className="relative mt-3.5 flex items-center gap-2 border-t border-white/20 pt-2.5 font-mono text-[11px] font-medium text-white/95 tabular-nums">
              <span>Laki-laki: <AnimatedNumber value={snapshot.maleCount} /> (<AnimatedNumber value={malePct} suffix="%" />)</span>
              <span aria-hidden="true">·</span>
              <span>Perempuan: <AnimatedNumber value={snapshot.femaleCount} /> (<AnimatedNumber value={femalePct} suffix="%" />)</span>
            </div>
          </motion.div>

          {/* Card 2: Ocean Blue */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 1, y: [0, -4, 0], scale: 1 }
            }
            transition={{
              opacity: { duration: 0.42, delay: 0.1 },
              scale: { duration: 0.42, delay: 0.1 },
              y: { duration: 3.2, delay: 0.45, repeat: Infinity, ease: 'easeInOut' },
            }}
            whileHover={{ scale: 1.02, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#52a6ff] via-[#3182f6] to-[#1b62e3] p-5 text-white shadow-[0_12px_28px_-10px_rgba(37,99,235,0.46)]"
          >
            {!shouldReduceMotion && (
              <motion.div
                aria-hidden="true"
                animate={{ scale: [1, 1.14, 1], opacity: [0.14, 0.26, 0.14] }}
                transition={{ duration: 4.8, delay: 0.6, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/30 blur-xl"
              />
            )}
            <div className="relative flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/22 backdrop-blur-xs">
                <Activity className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-2xl font-bold leading-tight tabular-nums">
                  {snapshot.attendanceTotalRecords > 0 ? (
                    <AnimatedNumber value={snapshot.attendancePct} suffix="%" />
                  ) : (
                    '-'
                  )}
                </div>
                <div className="mt-0.5 text-xs font-semibold text-white/90">
                  Rata-rata Kehadiran
                </div>
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <motion.div
                className="h-full rounded-full bg-white/90"
                initial={shouldReduceMotion ? false : { width: '0%' }}
                animate={
                  shouldReduceMotion || snapshot.attendanceTotalRecords === 0
                    ? {
                        width: `${snapshot.attendanceTotalRecords > 0 ? Math.max(4, snapshot.attendancePct) : 0}%`,
                      }
                    : {
                        width: [
                          `${Math.max(4, Math.round(snapshot.attendancePct * 0.85))}%`,
                          `${Math.max(4, snapshot.attendancePct)}%`,
                          `${Math.max(4, Math.round(snapshot.attendancePct * 0.85))}%`,
                        ],
                      }
                }
                transition={{
                  duration: 2.5,
                  repeat: shouldReduceMotion ? 0 : Infinity,
                  ease: 'easeInOut',
                }}
              />
            </div>
            <div className="relative mt-2.5 flex flex-wrap items-center gap-x-2 border-t border-white/20 pt-2 font-mono text-[11px] font-medium text-white/95 tabular-nums">
              <span>H:<AnimatedNumber value={snapshot.attendanceCounts.H} /></span>
              <span>·</span>
              <span>S:<AnimatedNumber value={snapshot.attendanceCounts.S} /></span>
              <span>·</span>
              <span>I:<AnimatedNumber value={snapshot.attendanceCounts.I} /></span>
              <span>·</span>
              <span>A:<AnimatedNumber value={snapshot.attendanceCounts.A} /></span>
              <span>·</span>
              <span>D:<AnimatedNumber value={snapshot.attendanceCounts.D} /></span>
            </div>
          </motion.div>

          {/* Card 3: Coral Rose */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 1, y: [0, -4, 0], scale: 1 }
            }
            transition={{
              opacity: { duration: 0.42, delay: 0.16 },
              scale: { duration: 0.42, delay: 0.16 },
              y: { duration: 3.2, delay: 0.8, repeat: Infinity, ease: 'easeInOut' },
            }}
            whileHover={{ scale: 1.02, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#ff8890] via-[#fb6a79] to-[#eb4b68] p-5 text-white shadow-[0_12px_28px_-10px_rgba(235,75,104,0.45)]"
          >
            {!shouldReduceMotion && (
              <motion.div
                aria-hidden="true"
                animate={{ scale: [1, 1.14, 1], opacity: [0.14, 0.26, 0.14] }}
                transition={{ duration: 5.1, delay: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/30 blur-xl"
              />
            )}
            <div className="relative flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/22 backdrop-blur-xs">
                <Users className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-2xl font-bold leading-tight tabular-nums">
                  <AnimatedNumber value={snapshot.perwalianAvgPct} suffix="%" />
                </div>
                <div className="mt-0.5 text-xs font-semibold text-white/90">
                  Kelengkapan Data Kondisi Anak
                </div>
              </div>
            </div>
            <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <motion.div
                className="h-full rounded-full bg-white/90"
                initial={shouldReduceMotion ? false : { width: '0%' }}
                animate={
                  shouldReduceMotion
                    ? { width: `${Math.max(4, snapshot.perwalianAvgPct)}%` }
                    : {
                        width: [
                          `${Math.max(4, Math.round(snapshot.perwalianAvgPct * 0.85))}%`,
                          `${Math.max(4, snapshot.perwalianAvgPct)}%`,
                          `${Math.max(4, Math.round(snapshot.perwalianAvgPct * 0.85))}%`,
                        ],
                      }
                }
                transition={{
                  duration: 2.5,
                  delay: 0.3,
                  repeat: shouldReduceMotion ? 0 : Infinity,
                  ease: 'easeInOut',
                }}
              />
            </div>
            <div className="relative mt-2.5 border-t border-white/20 pt-2 font-mono text-[11px] font-medium text-white/95 tabular-nums">
              <AnimatedNumber value={snapshot.perwalianFilledStudents} /> siswa telah melengkapi profil perwalian
            </div>
          </motion.div>

          {/* Card 4: Warm Sunset Amber-Orange */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={
              shouldReduceMotion
                ? { opacity: 1, y: 0, scale: 1 }
                : { opacity: 1, y: [0, -4, 0], scale: 1 }
            }
            transition={{
              opacity: { duration: 0.42, delay: 0.22 },
              scale: { duration: 0.42, delay: 0.22 },
              y: { duration: 3.2, delay: 1.15, repeat: Infinity, ease: 'easeInOut' },
            }}
            whileHover={{ scale: 1.02, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } }}
            className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#ffb468] via-[#fa9144] to-[#ec702c] p-5 text-white shadow-[0_12px_28px_-10px_rgba(236,112,44,0.45)]"
          >
            {!shouldReduceMotion && (
              <motion.div
                aria-hidden="true"
                animate={{ scale: [1, 1.12, 1], opacity: [0.14, 0.24, 0.14] }}
                transition={{ duration: 7.5, delay: 2, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/30 blur-xl"
              />
            )}
            <div className="relative flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/22 backdrop-blur-xs">
                <BookOpen className="h-5 w-5 text-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-2xl font-bold leading-tight tabular-nums">
                  <AnimatedNumber
                    value={
                      snapshot.totalBkServices +
                      snapshot.totalGuidanceSessions +
                      snapshot.totalJournals
                    }
                  />
                </div>
                <div className="mt-0.5 text-xs font-semibold text-white/90">
                  Layanan &amp; Agenda BK
                </div>
              </div>
            </div>
            <div className="relative mt-3.5 flex flex-wrap items-center gap-x-2 border-t border-white/20 pt-2.5 font-mono text-[11px] font-medium text-white/95 tabular-nums">
              <span>Layanan: <AnimatedNumber value={snapshot.totalBkServices} /></span>
              <span>·</span>
              <span>Klasikal: <AnimatedNumber value={snapshot.totalGuidanceSessions} /></span>
              <span>·</span>
              <span>Jurnal: <AnimatedNumber value={snapshot.totalJournals} /></span>
            </div>
          </motion.div>
        </section>

        {/* 2. Attendance Trend + Class Comparison */}
        <section className="grid items-stretch gap-5 lg:grid-cols-12">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-5"
          >
            <AttendanceTrendCard
              variant="vibrant"
              trendPoints={snapshot.trendPoints}
              title="Tren Kehadiran Siswa"
              subtitle={
                selectedClass === 'ALL'
                  ? 'Persentase kehadiran harian seluruh kelas'
                  : `Persentase kehadiran harian Kelas ${selectedClass}`
              }
            />
          </motion.div>
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-7"
          >
            <BarActivityCard
              variant="vibrant"
              classData={activeStats.classComparison}
            />
          </motion.div>
        </section>

        {/* 3. Kondisi Sosial-Ekonomi, Tempat Tinggal & Mobilitas Anak */}
        <section className="grid gap-5 lg:grid-cols-3">
          {/* Sosial-Ekonomi & Bantuan */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-xs">
                <Wallet className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Sosial-Ekonomi &amp; Bantuan Pendidikan
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Penerima bantuan (KIP/PIP/PKH/Beasiswa) &amp; kondisi keluarga
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-b border-slate-100 pb-4 text-center">
              <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-2.5">
                <div className="font-mono text-lg font-bold text-emerald-700 tabular-nums">
                  <AnimatedNumber value={snapshot.aidStatus.ya} />
                </div>
                <div className="text-[11px] font-medium text-emerald-900/80">Penerima Bantuan</div>
              </div>
              <div className="rounded-xl border border-sky-100 bg-sky-50/70 p-2.5">
                <div className="font-mono text-lg font-bold text-sky-700 tabular-nums">
                  <AnimatedNumber value={snapshot.aidStatus.tidak} />
                </div>
                <div className="text-[11px] font-medium text-sky-900/80">Non-Bantuan</div>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-2.5">
                <div className="font-mono text-lg font-bold text-amber-700 tabular-nums">
                  <AnimatedNumber value={snapshot.economicConstraintCount} />
                </div>
                <div className="text-[11px] font-medium text-amber-900/80">Catatan Kendala</div>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2.5 text-xs font-semibold text-slate-700">
                Jenis Bantuan Pendidikan
              </div>
              <DistributionBarList
                items={snapshot.aidTypesDist}
                emptyMessage="Belum ada data jenis bantuan yang tercatat."
              />
            </div>
          </motion.div>

          {/* Tempat Tinggal & Kepemilikan Rumah */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-xs">
                <Home className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Status Tinggal &amp; Hunian Keluarga
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Kondisi pengasuhan tempat tinggal dan kepemilikan rumah
                </p>
              </div>
            </div>

            <div className="space-y-5">
              <div>
                <div className="mb-2.5 text-xs font-semibold text-slate-700">
                  Siswa Tinggal Bersama
                </div>
                <DistributionBarList
                  items={snapshot.livingStatusDist}
                  emptyMessage="Belum ada data status tempat tinggal."
                />
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="mb-2.5 text-xs font-semibold text-slate-700">
                  Kepemilikan Rumah Keluarga
                </div>
                <DistributionBarList
                  items={snapshot.housingDist}
                  emptyMessage="Belum ada data kepemilikan rumah."
                />
              </div>
            </div>
          </motion.div>

          {/* Mobilitas & Transportasi ke Sekolah */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-xs">
                <MapPin className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Akses &amp; Mobilitas ke Sekolah
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Moda transportasi, rata-rata jarak tempuh, dan waktu perjalanan
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-b border-slate-100 pb-4">
              <div className="rounded-xl border border-sky-100 bg-gradient-to-br from-sky-50 to-indigo-50/60 p-3">
                <div className="text-[11px] font-semibold text-sky-800">Rata-rata Jarak</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-sky-900 tabular-nums">
                  {snapshot.avgDistanceKm !== null ? (
                    <AnimatedNumber value={snapshot.avgDistanceKm} decimals={1} suffix=" km" />
                  ) : (
                    '-'
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-orange-100 bg-gradient-to-br from-orange-50 to-amber-50/70 p-3">
                <div className="text-[11px] font-semibold text-orange-800">Waktu Tempuh</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-orange-900 tabular-nums">
                  {snapshot.avgTravelMinutes !== null ? (
                    <AnimatedNumber value={snapshot.avgTravelMinutes} suffix=" mnt" />
                  ) : (
                    '-'
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2.5 text-xs font-semibold text-slate-700">
                Moda Transportasi Utama
              </div>
              <DistributionBarList
                items={snapshot.transportDist}
                emptyMessage="Belum ada data moda transportasi siswa."
              />
            </div>
          </motion.div>
        </section>

        {/* 4. Kondisi Kesehatan, Dukungan Psikososial, Gaya Belajar & Minat */}
        <section className="grid gap-5 lg:grid-cols-3">
          {/* Kesehatan Fisik & Perhatian Psikososial (Anonim) */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-rose-400 to-pink-600 text-white shadow-xs">
                <HeartPulse className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Kondisi Kesehatan &amp; Psikososial
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Jumlah siswa yang terdata memerlukan perhatian kesehatan / pendampingan
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700">Catatan Riwayat Kesehatan</span>
                <span className="font-mono font-bold text-violet-700 tabular-nums">
                  <AnimatedNumber value={snapshot.healthSummary.chronicHistoryCount} suffix=" anak" />
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700">Catatan Alergi Obat / Makanan</span>
                <span className="font-mono font-bold text-sky-700 tabular-nums">
                  <AnimatedNumber value={snapshot.healthSummary.allergyCount} suffix=" anak" />
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700">Pengguna Alat Bantu Khusus / Kacamata</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  <AnimatedNumber value={snapshot.healthSummary.specialAidCount} suffix=" anak" />
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700">Dukungan Psikologis / Emosional</span>
                <span className="font-mono font-bold text-amber-600 tabular-nums">
                  <AnimatedNumber value={snapshot.healthSummary.psychosocialSupportCount} suffix=" anak" />
                </span>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <span className="font-medium text-slate-700">Perhatian Adaptasi Sosial Kelas</span>
                <span className="font-mono font-bold text-rose-600 tabular-nums">
                  <AnimatedNumber value={snapshot.healthSummary.socialVulnerabilityCount} suffix=" anak" />
                </span>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-violet-100 bg-violet-50/70 px-3 py-2 text-[11px] text-violet-900/80">
              <Lock className="h-3.5 w-3.5 shrink-0 text-violet-600" />
              <span>Detail kondisi kesehatan &amp; psikologis bersifat rahasia khusus Guru BK.</span>
            </div>
          </motion.div>

          {/* Golongan Darah & Gaya Belajar */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
          >
            <div className="mb-4 flex items-center gap-3 border-b border-slate-100 pb-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-xs">
                <BookOpen className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Gaya Belajar &amp; Golongan Darah
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Pemetaan preferensi belajar anak &amp; rekap golongan darah
                </p>
              </div>
            </div>

            <div className="space-y-5">
              <div>
                <div className="mb-2.5 text-xs font-semibold text-slate-700">
                  Kecenderungan Gaya Belajar
                </div>
                <DistributionBarList
                  items={snapshot.learningStyleDist}
                  emptyMessage="Belum ada data gaya belajar."
                />
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="mb-2.5 text-xs font-semibold text-slate-700">
                  Sebaran Golongan Darah
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {snapshot.bloodTypeDist.map((b, idx) => (
                    <motion.div
                      key={b.label}
                      whileHover={{ y: -2, scale: 1.03 }}
                      transition={{ duration: 0.16 }}
                      className={`rounded-xl border px-2 py-2 text-center ${
                        BLOOD_TILE_STYLES[idx % BLOOD_TILE_STYLES.length]
                      }`}
                    >
                      <div className="truncate text-[11px] font-semibold">
                        {b.label === 'Belum diketahui' ? 'Lainnya' : b.label}
                      </div>
                      <div className="font-mono text-sm font-bold tabular-nums">
                        <AnimatedNumber value={b.count} />
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>

          {/* Rencana Pasca Lulus & Bidang Layanan BK */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-5"
          >
            <motion.div
              whileHover={{ y: -3, transition: { duration: 0.2 } }}
              className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
            >
              <div className="mb-3 flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-fuchsia-500 to-purple-600 text-white shadow-xs">
                  <Compass className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Orientasi Rencana Setelah Lulus
                  </h2>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Minat karir, studi lanjut, kedinasan, dan wirausaha siswa
                  </p>
                </div>
              </div>
              <DistributionBarList
                items={snapshot.postGradPlanDist}
                emptyMessage="Belum ada data rencana pasca lulus."
              />
            </motion.div>

            <DonutOverviewCard
              variant="vibrant"
              donutData={snapshot.serviceFieldSlices}
              title="Distribusi 4 Bidang Layanan BK"
            />
          </motion.div>
        </section>

        {/* 5. Rekap Tabel Per Kelas + Agenda Klasikal & Tim Guru BK */}
        <section className="grid gap-5 lg:grid-cols-12">
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)] lg:col-span-7"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Rekapitulasi Statistik Per Rombongan Belajar
                </h2>
                <p className="text-[11px] text-slate-500">
                  Ringkasan populasi, kehadiran, kelengkapan perwalian, dan penerima bantuan tiap kelas
                </p>
              </div>
              {activeStats.classTableRows.length > 15 && (
                <span className="font-mono text-[11px] font-medium text-violet-700 tabular-nums">
                  15 teratas tampil · gulir untuk {activeStats.classTableRows.length} kelas
                </span>
              )}
            </div>

            <div className="max-h-[606px] overflow-x-auto overflow-y-auto pr-1">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="h-9 text-[11px] font-semibold text-slate-500">
                    <th className="sticky top-0 left-0 z-20 border-b border-slate-200 bg-white py-2 pr-3">Kelas</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 px-2 text-right">Siswa</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 px-2 text-right">L</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 px-2 text-right">P</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 px-2 text-right">Hadir (%)</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 px-2 text-right">Perwalian</th>
                    <th className="sticky top-0 z-10 border-b border-slate-200 bg-white py-2 pl-2 text-right">Bantuan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeStats.classTableRows.map((row, idx) => {
                    const accentColor = CLASS_DOT_COLORS[idx % CLASS_DOT_COLORS.length];
                    const attColorClass =
                      row.attendancePct >= 90
                        ? 'text-emerald-600'
                        : row.attendancePct >= 75
                        ? 'text-amber-600'
                        : 'text-rose-600';
                    const attBarColor =
                      row.attendancePct >= 90
                        ? '#10b981'
                        : row.attendancePct >= 75
                        ? '#f59e0b'
                        : '#f43f5e';
                    return (
                      <tr
                        key={row.kelas}
                        onClick={() => setSelectedClass(row.kelas)}
                        className={`h-[38px] cursor-pointer transition-colors hover:bg-violet-50/60 ${
                          selectedClass === row.kelas ? 'bg-violet-50/80' : ''
                        }`}
                      >
                        <td className="sticky left-0 z-10 bg-white py-2 pr-3 font-semibold whitespace-nowrap" style={{ color: accentColor }}>
                          Kelas {row.kelas}
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums text-slate-800">
                          {row.activeStudents}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-sky-700">
                          {row.maleCount}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-rose-600">
                          {row.femaleCount}
                        </td>
                        <td className={`py-2 px-2 text-right font-mono font-bold tabular-nums ${attColorClass}`}>
                          <div>{row.attendancePct}%</div>
                          <div className="ml-auto mt-0.5 h-1 w-12 overflow-hidden rounded-full bg-slate-100">
                            <motion.div
                              className="h-full rounded-full"
                              initial={shouldReduceMotion ? false : { width: '0%' }}
                              animate={
                                shouldReduceMotion
                                  ? { width: `${Math.max(4, row.attendancePct)}%` }
                                  : {
                                      width: [
                                        `${Math.max(4, Math.round(row.attendancePct * 0.85))}%`,
                                        `${Math.max(4, row.attendancePct)}%`,
                                        `${Math.max(4, Math.round(row.attendancePct * 0.85))}%`,
                                      ],
                                    }
                              }
                              transition={{
                                duration: 2.5,
                                delay: (idx % 6) * 0.15,
                                repeat: shouldReduceMotion ? 0 : Infinity,
                                ease: 'easeInOut',
                              }}
                              style={{ backgroundColor: attBarColor }}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono font-medium tabular-nums text-indigo-700">
                          {row.perwalianPct}%
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-semibold tabular-nums text-orange-600">
                          {row.aidCount}
                        </td>
                      </tr>
                    );
                  })}
                  {activeStats.classTableRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-400">
                        Belum ada data rombongan belajar.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>

          <div className="space-y-5 lg:col-span-5">
            {/* Agenda Bimbingan Publik */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 'some' }}
              transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
            >
              <div className="mb-3 flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-rose-500 text-white shadow-xs">
                  <Calendar className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Agenda Bimbingan Klasikal &amp; Kelompok
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Jadwal layanan bimbingan umum yang dipublikasikan sekolah
                  </p>
                </div>
              </div>
              {activeStats.upcomingAgenda.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  Belum ada jadwal bimbingan klasikal tercatat.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {activeStats.upcomingAgenda.map((ag, idx) => {
                    const matchedCounselor =
                      activeStats.counselorsDirectory.find(
                        (c) => c.nama === ag.counselorName
                      );
                    return (
                      <div key={ag.id} className="flex items-start gap-3 py-2.5">
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white shadow-xs ${
                            MEDALLION_GRADIENTS[idx % MEDALLION_GRADIENTS.length]
                          }`}
                        >
                          <Calendar className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-900">{ag.topik}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                            <span className="font-mono">{ag.tanggal}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ag.waktu || '-'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ag.jenis}</span>
                            {ag.counselorName && (
                              <>
                                <span aria-hidden="true">·</span>
                                {matchedCounselor ? (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedCounselor(matchedCounselor)}
                                    className="font-semibold text-blue-700 hover:underline"
                                  >
                                    {ag.counselorName}
                                  </button>
                                ) : (
                                  <span>{ag.counselorName}</span>
                                )}
                              </>
                            )}
                            {ag.targetClasses.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-violet-700">
                                  Kelas {ag.targetClasses.join(', ')}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>

            {/* Direktori Tim Guru BK */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0.2, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 'some' }}
              transition={{ duration: 0.38, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_10px_30px_-14px_rgba(30,41,59,0.1)]"
            >
              <div className="mb-3 flex items-center gap-3 border-b border-slate-100 pb-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 text-white shadow-xs">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Tim Guru Bimbingan &amp; Konseling ({activeStats.counselorsDirectory.length})
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Klik nama guru untuk melihat profil, kontak, dan beban ampu
                  </p>
                </div>
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {activeStats.counselorsDirectory.map((c, idx) => (
                  <motion.button
                    key={c.id}
                    type="button"
                    whileHover={{ x: 3 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.15 }}
                    onClick={() => setSelectedCounselor(c)}
                    className="group flex w-full items-center gap-3.5 rounded-lg px-2 py-3 text-left transition-colors hover:bg-indigo-50/50"
                  >
                    <div
                      className={`shrink-0 rounded-full p-0.5 shadow-xs ${
                        MEDALLION_GRADIENTS[(idx + 1) % MEDALLION_GRADIENTS.length]
                      }`}
                    >
                      <ResilientImage
                        src={c.foto}
                        alt={c.nama}
                        fallbackName={c.nama}
                        className="h-11 w-11 rounded-full bg-white object-cover object-top ring-2 ring-white"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-[13px] font-bold text-slate-900 group-hover:text-indigo-700 group-hover:underline">
                        {c.nama}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {c.jabatan}
                      </div>
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 text-[11px] leading-relaxed">
                        <span className="shrink-0 font-medium text-slate-400">
                          Kelas Ampu:
                        </span>
                        <span className="font-mono font-semibold text-indigo-700 tabular-nums">
                          {c.kelasAmpuan.length > 0 ? c.kelasAmpuan.join(' · ') : 'Semua / Umum'}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" />
                  </motion.button>
                ))}
                {activeStats.counselorsDirectory.length === 0 && (
                  <p className="py-4 text-center text-xs text-slate-400">
                    Belum ada data Guru BK aktif.
                  </p>
                )}
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      {/* Counselor Detail Info Modal */}
      <AnimatePresence>
        {selectedCounselor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={`Informasi Guru BK ${selectedCounselor.nama}`}
            onClick={() => setSelectedCounselor(null)}
          >
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
            <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-indigo-50/80 via-white to-sky-50/80 px-5 py-4">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white">
                  <UserCheck className="h-4 w-4" />
                </div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Informasi Guru Bimbingan &amp; Konseling
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCounselor(null)}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup informasi guru"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-5">
              {/* Profile Hero */}
              <div className="flex items-center gap-4 border-b border-slate-100 pb-4">
                <div className="shrink-0 rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 p-0.5 shadow-sm">
                  <ResilientImage
                    src={selectedCounselor.foto}
                    alt={selectedCounselor.nama}
                    fallbackName={selectedCounselor.nama}
                    className="h-16 w-16 rounded-full bg-white object-cover object-top ring-2 ring-white"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="font-display text-base font-bold text-slate-900">
                    {selectedCounselor.nama}
                  </h4>
                  <p className="text-xs font-medium text-indigo-700">
                    {selectedCounselor.jabatan}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                    NIP: {selectedCounselor.nip || '-'}
                  </p>
                </div>
              </div>

              {/* Workload & Service Stats */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-center">
                  <div className="font-mono text-base font-bold text-indigo-800 tabular-nums">
                    {selectedCounselor.totalSiswaAmpu}
                  </div>
                  <div className="text-[10px] font-semibold text-indigo-600">
                    Siswa Ampu
                  </div>
                </div>
                <div className="rounded-xl border border-sky-100 bg-sky-50/60 px-3 py-2 text-center">
                  <div className="font-mono text-base font-bold text-sky-800 tabular-nums">
                    {selectedCounselor.totalLayananBk}
                  </div>
                  <div className="text-[10px] font-semibold text-sky-600">
                    Layanan BK
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-center">
                  <div className="font-mono text-base font-bold text-emerald-800 tabular-nums">
                    {selectedCounselor.totalBimbingan}
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-600">
                    Klasikal
                  </div>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-center">
                  <div className="font-mono text-base font-bold text-amber-800 tabular-nums">
                    {selectedCounselor.totalJurnal}
                  </div>
                  <div className="text-[10px] font-semibold text-amber-700">
                    Jurnal Kelas
                  </div>
                </div>
              </div>

              {/* Bio Details */}
              <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <Award className="h-3.5 w-3.5 text-violet-600" />
                    Pendidikan Terakhir
                  </dt>
                  <dd className="mt-1 font-semibold text-slate-900">
                    {selectedCounselor.pendidikan || '-'}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                  <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <Phone className="h-3.5 w-3.5 text-emerald-600" />
                    No. HP / WhatsApp
                  </dt>
                  <dd className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedCounselor.noHp || '-'}
                  </dd>
                </div>
                <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 sm:col-span-2">
                  <dt className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                    <Mail className="h-3.5 w-3.5 text-sky-600" />
                    Email Kedinasan
                  </dt>
                  <dd className="mt-1 truncate font-semibold text-slate-900">
                    {selectedCounselor.email || '-'}
                  </dd>
                </div>
              </dl>

              {/* Kelas Ampuan Chips */}
              <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-slate-600">
                  <span>Pembagian Kelas Ampuan ({selectedCounselor.kelasAmpuan.length})</span>
                  {selectedCounselor.kelasAmpuan.length > 0 && (
                    <span className="text-[10px] font-normal text-slate-400">
                      Klik kelas untuk filter statistik
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCounselor.kelasAmpuan.length === 0 ? (
                    <span className="text-xs font-medium text-slate-600">
                      Lintas Kelas / Konselor Umum Sekolah
                    </span>
                  ) : (
                    selectedCounselor.kelasAmpuan.map((kelas) => (
                      <button
                        key={kelas}
                        type="button"
                        onClick={() => {
                          setSelectedClass(kelas);
                          setSelectedCounselor(null);
                        }}
                        className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-indigo-700 transition-colors hover:bg-indigo-600 hover:text-white"
                      >
                        {kelas}
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedCounselor(null);
                  onOpenGuestbook();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-opacity hover:opacity-95"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Kunjungan / Buku Tamu
              </button>
              <button
                type="button"
                onClick={() => setSelectedCounselor(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Tutup
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="border-t border-slate-200/70 bg-white px-6 py-4 text-center text-[11px] text-slate-500">
        Display Publik {settingsMeta.appName} · Seluruh data individu siswa dirahasiakan dan hanya ditampilkan sebagai statistik agregat anonim.
      </footer>
    </div>
    </MotionConfig>
  );
};
