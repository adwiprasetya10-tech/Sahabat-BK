import { AppSettings, PrintOrientation, PrintPaperSize } from '../types';

export interface PaperSizeSpec {
  id: PrintPaperSize;
  label: string;
  shortLabel: string;
  widthMm: number;
  heightMm: number;
  cssSize: string;
  description: string;
}

export const PAPER_SIZE_LIST: PaperSizeSpec[] = [
  {
    id: 'A4',
    label: 'A4 (210 × 297 mm)',
    shortLabel: 'A4',
    widthMm: 210,
    heightMm: 297,
    cssSize: 'A4',
    description: 'Standar resmi surat dinas & laporan sekolah (210 × 297 mm)',
  },
  {
    id: 'F4',
    label: 'F4 / Folio (215 × 330 mm)',
    shortLabel: 'F4 / Folio',
    widthMm: 215,
    heightMm: 330,
    cssSize: '215mm 330mm',
    description: 'Kertas HVS Folio Indonesia untuk rapor, jurnal & arsip BK (215 × 330 mm)',
  },
  {
    id: 'Letter',
    label: 'Letter / Kuarto (216 × 279 mm)',
    shortLabel: 'Letter',
    widthMm: 215.9,
    heightMm: 279.4,
    cssSize: 'letter',
    description: 'Ukuran Kuarto / US Letter (215,9 × 279,4 mm)',
  },
  {
    id: 'Legal',
    label: 'Legal (216 × 356 mm)',
    shortLabel: 'Legal',
    widthMm: 215.9,
    heightMm: 355.6,
    cssSize: 'legal',
    description: 'Kertas panjang untuk tabel lebar & matrik rekap (215,9 × 355,6 mm)',
  },
  {
    id: 'A5',
    label: 'A5 (148 × 210 mm)',
    shortLabel: 'A5',
    widthMm: 148,
    heightMm: 210,
    cssSize: 'A5',
    description: 'Ukuran ringkas / kartu panggilan siswa (148 × 210 mm)',
  },
  {
    id: 'B5',
    label: 'B5 / JIS B5 (176 × 250 mm)',
    shortLabel: 'B5',
    widthMm: 176,
    heightMm: 250,
    cssSize: 'B5',
    description: 'Ukuran buku agenda & jurnal sedang (176 × 250 mm)',
  },
];

export const PAPER_SIZE_META: Record<PrintPaperSize, PaperSizeSpec> =
  PAPER_SIZE_LIST.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<PrintPaperSize, PaperSizeSpec>);

export const VALID_PAPER_SIZES: PrintPaperSize[] = PAPER_SIZE_LIST.map((p) => p.id);

export function resolvePaperSize(
  settings?: Partial<AppSettings> | null,
  override?: PrintPaperSize | null
): PrintPaperSize {
  const candidate = override || settings?.printPaperSize;
  if (candidate && VALID_PAPER_SIZES.includes(candidate)) {
    return candidate;
  }
  return 'A4';
}

export function getPaperDimensionsLabel(
  paperSize: PrintPaperSize,
  orientation: PrintOrientation
): string {
  const spec = PAPER_SIZE_META[paperSize] || PAPER_SIZE_META.A4;
  const w = orientation === 'landscape' ? Math.round(spec.heightMm) : Math.round(spec.widthMm);
  const h = orientation === 'landscape' ? Math.round(spec.widthMm) : Math.round(spec.heightMm);
  const orientLabel = orientation === 'landscape' ? 'Landscape' : 'Portrait';
  return `${spec.shortLabel} · ${orientLabel} (${w} × ${h} mm)`;
}
