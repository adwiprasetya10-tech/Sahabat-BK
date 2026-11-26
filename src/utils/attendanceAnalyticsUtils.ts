import { CLASS_COLORS } from '../data/seedData';
import { AttendanceCode, AttendanceRecord, Student } from '../types';

export interface DailyClassAttendancePoint {
  date: string;
  label: string;
  pct: number;
  hadir: number;
  total: number;
}

export interface ClassMonthlyAttendanceSummary {
  kelas: string;
  color: string;
  activeStudents: number;
  totalRecords: number;
  counts: Record<AttendanceCode, number>;
  attendancePct: number;
  trendDelta: number | null;
  trendDirection: 'up' | 'down' | 'flat' | null;
  dailyPoints: DailyClassAttendancePoint[];
}

export interface MonthlyAttendance30DaySummary {
  startDate: string;
  endDate: string;
  dates: string[];
  overallSeries: DailyClassAttendancePoint[];
  overallPct: number;
  totalRecords: number;
  counts: Record<AttendanceCode, number>;
  classSummaries: ClassMonthlyAttendanceSummary[];
  bestClass: { kelas: string; pct: number } | null;
  attentionClass: { kelas: string; pct: number } | null;
}

const FALLBACK_LINE_COLORS = [
  '#0f52ba',
  '#059669',
  '#d97706',
  '#7c3aed',
  '#e11d48',
  '#0891b2',
  '#4f46e5',
  '#15803d',
  '#c2410c',
  '#9333ea',
];

