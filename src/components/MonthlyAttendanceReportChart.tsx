import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Minus,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  ClassMonthlyAttendanceSummary,
  MonthlyAttendance30DaySummary,
} from '../utils/attendanceAnalyticsUtils';

interface MonthlyAttendanceReportChartProps {
  summary: MonthlyAttendance30DaySummary;
  activeClassFilter: string;
}

const MiniClassSparkline: React.FC<{
  cls: ClassMonthlyAttendanceSummary;
}> = ({ cls }) => {
  const pts = cls.dailyPoints;
  if (pts.length === 0) {
    return (
      <svg
        viewBox="0 0 64 20"
        className="h-5 w-16 shrink-0"
        aria-hidden="true"
      >
        <line
          x1="2"
          y1="10"
          x2="62"
          y2="10"
          stroke="#cbd5e1"
          strokeDasharray="2 2"
          strokeWidth="1.2"
        />
      </svg>
    );
  }

  const coords = pts.map((p, idx) => {
    const x = pts.length === 1 ? 32 : 3 + (idx / (pts.length - 1)) * 58;
    const y = 3 + ((100 - Math.max(0, Math.min(100, p.pct))) / 100) * 14;
    return { x, y };
  });

  const polyline = coords
    .map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(' ');
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox="0 0 64 20"
      className="h-5 w-16 shrink-0"
      aria-label={`Sparkline tren ${cls.kelas}`}
    >
      {coords.length > 1 && (
        <polyline
          fill="none"
          stroke={cls.color}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
      )}
      <circle cx={last.x} cy={last.y} r="2.3" fill={cls.color} />
    </svg>
  );
};

export const MonthlyAttendanceReportChart: React.FC<
  MonthlyAttendanceReportChartProps
