import type {
  AppSettings,
  Counselor,
  PrintVisibilityOptions,
  ReportDateMode,
  SignatureLayoutConfig,
  SignatureLine,
  UserAccount,
} from '../types.ts';

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIndonesianDate(input?: Date | string): string {
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoMatch) {
      const year = Number(isoMatch[1]);
      const monthIdx = Number(isoMatch[2]) - 1;
      const day = Number(isoMatch[3]);
      if (monthIdx >= 0 && monthIdx < 12 && day >= 1 && day <= 31) {
        return `${day} ${INDONESIAN_MONTHS[monthIdx]} ${year}`;
      }
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getDate()} ${INDONESIAN_MONTHS[parsed.getMonth()]} ${parsed.getFullYear()}`;
    }
  }
  const date = input instanceof Date && !Number.isNaN(input.getTime()) ? input : new Date();
  return `${date.getDate()} ${INDONESIAN_MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

export function parseIndonesianDateToIso(text?: string): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const match = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(clean);
  if (!match) return '';
  const day = String(Number(match[1])).padStart(2, '0');
  const monthIdx = INDONESIAN_MONTHS.findIndex(
    (m) => m.toLowerCase() === match[2].toLowerCase()
  );
  if (monthIdx < 0) return '';
  const month = String(monthIdx + 1).padStart(2, '0');
  return `${match[3]}-${month}-${day}`;
}

export function resolveReportDateText(
  settings: Pick<AppSettings, 'signDate' | 'reportDateMode'>,
  override?: { mode?: ReportDateMode; customDateText?: string } | null
): string {
  const effectiveMode: ReportDateMode =
    override?.mode || (settings.reportDateMode === 'manual' ? 'manual' : 'auto');
  if (effectiveMode === 'auto') {
    return formatIndonesianDate(new Date());
  }
  const candidate =
    override?.customDateText !== undefined
      ? override.customDateText.trim()
      : (settings.signDate || '').trim();
  return candidate || formatIndonesianDate(new Date());
}

export function formatCityDateLine(city: string, dateText: string): string {
  const cleanCity = (city || '').trim();
  const cleanDate = (dateText || '').trim() || formatIndonesianDate(new Date());
  return cleanCity ? `${cleanCity}, ${cleanDate}` : cleanDate;
}

export const DEFAULT_PRINT_VISIBILITY: PrintVisibilityOptions = {
  showKopSurat: true,
  showLeftBlock: true,
  showRightBlock: true,
  showSignatureImages: true,
  showStamp: true,
};

export function resolvePrintVisibility(
  settings?: Partial<AppSettings> | null,
  override?: Partial<PrintVisibilityOptions> | null
): PrintVisibilityOptions {
  return {
    ...DEFAULT_PRINT_VISIBILITY,
    ...(settings?.printVisibility || {}),
    ...(override || {}),
  };
}

export const SIGNATURE_OVERLAY_BASE_WIDTH_PCT = 13.75;
export const SIGNATURE_BASE_AREA_HEIGHT_PX = 230;
export const SIGNATURE_BASE_AREA_HEIGHT_MM = 60;

export const SIGNATURE_FONT_FAMILIES = [
  'Times New Roman',
  'Tahoma',
  'Verdana',
  'Calibri',
  'Cambria',
  'Arial',
  'Trebuchet MS',
  'Segoe UI',
  'Georgia',
  'Garamond',
  'Book Antiqua',
  'Plus Jakarta Sans',
  'Public Sans',
  'Courier New',
];

function splitLines(text: string, prefix: string, fontFamily = 'Times New Roman'): SignatureLine[] {
  const parts = (text || '').split('\n').filter((l) => l.trim().length > 0);
  if (parts.length === 0) return [];
  return parts.map((line, i) => ({
    id: `${prefix}-${i + 1}`,
    text: line,
    fontFamily,
    fontSize: 12,
    bold: false,
    italic: false,
    underline: false,
    spaceAfterPx: i === parts.length - 1 ? 56 : 2,
  }));
}

function isLegacyDummyRightName(text?: string): boolean {
  const lower = (text || '').toLowerCase();
  return lower.includes('dwi laksmi danisworo');
}

function isLegacyDummyRightNip(text?: string): boolean {
  return (text || '').includes('198405142009022004');
}