function formatShortDateLabel(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

function toLocalIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeTrendFromPoints(points: DailyClassAttendancePoint[]): {
  trendDelta: number | null;
  trendDirection: 'up' | 'down' | 'flat' | null;
} {
  if (points.length === 0) return { trendDelta: null, trendDirection: null };
  if (points.length === 1) return { trendDelta: 0, trendDirection: 'flat' };
  const mid = Math.floor(points.length / 2);
  const firstHalf = points.slice(0, mid);
  const secondHalf = points.slice(mid);
  const avg = (arr: DailyClassAttendancePoint[]) =>
    arr.reduce((sum, p) => sum + p.pct, 0) / Math.max(1, arr.length);
  const delta = Math.round(avg(secondHalf) - avg(firstHalf));
  const trendDirection: 'up' | 'down' | 'flat' =
    delta > 1 ? 'up' : delta < -1 ? 'down' : 'flat';
  return { trendDelta: delta, trendDirection };
}

export function buildLast30DaysAttendanceSummary(params: {
  attendance: AttendanceRecord[];
  students: Student[];
  targetClasses: string[];
}): MonthlyAttendance30DaySummary {
  const { attendance, students, targetClasses } = params;

  const todayIso = toLocalIsoDate(new Date());
  const scopedAttendance = attendance.filter((a) =>
    targetClasses.includes(a.kelas)
  );
  const latestRecordDate = scopedAttendance.reduce(
    (max, r) => (r.date > max ? r.date : max),
    ''
  );
  const endDate =
    latestRecordDate && latestRecordDate > todayIso ? latestRecordDate : todayIso;
  const endDt = new Date(`${endDate}T00:00:00`);
  const startDt = new Date(endDt);
  startDt.setDate(startDt.getDate() - 29);
  const startDate = toLocalIsoDate(startDt);

  const windowRecords = scopedAttendance.filter(
    (r) => r.date >= startDate && r.date <= endDate
  );

  const dateSet = new Set<string>();
  windowRecords.forEach((r) => dateSet.add(r.date));
  const dates = Array.from(dateSet).sort();

  const overallCounts: Record<AttendanceCode, number> = {
    H: 0,
    S: 0,
    I: 0,
    A: 0,
    D: 0,
  };
  windowRecords.forEach((r) => {
    overallCounts[r.status] = (overallCounts[r.status] || 0) + 1;
  });
  const totalRecords = windowRecords.length;
  const overallPct =
    totalRecords > 0 ? Math.round((overallCounts.H / totalRecords) * 100) : 0;

  const overallSeries: DailyClassAttendancePoint[] = dates.map((d) => {
    const recs = windowRecords.filter((r) => r.date === d);
    const hadir = recs.filter((r) => r.status === 'H').length;
    const total = recs.length;
    return {
      date: d,
      label: formatShortDateLabel(d),
      pct: total > 0 ? Math.round((hadir / total) * 100) : 0,
      hadir,
      total,
    };
  });

  const classSummaries: ClassMonthlyAttendanceSummary[] = targetClasses.map(
    (kelas, idx) => {
      const clsRecs = windowRecords.filter((r) => r.kelas === kelas);
      const clsStudents = students.filter(
        (s) => s.kelas === kelas && s.status === 'Aktif'
      ).length;
      const counts: Record<AttendanceCode, number> = {
        H: 0,
        S: 0,
        I: 0,
        A: 0,
        D: 0,
      };
      clsRecs.forEach((r) => {
        counts[r.status] = (counts[r.status] || 0) + 1;
      });
      const clsTotal = clsRecs.length;
      const attendancePct =
        clsTotal > 0 ? Math.round((counts.H / clsTotal) * 100) : 0;

      const clsDates = Array.from(new Set(clsRecs.map((r) => r.date))).sort();
      const dailyPoints: DailyClassAttendancePoint[] = clsDates.map((d) => {
        const dayRecs = clsRecs.filter((r) => r.date === d);
        const hadir = dayRecs.filter((r) => r.status === 'H').length;
        const total = dayRecs.length;
        return {
          date: d,
          label: formatShortDateLabel(d),
          pct: total > 0 ? Math.round((hadir / total) * 100) : 0,
          hadir,
          total,
        };
      });

      const { trendDelta, trendDirection } = computeTrendFromPoints(dailyPoints);

      return {
        kelas,
        color:
          CLASS_COLORS[kelas] ||
          FALLBACK_LINE_COLORS[idx % FALLBACK_LINE_COLORS.length],
        activeStudents: clsStudents,
        totalRecords: clsTotal,
        counts,
        attendancePct,
        trendDelta,
        trendDirection,
        dailyPoints,
      };
    }
  );

  const classesWithData = classSummaries.filter((c) => c.totalRecords > 0);
  const sortedByPct = [...classesWithData].sort(
    (a, b) => b.attendancePct - a.attendancePct
  );
  const bestClass =
    sortedByPct.length > 0
      ? { kelas: sortedByPct[0].kelas, pct: sortedByPct[0].attendancePct }
      : null;
  const attentionClass =
    sortedByPct.length > 1
      ? {
          kelas: sortedByPct[sortedByPct.length - 1].kelas,
          pct: sortedByPct[sortedByPct.length - 1].attendancePct,
        }
      : sortedByPct.length === 1
      ? { kelas: sortedByPct[0].kelas, pct: sortedByPct[0].attendancePct }
      : null;

  return {
    startDate,
    endDate,
    dates,
    overallSeries,
    overallPct,
    totalRecords,
    counts: overallCounts,
    classSummaries,
    bestClass,
    attentionClass,
  };
}

export function renderMonthlyAttendanceChartToDataUrl(
  summary: MonthlyAttendance30DaySummary
): string | null {
  if (typeof document === 'undefined') return null;

  const totalClasses = summary.classSummaries.length;
  const cols = totalClasses > 12 ? 3 : totalClasses > 4 ? 2 : 1;
  const rowsCount = Math.max(1, Math.ceil(totalClasses / cols));
  const rowHeight = 32;
  const trendBoxH = 228;
  const classesBoxH = Math.max(115, 52 + rowsCount * rowHeight + 16);

  const width = 1200;
  const height = 98 + trendBoxH + 18 + classesBoxH + 24;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px Helvetica, Arial, sans-serif';
  ctx.fillText(
    'RINGKASAN GRAFIS PERFORMA KEHADIRAN BULANAN (30 HARI TERAKHIR)',
    28,
    34
  );
  ctx.fillStyle = '#475569';
  ctx.font = '13px Helvetica, Arial, sans-serif';
  ctx.fillText(
    `Periode: ${summary.startDate} s.d. ${summary.endDate}  ·  Rata-rata: ${
      summary.totalRecords > 0 ? `${summary.overallPct}%` : '-'
    }  ·  Hadir: ${summary.counts.H}  Sakit: ${summary.counts.S}  Izin: ${summary.counts.I}  Alpha: ${summary.counts.A}  Dispensasi: ${summary.counts.D}  ·  Total: ${summary.totalRecords}`,
    28,
    56
  );

  // Stacked composition bar below header
  const compX = 28;
  const compY = 66;
  const compW = width - 56;
  const compH = 12;
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(compX, compY, compW, compH);
  if (summary.totalRecords > 0) {
    const segments: Array<{ count: number; color: string }> = [
      { count: summary.counts.H, color: '#059669' },
      { count: summary.counts.D, color: '#0284c7' },
      { count: summary.counts.I, color: '#4f46e5' },
      { count: summary.counts.S, color: '#d97706' },
      { count: summary.counts.A, color: '#e11d48' },
    ];
    let sx = compX;
    segments.forEach((seg) => {
      if (seg.count <= 0) return;
      const sw = (seg.count / summary.totalRecords) * compW;
      ctx.fillStyle = seg.color;
      ctx.fillRect(sx, compY, sw, compH);
      sx += sw;
    });
  }

  // Top Panel: 30-day Daily Trend Chart (Full Width)
  const leftX = 28;
  const leftY = 96;
  const leftW = width - 56;
  const leftH = trendBoxH;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(leftX, leftY, leftW, leftH);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(leftX, leftY, leftW, leftH);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(
    'Tren Kehadiran Harian per Kelas & Rata-Rata (30 Hari Terakhir)',
    leftX + 16,
    leftY + 26
  );

  const plotX = leftX + 52;
  const plotY = leftY + 44;
  const plotW = leftW - 76;
  const plotH = leftH - 78;

  [0, 25, 50, 75, 100].forEach((val) => {
    const gy = plotY + ((100 - val) / 100) * plotH;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '11px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${val}%`, plotX - 8, gy + 4);
  });

  // Target 90% dashed line
  const targetY = plotY + ((100 - 90) / 100) * plotH;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(plotX, targetY);
  ctx.lineTo(plotX + plotW, targetY);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#059669';
  ctx.font = 'bold 10px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('Target 90%', plotX + plotW, targetY - 4);
  ctx.textAlign = 'left';

  if (summary.overallSeries.length > 0) {
    const dateIdxMap = new Map<string, number>();
    summary.dates.forEach((d, i) => dateIdxMap.set(d, i));

    // Per-class subtle curves
    summary.classSummaries.forEach((cls) => {
      if (cls.dailyPoints.length < 2) return;
      ctx.beginPath();
      cls.dailyPoints.forEach((pt, idx) => {
        const gIdx = dateIdxMap.get(pt.date) ?? idx;
        const px =
          summary.dates.length <= 1
            ? plotX + plotW / 2
            : plotX + (gIdx / (summary.dates.length - 1)) * plotW;
        const py =
          plotY + ((100 - Math.max(0, Math.min(100, pt.pct))) / 100) * plotH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = cls.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });

    const pts = summary.overallSeries.map((p, idx) => {
      const x =
        summary.overallSeries.length === 1
          ? plotX + plotW / 2
          : plotX + (idx / (summary.overallSeries.length - 1)) * plotW;
      const y = plotY + ((100 - Math.max(0, Math.min(100, p.pct))) / 100) * plotH;
      return { ...p, x, y };
    });

    if (pts.length > 1) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, plotY + plotH);
      pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
      ctx.lineTo(pts[pts.length - 1].x, plotY + plotH);
      ctx.closePath();
      ctx.fillStyle = 'rgba(15, 118, 110, 0.14)';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    pts.forEach((pt, idx) => {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f766e';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const showTick =
        pts.length <= 10 ||
        idx === 0 ||
        idx === pts.length - 1 ||
        idx % Math.ceil(pts.length / 8) === 0;
      if (showTick) {
        ctx.fillStyle = '#475569';
        ctx.font = '10px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(pt.label, pt.x, plotY + plotH + 18);
      }
    });
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Belum ada catatan kehadiran pada 30 hari terakhir',
      plotX + plotW / 2,
      plotY + plotH / 2
    );
    ctx.textAlign = 'left';
  }

  // Bottom Panel: Per-Class 30-day Performance Bars (All Classes Visible)
  const rightX = 28;
  const rightY = leftY + leftH + 18;
  const rightW = width - 56;
  const rightH = classesBoxH;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(rightX, rightY, rightW, rightH);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(rightX, rightY, rightW, rightH);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px Helvetica, Arial, sans-serif';
  ctx.fillText(
    `Performa & Tren Kehadiran per Kelas (30 Hari) — ${totalClasses} Kelas`,
    rightX + 16,
    rightY + 26
  );

  if (summary.classSummaries.length > 0) {
    const colGap = 22;
    const innerPad = 16;
    const colW = (rightW - innerPad * 2 - colGap * (cols - 1)) / cols;
    const barAreaTop = rightY + 46;

    summary.classSummaries.forEach((cls, idx) => {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      const cellX = rightX + innerPad + colIdx * (colW + colGap);
      const ry = barAreaTop + rowIdx * rowHeight;

      ctx.fillStyle = cls.color;
      ctx.beginPath();
      ctx.arc(cellX + 4, ry + 11, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 11px Helvetica, Arial, sans-serif';
      ctx.fillText(cls.kelas, cellX + 13, ry + 14);

      const labelW = 86;
      const pctW = 88;
      const barX = cellX + labelW;
      const barW = Math.max(40, colW - labelW - pctW);
      const barH = 10;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(barX, ry + 6, barW, barH);

      const fillW =
        cls.totalRecords > 0
          ? Math.max(4, Math.round((cls.attendancePct / 100) * barW))
          : 0;
      ctx.fillStyle =
        cls.attendancePct >= 90
          ? '#059669'
          : cls.attendancePct >= 75
          ? '#d97706'
          : '#e11d48';
      if (fillW > 0) {
        ctx.fillRect(barX, ry + 6, fillW, barH);
      }

      const trendText =
        cls.trendDirection === 'up' && cls.trendDelta !== null
          ? `▲+${cls.trendDelta}%`
          : cls.trendDirection === 'down' && cls.trendDelta !== null
          ? `▼${cls.trendDelta}%`
          : cls.trendDirection === 'flat'
          ? '• Stabil'
          : '';

      ctx.fillStyle =
        cls.trendDirection === 'up'
          ? '#059669'
          : cls.trendDirection === 'down'
          ? '#e11d48'
          : '#64748b';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        cls.totalRecords > 0 ? `${cls.attendancePct}% ${trendText}`.trim() : '-',
        cellX + colW,
        ry + 14
      );
      ctx.textAlign = 'left';
    });
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Tidak ada data kelas pada filter ini',
      rightX + rightW / 2,
      rightY + rightH / 2
    );
    ctx.textAlign = 'left';
  }

  return canvas.toDataURL('image/png');
}