> = ({ summary, activeClassFilter }) => {
  const [focusedClass, setFocusedClass] = useState<string | null>(null);
  const [hoveredDateIdx, setHoveredDateIdx] = useState<number | null>(null);

  const effectiveFocusClass =
    activeClassFilter !== 'ALL' ? activeClassFilter : focusedClass;

  const focusedSummary = useMemo(() => {
    if (!effectiveFocusClass) return null;
    return (
      summary.classSummaries.find((c) => c.kelas === effectiveFocusClass) ||
      null
    );
  }, [summary.classSummaries, effectiveFocusClass]);

  const activeSeries = useMemo(() => {
    if (focusedSummary && focusedSummary.dailyPoints.length > 0) {
      return focusedSummary.dailyPoints;
    }
    return summary.overallSeries;
  }, [focusedSummary, summary.overallSeries]);

  const svgChart = useMemo(() => {
    const width = 620;
    const height = 228;
    const padLeft = 38;
    const padRight = 18;
    const padTop = 24;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    const allDates = summary.dates;
    const mapX = (date: string) => {
      if (allDates.length <= 1) return padLeft + innerW / 2;
      const idx = allDates.indexOf(date);
      if (idx === -1) return padLeft;
      return padLeft + (idx / (allDates.length - 1)) * innerW;
    };
    const mapY = (pct: number) =>
      padTop + ((100 - Math.max(0, Math.min(100, pct))) / 100) * innerH;

    const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
      if (pts.length === 0) return '';
      let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        const cpX = ((p0.x + p1.x) / 2).toFixed(1);
        d += ` C ${cpX} ${p0.y.toFixed(1)}, ${cpX} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
      }
      return d;
    };

    const classLines = summary.classSummaries
      .filter((c) => c.dailyPoints.length > 0)
      .map((c) => {
        const pts = c.dailyPoints.map((pt) => ({
          ...pt,
          x: mapX(pt.date),
          y: mapY(pt.pct),
        }));
        return {
          kelas: c.kelas,
          color: c.color,
          path: buildSmoothPath(pts),
          pts,
        };
      });

    const primaryPts = activeSeries.map((pt) => ({
      ...pt,
      x: mapX(pt.date),
      y: mapY(pt.pct),
    }));
    const primaryLinePath = buildSmoothPath(primaryPts);
    const baseY = (padTop + innerH).toFixed(1);
    const primaryAreaPath =
      primaryPts.length > 1
        ? `${primaryLinePath} L ${primaryPts[primaryPts.length - 1].x.toFixed(1)} ${baseY} L ${primaryPts[0].x.toFixed(1)} ${baseY} Z`
        : '';

    const target90Y = mapY(90);

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      innerW,
      innerH,
      target90Y,
      classLines,
      primaryPts,
      primaryLinePath,
      primaryAreaPath,
    };
  }, [summary.dates, summary.classSummaries, activeSeries]);

  const activePoint =
    hoveredDateIdx !== null && svgChart.primaryPts[hoveredDateIdx]
      ? svgChart.primaryPts[hoveredDateIdx]
      : svgChart.primaryPts.length > 0
      ? svgChart.primaryPts[svgChart.primaryPts.length - 1]
      : null;

  const classesWithRecords = summary.classSummaries.filter(
    (c) => c.totalRecords > 0
  );

  const isManyClasses = summary.classSummaries.length > 6;

  const compositionItems = useMemo(() => {
    const total = summary.totalRecords;
    const raw = [
      { key: 'H', label: 'Hadir', count: summary.counts.H, color: '#059669' },
      { key: 'D', label: 'Dispensasi', count: summary.counts.D, color: '#0284c7' },
      { key: 'I', label: 'Izin', count: summary.counts.I, color: '#4f46e5' },
      { key: 'S', label: 'Sakit', count: summary.counts.S, color: '#d97706' },
      { key: 'A', label: 'Alpha', count: summary.counts.A, color: '#e11d48' },
    ];
    return raw.map((item) => ({
      ...item,
      pct: total > 0 ? Math.round((item.count / total) * 100) : 0,
    }));
  }, [summary.counts, summary.totalRecords]);

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2.5">
        <div>
          <h4 className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-wide text-slate-900">
            <TrendingUp className="h-4 w-4 text-teal-700" />
            Ringkasan Grafis Performa Kehadiran Bulanan (30 Hari Terakhir)
          </h4>
          <p className="mt-0.5 text-[11px] text-slate-600">
            Periode <span className="font-mono font-semibold">{summary.startDate}</span> s.d.{' '}
            <span className="font-mono font-semibold">{summary.endDate}</span>
            {focusedSummary
              ? ` · Fokus Tren: Kelas ${focusedSummary.kelas}`
              : ' · Klik nama kelas untuk menyorot tren harian kelas tersebut'}
          </p>
        </div>

        {focusedClass && activeClassFilter === 'ALL' && (
          <button
            type="button"
            onClick={() => setFocusedClass(null)}
            className="no-print rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
          >
            Tampilkan Semua Kelas
          </button>
        )}
      </div>

      {/* 4 Compact Summary Strip */}
      <div className="mb-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Rata-Rata 30 Hari</span>
            <Activity className="h-3.5 w-3.5 text-teal-600" />
          </div>
          <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
            {summary.totalRecords > 0 ? `${summary.overallPct}%` : '-'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <span>Total Presensi</span>
            <Users className="h-3.5 w-3.5 text-blue-600" />
          </div>
          <div className="mt-0.5 font-mono text-base font-bold text-slate-900 tabular-nums">
            {summary.totalRecords}{' '}
            <span className="text-[10px] font-normal text-slate-500">
              ({summary.dates.length} hari)
            </span>
          </div>
        </div>

        <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
            <span>Kelas Tertinggi</span>
            <Award className="h-3.5 w-3.5 text-emerald-600" />
          </div>
          <div className="mt-0.5 truncate font-mono text-sm font-bold text-emerald-900 tabular-nums">
            {summary.bestClass
              ? `${summary.bestClass.kelas} (${summary.bestClass.pct}%)`
              : '-'}
          </div>
        </div>

        <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-800">
            Perlu Perhatian
          </div>
          <div className="mt-0.5 truncate font-mono text-sm font-bold text-amber-900 tabular-nums">
            {summary.attentionClass
              ? `${summary.attentionClass.kelas} (${summary.attentionClass.pct}%)`
              : '-'}
          </div>
        </div>
      </div>

      {/* 30-Day Composition Stacked Bar */}
      <div className="mb-4 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="font-bold text-slate-800">
            Proporsi Status Kehadiran 30 Hari Terakhir
          </span>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-600 tabular-nums">
            {compositionItems.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}:{' '}
                <strong className="text-slate-900">{item.count}</strong>
                {summary.totalRecords > 0 ? ` (${item.pct}%)` : ''}
              </span>
            ))}
          </div>
        </div>
        <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
          {summary.totalRecords > 0 &&
            compositionItems.map((item) =>
              item.count > 0 ? (
                <div
                  key={item.key}
                  style={{
                    width: `${(item.count / summary.totalRecords) * 100}%`,
                    backgroundColor: item.color,
                  }}
                  title={`${item.label}: ${item.count} (${item.pct}%)`}
                />
              ) : null
            )}
        </div>
      </div>

      {/* Main Chart Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Top/Left: Multi-Class 30-Day Trend Line Chart */}
        <div
          className={`rounded-lg border border-slate-200 bg-white p-3.5 ${
            isManyClasses ? 'lg:col-span-12' : 'lg:col-span-7'
          }`}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-xs font-bold text-slate-900">
                {focusedSummary
                  ? `Tren Kehadiran Harian Kelas ${focusedSummary.kelas}`
                  : 'Tren Kehadiran Harian 30 Hari Terakhir'}
              </h5>
              <p className="text-[11px] text-slate-500">
                {focusedSummary
                  ? `${focusedSummary.dailyPoints.length} hari pertemuan · Rata-rata ${focusedSummary.attendancePct}%`
                  : `Garis utama rata-rata ${classesWithRecords.length} kelas terdata · Garis putus hijau = target 90%`}
              </p>
            </div>
            {activePoint && (
              <div className="rounded-md border border-teal-200 bg-teal-50/70 px-2.5 py-1 text-right">
                <div className="font-mono text-xs font-bold text-teal-800 tabular-nums">
                  {activePoint.pct}%
                </div>
                <div className="font-mono text-[10px] text-slate-600 whitespace-nowrap">
                  {activePoint.label} · {activePoint.hadir}/{activePoint.total}
                </div>
              </div>
            )}
          </div>

          {svgChart.primaryPts.length === 0 ? (
            <div className="flex h-44 items-center justify-center text-xs text-slate-400">
              Belum ada data kehadiran tercatat pada 30 hari terakhir.
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
              className="h-56 w-full select-none"
              role="img"
              aria-label="Grafik tren kehadiran 30 hari terakhir"
            >
              <defs>
                <linearGradient id="reportAttArea" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={focusedSummary ? focusedSummary.color : '#0f766e'}
                    stopOpacity="0.22"
                  />
                  <stop
                    offset="100%"
                    stopColor={focusedSummary ? focusedSummary.color : '#0f766e'}
                    stopOpacity="0.02"
                  />
                </linearGradient>
              </defs>

              {[0, 25, 50, 75, 100].map((val) => {
                const y =
                  svgChart.padTop + ((100 - val) / 100) * svgChart.innerH;
                return (
                  <g key={val}>
                    <line
                      x1={svgChart.padLeft}
                      y1={y}
                      x2={svgChart.width - svgChart.padRight}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray={val === 0 ? undefined : '3 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={svgChart.padLeft - 6}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="9.5"
                      fill="#64748b"
                      fontFamily="var(--font-mono)"
                    >
                      {val}%
                    </text>
                  </g>
                );
              })}

              {/* 90% Target Threshold Line */}
              <line
                x1={svgChart.padLeft}
                y1={svgChart.target90Y}
                x2={svgChart.width - svgChart.padRight}
                y2={svgChart.target90Y}
                stroke="#10b981"
                strokeDasharray="5 4"
                strokeWidth="1.2"
              />
              <text
                x={svgChart.width - svgChart.padRight}
                y={svgChart.target90Y - 4}
                textAnchor="end"
                fontSize="9"
                fontWeight="700"
                fill="#059669"
              >
                Target 90%
              </text>

              {/* Background subtle class lines when showing all classes */}
              {!focusedSummary &&
                svgChart.classLines.map((cl) =>
                  cl.pts.length > 1 ? (
                    <path
                      key={cl.kelas}
                      d={cl.path}
                      fill="none"
                      stroke={cl.color}
                      strokeOpacity="0.38"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    />
                  ) : cl.pts.length === 1 ? (
                    <circle
                      key={cl.kelas}
                      cx={cl.pts[0].x}
                      cy={cl.pts[0].y}
                      r="3"
                      fill={cl.color}
                      fillOpacity="0.65"
                    />
                  ) : null
                )}

              {/* Primary focused or overall area + curve */}
              {svgChart.primaryPts.length > 1 && (
                <path d={svgChart.primaryAreaPath} fill="url(#reportAttArea)" />
              )}
              {svgChart.primaryPts.length > 1 && (
                <path
                  d={svgChart.primaryLinePath}
                  fill="none"
                  stroke={focusedSummary ? focusedSummary.color : '#0f766e'}
                  strokeWidth="2.6"
                  strokeLinecap="round"
                />
              )}

              {activePoint && (
                <line
                  x1={activePoint.x}
                  y1={activePoint.y}
                  x2={activePoint.x}
                  y2={svgChart.padTop + svgChart.innerH}
                  stroke="#99f6e4"
                  strokeDasharray="3 3"
                  strokeWidth="1.2"
                />
              )}

              {svgChart.primaryPts.map((pt, idx) => {
                const isSelected =
                  hoveredDateIdx === idx ||
                  (hoveredDateIdx === null &&
                    idx === svgChart.primaryPts.length - 1);
                const showLabel =
                  svgChart.primaryPts.length <= 8 ||
                  idx === 0 ||
                  idx === svgChart.primaryPts.length - 1 ||
                  idx % Math.ceil(svgChart.primaryPts.length / 7) === 0;
                const strokeColor = focusedSummary
                  ? focusedSummary.color
                  : '#0f766e';

                return (
                  <g
                    key={pt.date}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredDateIdx(idx)}
                    onMouseLeave={() => setHoveredDateIdx(null)}
                  >
                    {showLabel && (
                      <text
                        x={pt.x}
                        y={svgChart.height - 8}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill={isSelected ? strokeColor : '#64748b'}
                        fontWeight={isSelected ? '700' : '500'}
                        fontFamily="var(--font-mono)"
                      >
                        {pt.label}
                      </text>
                    )}
                    <circle cx={pt.x} cy={pt.y} r={12} fill="transparent" />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 4.8 : 3.2}
                      fill={isSelected ? strokeColor : '#ffffff'}
                      stroke={strokeColor}
                      strokeWidth="2"
                    />
                  </g>
                );
              })}
            </svg>
          )}

          {/* Active Class Curve Legend */}
          {classesWithRecords.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
              <span className="text-[10px] font-semibold text-slate-500">
                Legenda Garis Kelas:
              </span>
              {classesWithRecords.map((cls) => {
                const isFocused = effectiveFocusClass === cls.kelas;
                return (
                  <button
                    key={cls.kelas}
                    type="button"
                    onClick={() => {
                      if (activeClassFilter !== 'ALL') return;
                      setFocusedClass((prev) =>
                        prev === cls.kelas ? null : cls.kelas
                      );
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                      isFocused
                        ? 'border-teal-500 bg-teal-50 text-teal-900'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: cls.color }}
                    />
                    {cls.kelas}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom/Right: Per-Class 30-Day Performance & Trend Cards (All Classes Visible) */}
        <div
          className={`rounded-lg border border-slate-200 bg-white p-3.5 ${
            isManyClasses ? 'lg:col-span-12' : 'lg:col-span-5'
          }`}
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h5 className="text-xs font-bold text-slate-900">
              Performa & Tren per Kelas (30 Hari)
            </h5>
            <span className="font-mono text-[10px] text-slate-500">
              {summary.classSummaries.length} kelas · {classesWithRecords.length} terdata aktif
            </span>
          </div>

          <div
            className={
              isManyClasses
                ? 'grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3'
                : 'space-y-2'
            }
          >
            {summary.classSummaries.map((cls) => {
              const isFocused = effectiveFocusClass === cls.kelas;
              const barColor =
                cls.totalRecords === 0
                  ? '#cbd5e1'
                  : cls.attendancePct >= 90
                  ? '#059669'
                  : cls.attendancePct >= 75
                  ? '#d97706'
                  : '#e11d48';

              return (
                <button
                  key={cls.kelas}
                  type="button"
                  onClick={() => {
                    if (activeClassFilter !== 'ALL') return;
                    setFocusedClass((prev) =>
                      prev === cls.kelas ? null : cls.kelas
                    );
                  }}
                  className={`w-full rounded-md border px-2.5 py-2 text-left transition-colors ${
                    isFocused
                      ? 'border-teal-400 bg-teal-50/70'
                      : 'border-slate-200/80 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cls.color }}
                      />
                      Kelas {cls.kelas}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {cls.trendDirection === 'up' && cls.trendDelta !== null && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-emerald-800">
                          <ArrowUpRight className="h-2.5 w-2.5" />+{cls.trendDelta}%
                        </span>
                      )}
                      {cls.trendDirection === 'down' && cls.trendDelta !== null && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-rose-800">
                          <ArrowDownRight className="h-2.5 w-2.5" />{cls.trendDelta}%
                        </span>
                      )}
                      {cls.trendDirection === 'flat' && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">
                          <Minus className="h-2.5 w-2.5" />Stabil
                        </span>
                      )}
                      <strong className="font-mono text-xs text-slate-900 tabular-nums">
                        {cls.totalRecords > 0 ? `${cls.attendancePct}%` : '-'}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${cls.totalRecords > 0 ? Math.max(4, cls.attendancePct) : 0}%`,
                            backgroundColor: barColor,
                          }}
                        />
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                        H:{cls.counts.H} S:{cls.counts.S} I:{cls.counts.I} A:{cls.counts.A}
                        {cls.counts.D > 0 ? ` D:${cls.counts.D}` : ''}
                      </div>
                    </div>

                    <MiniClassSparkline cls={cls} />
                  </div>
                </button>
              );
            })}
            {summary.classSummaries.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-400">
                Tidak ada kelas pada cakupan ini.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