export function buildDefaultSignatureLayout(
  settings: Pick<
    AppSettings,
    | 'signCity'
    | 'signDate'
    | 'reportDateMode'
    | 'signLeftTitle'
    | 'signLeftName'
    | 'signLeftNip'
    | 'signRightTitle'
    | 'signRightName'
    | 'signRightNip'
  >
): SignatureLayoutConfig {
  const leftTitleLines = splitLines(settings.signLeftTitle || 'Mengetahui,\nKepala Sekolah', 'sig-l-t');
  if (leftTitleLines.length > 0) {
    leftTitleLines[leftTitleLines.length - 1].spaceAfterPx = 56;
  }

  const resolvedDate = resolveReportDateText(settings);
  const rightDateLine: SignatureLine = {
    id: 'sig-r-date',
    text: formatCityDateLine(settings.signCity || 'Jakarta', resolvedDate),
    fontFamily: 'Times New Roman',
    fontSize: 12,
    bold: false,
    italic: false,
    underline: false,
    spaceAfterPx: 2,
  };
  const rightTitleLines = splitLines(
    settings.signRightTitle || 'Guru Bimbingan & Konseling',
    'sig-r-t'
  );
  if (rightTitleLines.length > 0) {
    rightTitleLines[rightTitleLines.length - 1].spaceAfterPx = 56;
  }

  const cleanRightName =
    settings.signRightName && !isLegacyDummyRightName(settings.signRightName)
      ? settings.signRightName
      : 'Guru Bimbingan & Konseling';
  const cleanRightNip =
    settings.signRightNip && !isLegacyDummyRightNip(settings.signRightNip)
      ? settings.signRightNip
      : 'NIP. -';

  return {
    areaHeightPx: 230,
    leftBlock: {
      xPct: 3,
      yPct: 8,
      widthPct: 40,
      align: 'left',
      lineHeight: 1.35,
      lines: [
        ...leftTitleLines,
        {
          id: 'sig-l-name',
          text: settings.signLeftName || 'Kepala Sekolah',
          fontFamily: 'Times New Roman',
          fontSize: 12,
          bold: true,
          italic: false,
          underline: true,
          spaceAfterPx: 2,
        },
        {
          id: 'sig-l-nip',
          text: settings.signLeftNip || 'NIP. -',
          fontFamily: 'Times New Roman',
          fontSize: 11,
          bold: false,
          italic: false,
          underline: false,
          spaceAfterPx: 0,
        },
      ],
    },
    rightBlock: {
      xPct: 56,
      yPct: 4,
      widthPct: 41,
      align: 'left',
      lineHeight: 1.35,
      lines: [
        rightDateLine,
        ...rightTitleLines,
        {
          id: 'sig-r-name',
          text: cleanRightName,
          fontFamily: 'Times New Roman',
          fontSize: 12,
          bold: true,
          italic: false,
          underline: true,
          spaceAfterPx: 2,
        },
        {
          id: 'sig-r-nip',
          text: cleanRightNip,
          fontFamily: 'Times New Roman',
          fontSize: 11,
          bold: false,
          italic: false,
          underline: false,
          spaceAfterPx: 0,
        },
      ],
    },
    stamp: {
      imageUrl: '',
      xPct: 43,
      yPct: 24,
      scale: 1.0,
      opacity: 0.85,
      rotation: -6,
    },
    leftSignImg: {
      imageUrl: '',
      xPct: 6,
      yPct: 30,
      scale: 0.9,
      opacity: 1,
      rotation: 0,
    },
    rightSignImg: {
      imageUrl: '',
      xPct: 60,
      yPct: 30,
      scale: 0.9,
      opacity: 1,
      rotation: 0,
    },
  };
}

export function resolveSignatureLayout(settings: AppSettings): SignatureLayoutConfig {
  const fallback = buildDefaultSignatureLayout(settings);
  const current = settings.signatureLayout;
  if (!current) return fallback;

  const cleanedRightLines = Array.isArray(current.rightBlock?.lines)
    ? current.rightBlock.lines.map((line) => {
        if (isLegacyDummyRightName(line.text)) {
          return { ...line, text: 'Guru Bimbingan & Konseling' };
        }
        if (isLegacyDummyRightNip(line.text)) {
          return { ...line, text: 'NIP. -' };
        }
        return line;
      })
    : fallback.rightBlock.lines;

  return {
    areaHeightPx: current.areaHeightPx ?? fallback.areaHeightPx,
    leftBlock: {
      ...fallback.leftBlock,
      ...(current.leftBlock || {}),
      lines: Array.isArray(current.leftBlock?.lines)
        ? current.leftBlock.lines
        : fallback.leftBlock.lines,
    },
    rightBlock: {
      ...fallback.rightBlock,
      ...(current.rightBlock || {}),
      lines: cleanedRightLines,
    },
    stamp: { ...fallback.stamp, ...(current.stamp || {}) },
    leftSignImg: { ...fallback.leftSignImg, ...(current.leftSignImg || {}) },
    rightSignImg: { ...fallback.rightSignImg, ...(current.rightSignImg || {}) },
  };
}

