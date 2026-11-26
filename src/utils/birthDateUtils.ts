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
];

const MONTH_NAME_MAP: Record<string, number> = {
  januari: 1,
  january: 1,
  jan: 1,
  februari: 2,
  pebruari: 2,
  february: 2,
  feb: 2,
  peb: 2,
  maret: 3,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  mei: 5,
  may: 5,
  juni: 6,
  june: 6,
  jun: 6,
  juli: 7,
  july: 7,
  jul: 7,
  agustus: 8,
  august: 8,
  agu: 8,
  ags: 8,
  agt: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  oktober: 10,
  october: 10,
  okt: 10,
  oct: 10,
  november: 11,
  nopember: 11,
  nov: 11,
  nop: 11,
  desember: 12,
  december: 12,
  des: 12,
  dec: 12,
};

function toValidIsoDate(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseAnyDateToIso(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) return '';

  // 1. YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (isoMatch) {
    return toValidIsoDate(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    );
  }

  // 2. DD/MM/YYYY or DD-MM-YYYY
  const dmyNumeric = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyNumeric) {
    return toValidIsoDate(
      Number(dmyNumeric[3]),
      Number(dmyNumeric[2]),
      Number(dmyNumeric[1])
    );
  }

  // 3. DD NamaBulan YYYY (e.g., "8 Juni 2011", "08 Ags 2011")
  const dmyText = s.match(/^(\d{1,2})[\s-]+([A-Za-z.]+)[\s,]+(\d{4})$/);
  if (dmyText) {
    const day = Number(dmyText[1]);
    const monthKey = dmyText[2].replace(/\./g, '').toLowerCase();
    const year = Number(dmyText[3]);
    const month = MONTH_NAME_MAP[monthKey];
    if (month) {
      return toValidIsoDate(year, month, day);
    }
  }

  // 4. NamaBulan DD, YYYY (e.g., "June 8, 2011")
  const mdyText = s.match(/^([A-Za-z.]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyText) {
    const monthKey = mdyText[1].replace(/\./g, '').toLowerCase();
    const day = Number(mdyText[2]);
    const year = Number(mdyText[3]);
    const month = MONTH_NAME_MAP[monthKey];
    if (month) {
      return toValidIsoDate(year, month, day);
    }
  }

  // 5. Excel numeric serial date string (e.g., "40702")
  if (/^\d{5}$/.test(s)) {
    const serial = Number(s);
    if (serial >= 15000 && serial <= 65000) {
      const utcMs = Date.UTC(1899, 11, 30) + serial * 86400000;
      const dt = new Date(utcMs);
      return toValidIsoDate(
        dt.getUTCFullYear(),
        dt.getUTCMonth() + 1,
        dt.getUTCDate()
      );
    }
  }

  return '';
}

export function splitTempatTanggalLahir(
  tempatRaw?: string,
  tanggalRaw?: string
): { tempat: string; tanggalLahir: string } {
  const tempatTrimmed = (tempatRaw || '').trim();
  const tanggalTrimmed = (tanggalRaw || '').trim();
  const parsedExistingTanggal = parseAnyDateToIso(tanggalTrimmed);

  let extractedTempat = tempatTrimmed;
  let extractedDate = '';

  if (tempatTrimmed) {
    // Check comma-separated patterns like "Kudus, 8 Juni 2011" or "Kab. Kudus, 08/06/2011"
    const commaIdx = tempatTrimmed.lastIndexOf(',');
    if (commaIdx !== -1) {
      const rightPart = tempatTrimmed.slice(commaIdx + 1).trim();
      const leftPart = tempatTrimmed.slice(0, commaIdx).trim();
      const isoFromRight = parseAnyDateToIso(rightPart);
      if (isoFromRight) {
        extractedTempat = leftPart;
        extractedDate = isoFromRight;
      }
    }

    // Check space-separated trailing date like "Kudus 8 Juni 2011" or "Kudus 08-06-2011"
    if (!extractedDate) {
      const trailingDateMatch = tempatTrimmed.match(
        /^(.*?)[\s,;]+(\d{1,2}\s+[A-Za-z.]+\s+\d{4}|\d{1,2}[-/]\d{1,2}[-/]\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2})$/
      );
      if (trailingDateMatch) {
        const candidateDate = parseAnyDateToIso(trailingDateMatch[2]);
        if (candidateDate) {
          extractedTempat = trailingDateMatch[1].replace(/[,;\s]+$/, '').trim();
          extractedDate = candidateDate;
        }
      }
    }

    // Check if entire tempatRaw is actually a date string
    if (!extractedDate) {
      const wholeAsDate = parseAnyDateToIso(tempatTrimmed);
      if (wholeAsDate) {
        extractedTempat = '';
        extractedDate = wholeAsDate;
      }
    }
  }

  let finalTanggal = parsedExistingTanggal || tanggalTrimmed;
  if (extractedDate) {
    if (!parsedExistingTanggal || tanggalTrimmed === '2010-01-01') {
      finalTanggal = extractedDate;
    }
  }

  return {
    tempat: extractedTempat,
    tanggalLahir: finalTanggal,
  };
}

export function formatBirthDateDisplay(raw?: string): string {
  const iso = parseAnyDateToIso(raw);
  if (!iso) return (raw || '').trim() || '-';
  const [y, m, d] = iso.split('-').map(Number);
  const monthName = INDONESIAN_MONTHS[m - 1];
  if (!monthName) return iso;
  return `${d} ${monthName} ${y}`;
}
