import type { AppSettings, Student, StudentPerwalianData } from '../types.ts';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export type GoogleTravelModeString =
  | 'WALKING'
  | 'BICYCLING'
  | 'TRANSIT'
  | 'TWO_WHEELER'
  | 'DRIVING';

interface ModeCommuteProfile {
  speedKmH: number;
  bufferMinutes: number;
  roadFactor: number;
  defaultDistanceKm: number;
  googleTravelMode: GoogleTravelModeString;
  osrmProfile: 'foot' | 'bike' | 'driving';
}

const MODE_PROFILES: Record<string, ModeCommuteProfile> = {
  'Jalan kaki': {
    speedKmH: 4.8,
    bufferMinutes: 0,
    roadFactor: 1.18,
    defaultDistanceKm: 0.8,
    googleTravelMode: 'WALKING',
    osrmProfile: 'foot',
  },
  Sepeda: {
    speedKmH: 15,
    bufferMinutes: 1,
    roadFactor: 1.22,
    defaultDistanceKm: 1.8,
    googleTravelMode: 'BICYCLING',
    osrmProfile: 'bike',
  },
  'Diantar orang tua': {
    speedKmH: 25,
    bufferMinutes: 2,
    roadFactor: 1.28,
    defaultDistanceKm: 3.5,
    googleTravelMode: 'DRIVING',
    osrmProfile: 'driving',
  },
  'Angkutan umum': {
    speedKmH: 18,
    bufferMinutes: 6,
    roadFactor: 1.32,
    defaultDistanceKm: 5.0,
    googleTravelMode: 'TRANSIT',
    osrmProfile: 'driving',
  },
  'Sepeda motor pribadi': {
    speedKmH: 30,
    bufferMinutes: 2,
    roadFactor: 1.25,
    defaultDistanceKm: 4.0,
    googleTravelMode: 'TWO_WHEELER',
    osrmProfile: 'driving',
  },
  Lainnya: {
    speedKmH: 24,
    bufferMinutes: 2,
    roadFactor: 1.28,
    defaultDistanceKm: 3.0,
    googleTravelMode: 'DRIVING',
    osrmProfile: 'driving',
  },
};

const DEFAULT_PROFILE: ModeCommuteProfile = MODE_PROFILES.Lainnya;

export function getModeProfile(mode?: string): ModeCommuteProfile {
  const clean = (mode || '').trim();
  return MODE_PROFILES[clean] || DEFAULT_PROFILE;
}

export function parseLatLngPair(
  latStr?: string,
  lngStr?: string
): LatLngPoint | null {
  const lat = Number.parseFloat((latStr || '').trim().replace(',', '.'));
  const lng = Number.parseFloat((lngStr || '').trim().replace(',', '.'));
  if (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  ) {
    return { lat, lng };
  }
  return null;
}