export function sanitizeLegacySignatureSettings(settings: AppSettings): AppSettings {
  const nextSignRightName = isLegacyDummyRightName(settings.signRightName)
    ? 'Guru Bimbingan & Konseling'
    : settings.signRightName;
  const nextSignRightNip = isLegacyDummyRightNip(settings.signRightNip)
    ? 'NIP. -'
    : settings.signRightNip;

  const nextLayout = settings.signatureLayout
    ? resolveSignatureLayout({
        ...settings,
        signRightName: nextSignRightName,
        signRightNip: nextSignRightNip,
      })
    : undefined;

  return {
    ...settings,
    signRightName: nextSignRightName,
    signRightNip: nextSignRightNip,
    ...(nextLayout ? { signatureLayout: nextLayout } : {}),
  };
}

function formatSignerNipLabel(rawId: string, role?: UserAccount['role']): string {
  const clean = (rawId || '').trim();
  if (!clean || clean === '-') {
    return role === 'siswa' || role === 'sekretaris' ? 'NIS. -' : 'NIP. -';
  }
  const upper = clean.toUpperCase();
  if (
    upper.startsWith('NIP') ||
    upper.startsWith('NIY') ||
    upper.startsWith('NIS') ||
    upper.startsWith('ID.')
  ) {
    return clean;
  }
  if (role === 'siswa' || role === 'sekretaris') {
    return `NIS. ${clean}`;
  }
  if (/^\d{8,}$/.test(clean)) {
    return `NIP. ${clean}`;
  }
  return `ID. ${clean}`;
}

