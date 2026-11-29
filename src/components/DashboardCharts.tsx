import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CLASS_COLORS } from '../data/seedData';

export interface ClassBarDatum {
  kelas: string;
  activeStudents: number;
  attendancePct: number;
}

export interface DonutSliceDatum {
  label: string;
  value: number;
  color: string;
}

export interface AttendanceTrendPoint {
  date: string;
  label: string;
  pct: number;
  hadir: number;
  total: number;
}

export const AttendanceTrendCard: React.FC<{
  trendPoints: AttendanceTrendPoint[];
  title?: string;
  subtitle?: string;
  variant?: 'default' | 'vibrant';
}> = ({
  trendPoints,
  title = 'Tren Kehadiran Harian',
  subtitle = 'Persentase kehadiran per tanggal pertemuan',
  variant = 'default',
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const isVibrant = variant === 'vibrant';

  const chart = useMemo(() => {
    const width = 460;
    const height = 185;
    const padLeft = 34;
    const padRight = 18;
    const padTop = 34;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (trendPoints.length === 0) {
      return { width, height, padLeft, padRight, padTop, padBottom, innerW, innerH, pts: [], linePath: '', areaPath: '' };
    }

    const pts = trendPoints.map((item, idx) => {
      const x =
        trendPoints.length === 1
          ? padLeft + innerW / 2
          : padLeft + (idx / (trendPoints.length - 1)) * innerW;
      const clampedPct = Math.max(0, Math.min(100, item.pct));
      const y = padTop + ((100 - clampedPct) / 100) * innerH;
      return { ...item, x, y, idx };
    });

    // Build smooth cubic bezier SVG path
    let linePath = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cpX = ((p0.x + p1.x) / 2).toFixed(1);
      linePath += ` C ${cpX} ${p0.y.toFixed(1)}, ${cpX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }

    const baseY = (padTop + innerH).toFixed(1);
    const areaPath =
      pts.length === 1
        ? `M ${pts[0].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[0].x.toFixed(1)} ${baseY} Z`
        : `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;

    return { width, height, padLeft, padRight, padTop, padBottom, innerW, innerH, pts, linePath, areaPath };
  }, [trendPoints]);

  const activeIdx =
    hoveredIdx !== null && chart.pts[hoveredIdx]
      ? hoveredIdx
      : chart.pts.length > 0
      ? chart.pts.length - 1
      : null;
  const activePt = activeIdx !== null ? chart.pts[activeIdx] : null;

  return (
    <div
      className={`flex h-full flex-col justify-between rounded-2xl p-5 ${
        isVibrant
          ? 'border border-slate-100 bg-white shadow-[0_10px_30px_-12px_rgba(79,70,229,0.12)]'
          : 'border border-slate-200/80 bg-[#fbfcfe]'
      }`}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <div>
          <h4 className="font-display text-sm font-bold text-slate-900">{title}</h4>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>
        {activePt && (
          <div
            className={`rounded-xl px-3 py-1.5 text-right ${
              isVibrant
                ? 'bg-gradient-to-r from-violet-50 to-pink-50 border border-violet-100'
                : 'border border-blue-100 bg-white shadow-2xs'
            }`}
          >
            <div
              className={`font-mono text-xs font-bold tabular-nums ${
                isVibrant ? 'text-violet-700' : 'text-[#0f52ba]'
              }`}
            >
              {activePt.pct}%
            </div>
            <div className="text-[10px] font-medium text-slate-500 whitespace-nowrap">
              {activePt.label} · {activePt.hadir}/{activePt.total}
            </div>
          </div>
        )}
      </div>

      {chart.pts.length === 0 ? (
        <div className="flex h-44 items-center justify-center text-xs text-slate-400">
          Belum ada catatan kehadiran untuk filter ini.
        </div>
      ) : (
        <div className="relative w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${chart.width} ${chart.height}`}
            className="h-48 w-full select-none"
            role="img"
            aria-label={title}
          >
            <defs>
              <linearGradient id="bkTrendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1d63dc" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#1d63dc" stopOpacity="0.01" />
              </linearGradient>
              <linearGradient id="bkTrendVibrantFill" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.30" />
                <stop offset="55%" stopColor="#ec4899" stopOpacity="0.20" />
                <stop offset="100%" stopColor="#fb923c" stopOpacity="0.04" />
              </linearGradient>
              <linearGradient id="bkTrendVibrantStroke" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#7c3aed" />
                <stop offset="55%" stopColor="#ec4899" />
                <stop offset="100%" stopColor="#f97316" />
              </linearGradient>
            </defs>

            {/* Horizontal Grid Lines & Y-Axis Labels */}
            {[0, 25, 50, 75, 100].map((val) => {
              const y = chart.padTop + ((100 - val) / 100) * chart.innerH;
              return (
                <g key={val}>
                  <line
                    x1={chart.padLeft}
                    y1={y}
                    x2={chart.width - chart.padRight}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={val === 0 ? undefined : '3 3'}
                    strokeWidth="1"
                  />
                  <text
                    x={chart.padLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    fontSize="10"
                    fill="#94a3b8"
                    fontFamily="var(--font-mono)"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Area Fill */}
            {chart.pts.length > 1 && (
              <motion.path
                d={chart.areaPath}
                fill={isVibrant ? 'url(#bkTrendVibrantFill)' : 'url(#bkTrendFill)'}
                initial={{ opacity: shouldReduceMotion ? 1 : 0 }}
                animate={
                  shouldReduceMotion
                    ? { opacity: 1 }
                    : { opacity: [0.76, 1, 0.76] }
                }
                transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              />
            )}

            {/* Smooth Line */}
            {chart.pts.length > 1 && (
              <motion.path
                key={chart.linePath}
                d={chart.linePath}
                fill="none"
                stroke={isVibrant ? 'url(#bkTrendVibrantStroke)' : '#0f52ba'}
                strokeWidth="2.8"
                strokeLinecap="round"
                initial={{
                  pathLength: shouldReduceMotion ? 1 : 0,
                  opacity: shouldReduceMotion ? 1 : 0.35,
                }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
              />
            )}

            {/* Vertical Guide Line on Active Point */}
            {activePt && (
              <motion.line
                initial={false}
                animate={{
                  x1: activePt.x,
                  y1: activePt.y,
                  x2: activePt.x,
                }}
                transition={{ type: 'spring', stiffness: 180, damping: 22 }}
                y2={chart.padTop + chart.innerH}
                stroke={isVibrant ? '#c4b5fd' : '#93c5fd'}
                strokeDasharray="3 3"
                strokeWidth="1.2"
              />
            )}

            {/* Interactive Points & X-Axis Labels */}
            {chart.pts.map((pt, idx) => {
              const isSelected = activeIdx === idx;
              const showLabel =
                chart.pts.length <= 7 ||
                idx === 0 ||
                idx === chart.pts.length - 1 ||
                idx % Math.ceil(chart.pts.length / 6) === 0;

              return (
                <g
                  key={pt.date}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {showLabel && (
                    <text
                      x={pt.x}
                      y={chart.height - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill={isSelected ? (isVibrant ? '#7c3aed' : '#0f52ba') : '#64748b'}
                      fontWeight={isSelected ? '700' : '500'}
                    >
                      {pt.label}
                    </text>
                  )}

                  {/* Hit area */}
                  <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />

                  {/* Continuous pulsing ring on active point */}
                  {isSelected && !shouldReduceMotion && (
                    <motion.circle
                      cx={pt.x}
                      cy={pt.y}
                      fill="none"
                      stroke={isVibrant ? '#8b5cf6' : '#0f52ba'}
                      strokeWidth="1.5"
                      initial={{ r: 5.5, opacity: 0.55 }}
                      animate={{ r: [5.5, 12.5, 5.5], opacity: [0.55, 0, 0.55] }}
                      transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  )}

                  <motion.circle
                    cx={pt.x}
                    initial={shouldReduceMotion ? false : { cy: chart.padTop + chart.innerH, r: 2 }}
                    animate={
                      shouldReduceMotion
                        ? { cy: pt.y, r: isSelected ? 5.5 : 3.5 }
                        : {
                            cy: [pt.y + 1.5, pt.y - 1.5, pt.y + 1.5],
                            r: isSelected ? [5.2, 6, 5.2] : [3.2, 4.1, 3.2],
                          }
                    }
                    transition={{
                      duration: 2.4,
                      delay: (idx % 6) * 0.16,
                      repeat: shouldReduceMotion ? 0 : Infinity,
                      ease: 'easeInOut',
                    }}
                    fill={isSelected ? (isVibrant ? '#7c3aed' : '#0f52ba') : '#ffffff'}
                    stroke={isVibrant ? '#ec4899' : '#0f52ba'}
                    strokeWidth={isSelected ? 2.5 : 2}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
};

export const DonutOverviewCard: React.FC<{
  donutData: DonutSliceDatum[];
  title?: string;
  variant?: 'default' | 'vibrant';
}> = ({ donutData, title = 'Distribusi Layanan BK', variant = 'default' }) => {
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const isVibrant = variant === 'vibrant';
  const totalDonut = donutData.reduce((acc, item) => acc + item.value, 0);
  const safeTotal = totalDonut || 1;

  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 54;
  const strokeWidth = isVibrant ? 20 : 22;
  const circumference = 2 * Math.PI * radius;

  let cumulativeFraction = 0;
  const donutSegments = donutData.map((item) => {
    const fraction = item.value / safeTotal;
    const dashLength = fraction * circumference;
    const dashOffset = -cumulativeFraction * circumference;
    cumulativeFraction += fraction;
    return {
      ...item,
      pct: totalDonut > 0 ? Math.round((item.value / safeTotal) * 100) : 0,
      dashLength,
      dashOffset,
    };
  });

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl p-5 ${
        isVibrant
          ? 'border border-slate-100 bg-white shadow-[0_10px_30px_-12px_rgba(79,70,229,0.12)]'
          : 'border border-slate-200/80 bg-[#fbfcfe]'
      }`}
    >
      <div className="pb-2">
        <h4 className="font-display text-sm font-bold text-slate-900">{title}</h4>
      </div>

      <div className="my-auto flex flex-col items-center gap-4 sm:flex-row">
        <motion.div
          className="relative shrink-0"
          initial={shouldReduceMotion ? false : { opacity: 0.35, scale: 0.88, rotate: -14 }}
          animate={
            shouldReduceMotion
              ? { opacity: 1, scale: 1, rotate: 0 }
              : { opacity: 1, scale: [1, 1.03, 1], rotate: [-3, 3, -3] }
          }
          transition={{
            duration: 4.4,
            repeat: shouldReduceMotion ? 0 : Infinity,
            ease: 'easeInOut',
          }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="-rotate-90"
          >
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke={isVibrant ? '#f1f5f9' : '#e8eefb'}
              strokeWidth={strokeWidth}
            />
            {totalDonut > 0 &&
              donutSegments.map((seg) => (
                <motion.circle
                  key={seg.label}
                  cx={cx}
                  cy={cy}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={hoveredSlice === seg.label ? strokeWidth + 3 : strokeWidth}
                  strokeLinecap={isVibrant ? 'round' : 'butt'}
                  initial={false}
                  animate={{
                    strokeDasharray: `${seg.dashLength} ${circumference}`,
                    strokeDashoffset: seg.dashOffset,
                  }}
                  transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  className="cursor-pointer transition-[stroke-width] duration-200"
                  onMouseEnter={() => setHoveredSlice(seg.label)}
                  onMouseLeave={() => setHoveredSlice(null)}
                />
              ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="font-mono text-xl font-bold text-slate-900 tabular-nums">
              {totalDonut}
            </span>
            <span className="text-[10px] font-medium text-slate-500">Total</span>
          </div>
        </motion.div>

        <div className="w-full min-w-0 flex-1 space-y-2">
          {donutSegments.map((seg) => (
            <div
              key={seg.label}
              onMouseEnter={() => setHoveredSlice(seg.label)}
              onMouseLeave={() => setHoveredSlice(null)}
              className={`flex items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 text-xs transition-colors ${
                hoveredSlice === seg.label ? 'bg-white shadow-2xs' : ''
              }`}
            >
              <span className="inline-flex min-w-0 items-center gap-2 text-slate-600">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="truncate font-medium">{seg.label}</span>
              </span>
              <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums">
                {seg.pct}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ClassProgressCard: React.FC<{
  classData: ClassBarDatum[];
  onViewAll: () => void;
}> = ({ classData, onViewAll }) => {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_12px_rgba(15,23,42,0.03)]">
      <div>
        <div className="flex items-center justify-between gap-2 pb-4">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Progres Kehadiran Kelas
          </h3>
          <button
            type="button"
            onClick={onViewAll}
            className="text-xs font-semibold text-[#0f52ba] hover:text-blue-800 whitespace-nowrap"
          >
            Lihat Matriks →
          </button>
        </div>

        <div className="space-y-3">
          {classData.slice(0, 6).map((d) => {
            const color = CLASS_COLORS[d.kelas] || '#0f52ba';
            return (
              <div key={d.kelas} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800">
                    Kelas {d.kelas}{' '}
                    <span className="font-normal text-slate-400">
                      · {d.activeStudents} siswa
                    </span>
                  </span>
                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                    {d.attendancePct}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, d.attendancePct)}%`,
                      backgroundColor: color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

const VIBRANT_BAR_GRADIENTS = [
  'linear-gradient(180deg, #8b5cf6 0%, #6366f1 100%)',
  'linear-gradient(180deg, #38bdf8 0%, #2563eb 100%)',
  'linear-gradient(180deg, #fb7185 0%, #e11d48 100%)',
  'linear-gradient(180deg, #fbbf24 0%, #f97316 100%)',
  'linear-gradient(180deg, #34d399 0%, #059669 100%)',
  'linear-gradient(180deg, #c084fc 0%, #9333ea 100%)',
];

export const BarActivityCard: React.FC<{
  classData: ClassBarDatum[];
  variant?: 'default' | 'vibrant';
}> = ({ classData, variant = 'default' }) => {
  const [barMetric, setBarMetric] = useState<'attendance' | 'students'>('attendance');
  const [hoveredClass, setHoveredClass] = useState<string | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const isVibrant = variant === 'vibrant';
  const maxStudents = Math.max(10, ...classData.map((d) => d.activeStudents));
  const activeBarDatum = hoveredClass
    ? classData.find((d) => d.kelas === hoveredClass)
    : null;

  return (
    <div
      className={`h-full rounded-2xl p-5 ${
        isVibrant
          ? 'border border-slate-100 bg-white shadow-[0_10px_30px_-12px_rgba(79,70,229,0.12)]'
          : 'border border-slate-200/80 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.03)]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h3 className="font-display text-sm font-bold text-slate-900">
            Statistik Kehadiran &amp; Siswa Aktif per Kelas
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {activeBarDatum
              ? `${activeBarDatum.kelas}: ${activeBarDatum.activeStudents} siswa aktif · ${activeBarDatum.attendancePct}% kehadiran`
              : 'Perbandingan performa kehadiran tiap rombongan belajar'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setBarMetric('attendance')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              barMetric === 'attendance'
                ? isVibrant
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Kehadiran (%)
          </button>
          <button
            type="button"
            onClick={() => setBarMetric('students')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              barMetric === 'students'
                ? isVibrant
                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-xs'
                  : 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Siswa Aktif
          </button>
        </div>
      </div>

      <div className="flex h-52 items-end gap-2 sm:gap-3 overflow-x-auto pb-1">
        {classData.map((d, idx) => {
          const value = barMetric === 'attendance' ? d.attendancePct : d.activeStudents;
          const maxVal = barMetric === 'attendance' ? 100 : maxStudents;
          const heightPct = Math.max(10, Math.round((value / maxVal) * 100));
          const color = CLASS_COLORS[d.kelas] || '#0f52ba';
          const barBg = isVibrant
            ? VIBRANT_BAR_GRADIENTS[idx % VIBRANT_BAR_GRADIENTS.length]
            : color;
          const isHovered = hoveredClass === d.kelas;

          const baseHeightPct = Math.max(8, Math.round(heightPct * 0.84));
          return (
            <div
              key={d.kelas}
              onMouseEnter={() => setHoveredClass(d.kelas)}
              onMouseLeave={() => setHoveredClass(null)}
              className="flex h-full min-w-[38px] flex-1 flex-col items-center justify-end gap-1.5"
            >
              <motion.span
                animate={shouldReduceMotion ? false : { y: [0, -3, 0] }}
                transition={{
                  duration: 2.3,
                  delay: (idx % 6) * 0.16,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
                className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums"
              >
                {barMetric === 'attendance' ? `${d.attendancePct}%` : d.activeStudents}
              </motion.span>
              <div
                className={`flex h-36 w-full items-end justify-center rounded-lg px-1 ${
                  isVibrant ? 'bg-slate-50' : 'bg-slate-50/80'
                }`}
              >
                <motion.div
                  initial={shouldReduceMotion ? false : { height: '0%' }}
                  animate={
                    shouldReduceMotion
                      ? { height: `${heightPct}%` }
                      : { height: [`${baseHeightPct}%`, `${heightPct}%`, `${baseHeightPct}%`] }
                  }
                  transition={{
                    duration: 2.3,
                    delay: (idx % 6) * 0.16,
                    repeat: shouldReduceMotion ? 0 : Infinity,
                    ease: 'easeInOut',
                  }}
                  style={{
                    background: barBg,
                    opacity: hoveredClass && !isHovered ? 0.45 : 1,
                  }}
                  className="w-full max-w-[30px] rounded-t-md transition-opacity duration-200"
                />
              </div>
              <span className="text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                {d.kelas}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