export function extractCoordsFromMapsUrl(url?: string): LatLngPoint | null {
  const raw = (url || '').trim();
  if (!raw) return null;
  // Prioritize exact pin coordinates (!3d...!4d... and ?q=lat,lng) before viewport (@lat,lng)
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/i,
    /[?&](?:q|query|ll)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/i,
    /\/search\/(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/i,
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/i,
    /(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
  ];
  for (const regex of patterns) {
    const match = raw.match(regex);
    if (match?.[1] && match?.[2]) {
      const parsed = parseLatLngPair(match[1], match[2]);
      if (parsed) return parsed;
    }
  }
  return null;
}

export function haversineDistanceKm(a: LatLngPoint, b: LatLngPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function formatDistanceKm(km: number): string {
  const safe = Math.max(0.1, km);
  if (safe < 1) {
    return safe.toFixed(2).replace(/\.?0+$/, '');
  }
  return safe.toFixed(1).replace(/\.0$/, '');
}

export function estimateMinutesFromDistance(
  distanceKm: number,
  mode?: string
): number {
  const profile = getModeProfile(mode);
  const travelMins = (Math.max(0.05, distanceKm) / profile.speedKmH) * 60;
  return Math.max(1, Math.round(travelMins + profile.bufferMinutes));
}

export function estimateModeMinutesWithOsrmDriving(
  distanceKm: number,
  osrmDrivingDurationSec: number | null,
  mode?: string
): number {
  const cleanMode = (mode || '').trim();
  const profile = getModeProfile(cleanMode);
  const formulaMins = estimateMinutesFromDistance(distanceKm, cleanMode);

  if (
    osrmDrivingDurationSec === null ||
    !Number.isFinite(osrmDrivingDurationSec) ||
    osrmDrivingDurationSec <= 0
  ) {
    return formulaMins;
  }

  // OSRM demo server uses un-congested driving speeds even for foot/bike routes.
  // Combine OSRM road-class travel time with realistic urban speed per mode.
  const osrmDrivingMins = osrmDrivingDurationSec / 60;
  if (cleanMode === 'Diantar orang tua') {
    return Math.max(
      1,
      Math.round(Math.max(osrmDrivingMins * 1.55 + profile.bufferMinutes, formulaMins * 0.9))
    );
  }
  if (cleanMode === 'Sepeda motor pribadi') {
    return Math.max(
      1,
      Math.round(Math.max(osrmDrivingMins * 1.35 + profile.bufferMinutes, formulaMins * 0.9))
    );
  }
  return formulaMins;
}

export function resolveHomeCoords(
  p?: StudentPerwalianData | null
): LatLngPoint | null {
  if (!p) return null;
  return (
    parseLatLngPair(p.koordinatLat, p.koordinatLng) ||
    extractCoordsFromMapsUrl(p.googleMapsUrl)
  );
}

export function resolveHomeAddressText(
  student: Pick<Student, 'alamat'>,
  p?: StudentPerwalianData | null
): string {
  const parts = [
    p?.alamatDomisili?.trim() || student.alamat?.trim(),
    p?.kelurahan?.trim(),
    p?.kecamatan?.trim(),
    p?.kabupatenKota?.trim(),
  ].filter(Boolean);
  return parts.join(', ');
}

export function resolveSchoolCoords(
  settings?: Partial<AppSettings> | null
): LatLngPoint | null {
  if (!settings) return null;
  return parseLatLngPair(settings.schoolLat, settings.schoolLng);
}

function getFilteredKopLines(settings?: Partial<AppSettings> | null): string[] {
  if (!settings) return [];
  const lines = Array.isArray(settings.kopLines) ? settings.kopLines : [];
  return lines
    .map((l) => (l?.text || '').trim())
    .filter((t) => {
      if (!t) return false;
      const lower = t.toLowerCase();
      if (lower.startsWith('pemerintah provinsi')) return false;
      if (lower.startsWith('pemerintah kabupaten')) return false;
      if (lower === 'dinas pendidikan' || lower.startsWith('dinas pendidikan dan kebudayaan')) {
        return false;
      }
      if (
        lower.startsWith('telepon') ||
        lower.startsWith('telp') ||
        lower.startsWith('faksimile') ||
        lower.startsWith('laman') ||
        lower.startsWith('website') ||
        lower.startsWith('email') ||
        lower.startsWith('pos-el')
      ) {
        return false;
      }
      return true;
    });
}

function normalizeSchoolTitle(raw: string): string {
  return raw
    .replace(/\bSEKOLAH MENENGAH ATAS NEGERI\b/gi, 'SMA Negeri')
    .replace(/\bSEKOLAH MENENGAH ATAS\b/gi, 'SMA')
    .replace(/\bSEKOLAH MENENGAH KEJURUAN NEGERI\b/gi, 'SMK Negeri')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeStreetLine(raw: string): string {
  return raw
    .replace(/\bNomor\b/gi, '')
    .replace(/\bNo\.?\s*/gi, '')
    .replace(/,?\s*Kode Pos\s*\d+/gi, '')
    .replace(/Kota\s+([A-Za-z]+),\s*Kabupaten\s+\1/gi, 'Kabupaten $1')
    .replace(/\s*,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSchoolDisplayName(
  settings?: Partial<AppSettings> | null
): string {
  const lines = getFilteredKopLines(settings);
  const schoolLine = lines.find((l) =>
    /\b(sma|smk|ma|smp|sekolah menengah)\b/i.test(l)
  );
  if (schoolLine) {
    return normalizeSchoolTitle(schoolLine);
  }
  const city = (settings?.signCity || '').trim();
  return city ? `Sekolah (${city})` : 'Lokasi Sekolah';
}

export function buildSchoolSearchQueries(
  settings?: Partial<AppSettings> | null
): string[] {
  const lines = getFilteredKopLines(settings);
  const city = (settings?.signCity || '').trim();
  const schoolLine = lines.find((l) =>
    /\b(sma|smk|ma|smp|sekolah menengah)\b/i.test(l)
  );
  const addressLine = lines.find((l) => l !== schoolLine);

  const shortSchool = schoolLine ? normalizeSchoolTitle(schoolLine) : '';
  const osmSchool = shortSchool.replace(/\bSMA Negeri\b/i, 'SMA');
  const cleanAddress = addressLine ? normalizeStreetLine(addressLine) : '';
  const streetOnly = cleanAddress.split(',')[0]?.trim() || '';

  const candidates = [
    [shortSchool, cleanAddress].filter(Boolean).join(', '),
    [shortSchool, city, 'Jawa Tengah'].filter(Boolean).join(', '),
    [osmSchool, city].filter(Boolean).join(', '),
    cleanAddress,
    [streetOnly, city, 'Jawa Tengah'].filter(Boolean).join(', '),
  ]
    .map((q) => q.replace(/\s*,\s*,+/g, ',').trim())
    .filter((q) => q.length >= 4);

  return Array.from(new Set(candidates));
}

export function buildSchoolAddressText(
  settings?: Partial<AppSettings> | null
): string {
  const queries = buildSchoolSearchQueries(settings);
  if (queries.length > 0) {
    return queries[0];
  }
  return (settings?.signCity || '').trim()
    ? `${settings!.signCity!.trim()}, Indonesia`
    : '';
}

export interface CommuteCalculationResult {
  jarakTempuhKm: string;
  waktuTempuhMenit: string;
  source:
    | 'google-routes'
    | 'osrm-route'
    | 'coords'
    | 'existing-distance'
    | 'mode-default';
  homeCoords?: LatLngPoint | null;
  schoolCoords?: LatLngPoint | null;
}

export function computeImmediateCommuteEstimate(params: {
  mode?: string;
  perwalian?: StudentPerwalianData | null;
  settings?: Partial<AppSettings> | null;
  resolvedSchoolCoords?: LatLngPoint | null;
  preserveExistingDistance?: boolean;
  allowModeDefaultFallback?: boolean;
}): CommuteCalculationResult | null {
  const mode = (params.mode || '').trim();
  const profile = getModeProfile(mode);
  const homeCoords = resolveHomeCoords(params.perwalian);
  const schoolCoords =
    resolveSchoolCoords(params.settings) || params.resolvedSchoolCoords || null;

  if (homeCoords && schoolCoords) {
    const straightKm = haversineDistanceKm(homeCoords, schoolCoords);
    const roadKm = Math.max(0.1, straightKm * profile.roadFactor);
    const mins = mode ? estimateMinutesFromDistance(roadKm, mode) : '';
    return {
      jarakTempuhKm: formatDistanceKm(roadKm),
      waktuTempuhMenit: String(mins),
      source: 'coords',
      homeCoords,
      schoolCoords,
    };
  }

  if (!mode) {
    return null;
  }

  const rawExistingKm = (params.perwalian?.jarakTempuhKm || '')
    .trim()
    .replace(',', '.');
  const parsedExistingKm = Number.parseFloat(rawExistingKm);
  if (
    params.preserveExistingDistance &&
    Number.isFinite(parsedExistingKm) &&
    parsedExistingKm > 0
  ) {
    const mins = estimateMinutesFromDistance(parsedExistingKm, mode);
    return {
      jarakTempuhKm: formatDistanceKm(parsedExistingKm),
      waktuTempuhMenit: String(mins),
      source: 'existing-distance',
      homeCoords,
      schoolCoords,
    };
  }

  // When home coordinates exist and we are waiting on async school coordinate / route resolution,
  // do not overwrite with a generic mode-default figure.
  if (homeCoords && !schoolCoords && !params.allowModeDefaultFallback) {
    return null;
  }

  if (!params.allowModeDefaultFallback && !homeCoords) {
    return null;
  }

  const defaultKm = profile.defaultDistanceKm;
  const mins = estimateMinutesFromDistance(defaultKm, mode);
  return {
    jarakTempuhKm: formatDistanceKm(defaultKm),
    waktuTempuhMenit: String(mins),
    source: 'mode-default',
    homeCoords,
    schoolCoords,
  };
}