export function applyActiveUserToSettings(
  settings: AppSettings,
  currentUser?: UserAccount | null,
  counselors?: Counselor[],
  overrideSigner?: {
    title?: string;
    name?: string;
    nip?: string;
    ttdUrl?: string;
  } | null,
  overrideDate?: {
    mode?: ReportDateMode;
    customDateText?: string;
  } | null
): AppSettings {
  const sanitized = sanitizeLegacySignatureSettings(settings);
  const layout = resolveSignatureLayout(sanitized);
  const effectiveDateText = resolveReportDateText(sanitized, overrideDate);
  const cityDateText = formatCityDateLine(sanitized.signCity || '', effectiveDateText);

  const applyDateToLines = (sourceLines: SignatureLine[]): SignatureLine[] => {
    const next = sourceLines.map((l) => ({ ...l }));
    let dateIdx = next.findIndex((l) => l.id === 'sig-r-date');
    if (dateIdx < 0 && next.length > 0) {
      const firstText = next[0].text.trim();
      if (
        (sanitized.signCity && firstText.toLowerCase().startsWith(sanitized.signCity.trim().toLowerCase())) ||
        /\b(20\d{2}|Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember)\b/i.test(firstText)
      ) {
        dateIdx = 0;
      }
    }
    if (dateIdx >= 0) {
      next[dateIdx] = { ...next[dateIdx], text: cityDateText };
    }
    return next;
  };

  let signerTitle = sanitized.signRightTitle || 'Guru Bimbingan & Konseling';
  let signerName = sanitized.signRightName || 'Guru Bimbingan & Konseling';
  let signerNip = sanitized.signRightNip || 'NIP. -';
  let signerSignatureUrl = layout.rightSignImg.imageUrl || '';

  if (overrideSigner) {
    signerTitle = overrideSigner.title || signerTitle;
    signerName = overrideSigner.name || signerName;
    signerNip = overrideSigner.nip || signerNip;
    if (overrideSigner.ttdUrl !== undefined) {
      signerSignatureUrl = overrideSigner.ttdUrl;
    }
  } else if (currentUser) {
    if (currentUser.role === 'guru_bk') {
      const matchedCounselor = counselors?.find(
        (c) =>
          c.id === currentUser.linkedId ||
          (currentUser.nipOrNis && c.nip === currentUser.nipOrNis)
      );
      signerTitle = matchedCounselor?.jabatan?.trim() || 'Guru Bimbingan & Konseling';
      signerName = matchedCounselor?.nama?.trim() || currentUser.name;
      signerNip = formatSignerNipLabel(
        matchedCounselor?.nip || currentUser.nipOrNis || '',
        'guru_bk'
      );
      signerSignatureUrl = matchedCounselor?.ttdUrl?.trim() || '';
    } else if (currentUser.role === 'admin') {
      signerTitle =
        sanitized.signRightTitle &&
        sanitized.signRightTitle !== 'Koordinator Bimbingan & Konseling'
          ? sanitized.signRightTitle
          : 'Administrator / Koordinator BK';
      signerName = currentUser.name;
      signerNip = formatSignerNipLabel(currentUser.nipOrNis || '', 'admin');
    } else if (currentUser.role === 'sekretaris') {
      signerTitle = `Sekretaris Kelas ${currentUser.kelas || ''}`.trim();
      signerName = currentUser.name;
      signerNip = formatSignerNipLabel(currentUser.nipOrNis || '', 'sekretaris');
      signerSignatureUrl = '';
    } else if (currentUser.role === 'siswa') {
      signerTitle = `Peserta Didik ${currentUser.kelas || ''}`.trim();
      signerName = currentUser.name;
      signerNip = formatSignerNipLabel(currentUser.nipOrNis || '', 'siswa');
      signerSignatureUrl = '';
    }
  } else {
    return {
      ...sanitized,
      signDate: effectiveDateText,
      signatureLayout: {
        ...layout,
        rightBlock: {
          ...layout.rightBlock,
          lines: applyDateToLines(layout.rightBlock.lines),
        },
      },
    };
  }

  const lines = applyDateToLines(layout.rightBlock.lines);

  // Locate NIP line
  let nipIdx = lines.findIndex((l) => l.id === 'sig-r-nip');
  if (nipIdx < 0) {
    nipIdx = lines.findIndex((l) =>
      /^(NIP|NIY|NIS|ID)[\s.:]/i.test(l.text.trim())
    );
  }

  // Locate Name line
  let nameIdx = lines.findIndex((l) => l.id === 'sig-r-name');
  if (nameIdx < 0) {
    nameIdx = lines.findIndex(
      (l) =>
        isLegacyDummyRightName(l.text) ||
        (sanitized.signRightName && l.text.trim() === sanitized.signRightName.trim())
    );
  }
  if (nameIdx < 0 && nipIdx > 0) {
    nameIdx = nipIdx - 1;
  }

  // Locate Title line
  let titleIdx = lines.findIndex((l) => l.id === 'sig-r-t-1');
  if (titleIdx < 0) {
    titleIdx = lines.findIndex((l) => {
      const t = l.text.trim();
      return (
        t === 'Guru Bimbingan & Konseling' ||
        t === 'Koordinator Bimbingan & Konseling' ||
        (sanitized.signRightTitle && t === sanitized.signRightTitle.trim())
      );
    });
  }

  if (titleIdx >= 0) {
    lines[titleIdx] = { ...lines[titleIdx], text: signerTitle };
  }
  if (nameIdx >= 0) {
    lines[nameIdx] = { ...lines[nameIdx], text: signerName };
  } else {
    lines.push({
      id: 'sig-r-name',
      text: signerName,
      fontFamily: 'Times New Roman',
      fontSize: 12,
      bold: true,
      italic: false,
      underline: true,
      spaceAfterPx: 2,
    });
  }
  if (nipIdx >= 0) {
    lines[nipIdx] = { ...lines[nipIdx], text: signerNip };
  } else {
    lines.push({
      id: 'sig-r-nip',
      text: signerNip,
      fontFamily: 'Times New Roman',
      fontSize: 11,
      bold: false,
      italic: false,
      underline: false,
      spaceAfterPx: 0,
    });
  }

  return {
    ...sanitized,
    signDate: effectiveDateText,
    signRightTitle: signerTitle,
    signRightName: signerName,
    signRightNip: signerNip,
    signatureLayout: {
      ...layout,
      rightBlock: {
        ...layout.rightBlock,
        lines,
      },
      rightSignImg: {
        ...layout.rightSignImg,
        imageUrl: signerSignatureUrl,
      },
    },
  };
}

