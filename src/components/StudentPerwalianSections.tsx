import React, { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  ExternalLink,
  HeartPulse,
  Home,
  Loader2,
  Lock,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  ShieldAlert,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import { estimateCommuteApi, resolveSchoolLocationApi } from '../services/apiClient';
import { AppSettings, Student, StudentPerwalianData } from '../types';
import {
  formatBirthDateDisplay,
  parseAnyDateToIso,
  splitTempatTanggalLahir,
} from '../utils/birthDateUtils';
import {
  buildSchoolAddressText,
  buildSchoolDisplayName,
  buildSchoolSearchQueries,
  computeImmediateCommuteEstimate,
  estimateMinutesFromDistance,
  extractCoordsFromMapsUrl,
  formatDistanceKm,
  getModeProfile,
  LatLngPoint,
  resolveHomeAddressText,
  resolveHomeCoords,
  resolveSchoolCoords,
} from '../utils/commuteCalculator';
import { MapLocationPickerModal } from './MapLocationPickerModal';

export type PerwalianSectionId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'ALL';

const SECTION_TABS: Array<{
  id: Exclude<PerwalianSectionId, 'ALL'>;
  shortLabel: string;
  title: string;
  subtitle: string;
  icon: React.FC<{ className?: string }>;
}> = [
  {
    id: 'A',
    shortLabel: 'A. Identitas & Kontak',
    title: 'A. Data Identitas & Kontak Siswa',
    subtitle: 'Identitas resmi sesuai akta/ijazah, nomor induk, serta kontak aktif peserta didik.',
    icon: User,
  },
  {
    id: 'B',
    shortLabel: 'B. Alamat & Koordinat',
    title: 'B. Data Alamat, Domisili & Geografis (Koordinat)',
    subtitle: 'Alamat KK, domisili aktual, jarak tempuh, moda transportasi, dan titik koordinat rumah.',
    icon: MapPin,
  },
  {
    id: 'C',
    shortLabel: 'C. Orang Tua & Darurat',
    title: 'C. Data Orang Tua / Wali & Kontak Darurat',
    subtitle: 'Data lengkap ayah, ibu, wali (jika tidak tinggal bersama orang tua), dan kontak darurat.',
    icon: Users,
  },
  {
    id: 'D',
    shortLabel: 'D. Sosial-Ekonomi',
    title: 'D. Data Sosial-Ekonomi & Bantuan Pendidikan',
    subtitle: 'Kondisi keluarga, kepemilikan rumah, bantuan KIP/PIP/PKH/beasiswa, dan catatan kendala ekonomi.',
    icon: Wallet,
  },
  {
    id: 'E',
    shortLabel: 'E. Kesehatan & Psikologis',
    title: 'E. Data Kesehatan Fisik & Psikologis',
    subtitle: 'Data kesehatan fisik, alergi, alat bantu khusus, kondisi emosional, dan kerentanan sosial.',
    icon: HeartPulse,
  },
  {
    id: 'F',
    shortLabel: 'F. Akademik & Minat',
    title: 'F. Data Akademik, Minat & Kebiasaan',
    subtitle: 'Asal sekolah, gaya belajar, bakat, prestasi, cita-cita, aktivitas harian, dan akses gawai.',
    icon: BookOpen,
  },
];

export function countPerwalianProgress(student: Omit<Student, 'id'>): {
  filled: number;
  total: number;
  percent: number;
} {
  const p = student.perwalian || {};
  const trackedValues: Array<string | undefined> = [
    student.nama,
    p.namaPanggilan,
    student.nis,
    student.nisn,
    p.nik,
    student.tempat,
    student.tanggalLahir,
    student.jenisKelamin,
    p.agama,
    student.noHp,
    student.email,
    p.mediaSosial,
    student.alamat,
    p.rtRw,
    p.kelurahan,
    p.kecamatan,
    p.kabupatenKota,
    p.kodePos,
    p.alamatDomisili,
    p.statusTempatTinggal,
    p.koordinatLat,
    p.koordinatLng,
    p.googleMapsUrl,
    p.jarakTempuhKm,
    p.waktuTempuhMenit,
    p.modaTransportasi,
    p.namaAyah,
    p.statusAyah,
    p.noHpAyah,
    p.pendidikanAyah,
    p.pekerjaanAyah,
    p.penghasilanAyah,
    p.namaIbu,
    p.statusIbu,
    p.noHpIbu,
    p.pendidikanIbu,
    p.pekerjaanIbu,
    p.penghasilanIbu,
    p.namaWali,
    p.hubunganWali,
    p.noHpWali,
    p.alamatWali,
    p.namaKontakDarurat,
    p.noHpKontakDarurat,
    p.anakKe,
    p.jumlahSaudara,
    p.kepemilikanRumah,
    p.penerimaBantuan,
    p.jenisBantuan,
    p.nomorKartuBantuan,
    p.kendalaEkonomi,
    p.golonganDarah,
    p.tinggiBadanCm,
    p.beratBadanKg,
    p.riwayatPenyakit,
    p.riwayatAlergi,
    p.alatBantuKhusus,
    p.kondisiPsikologis,
    p.kerentananSosial,
    p.asalSekolah,
    p.mapelDisukai,
    p.mapelSulit,
    p.gayaBelajar,
    p.hobiBakat,
    p.prestasi,
    p.ekstrakurikuler,
    p.citaCitaRencana,
    p.aktivitasLuarSekolah,
    p.aksesGawaiInternet,
  ];
  const total = trackedValues.length;
  const filled = trackedValues.filter((v) => {
    const clean = (v || '').trim();
    return clean.length > 0 && clean !== '-';
  }).length;
  return {
    filled,
    total,
    percent: total > 0 ? Math.round((filled / total) * 100) : 0,
  };
}

export function buildPerwalianReportRows(student: Student): Array<[string, string]> {
  const p = student.perwalian || {};
  const coords =
    p.koordinatLat || p.koordinatLng
      ? `${p.koordinatLat || '-'}, ${p.koordinatLng || '-'}`
      : '';
  const bodySize =
    p.tinggiBadanCm || p.beratBadanKg
      ? `TB: ${p.tinggiBadanCm || '-'} cm / BB: ${p.beratBadanKg || '-'} kg`
      : '';
  const siblingInfo =
    p.anakKe || p.jumlahSaudara
      ? `Anak ke-${p.anakKe || '-'} dari ${p.jumlahSaudara || '-'} bersaudara`
      : '';

  const pairs: Array<[string, string | undefined]> = [
    ['A. Nama Panggilan', p.namaPanggilan],
    ['A. NIK', p.nik],
    ['A. Agama', p.agama],
    ['A. Akun Media Sosial', p.mediaSosial],
    ['B. RT / RW', p.rtRw],
    ['B. Desa / Kelurahan', p.kelurahan],
    ['B. Kecamatan', p.kecamatan],
    ['B. Kabupaten / Kota', p.kabupatenKota],
    ['B. Kode Pos', p.kodePos],
    ['B. Alamat Domisili Saat Ini', p.alamatDomisili],
    ['B. Status Tempat Tinggal', p.statusTempatTinggal],
    ['B. Titik Koordinat Rumah (Lat, Lng)', coords],
    ['B. Tautan Google Maps Rumah', p.googleMapsUrl],
    [
      'B. Jarak & Waktu Tempuh',
      p.jarakTempuhKm || p.waktuTempuhMenit
        ? `${p.jarakTempuhKm || '-'} km · ${p.waktuTempuhMenit || '-'} menit`
        : '',
    ],
    ['B. Moda Transportasi Utama', p.modaTransportasi],
    ['C. Nama Ayah (Status)', p.namaAyah ? `${p.namaAyah}${p.statusAyah ? ` (${p.statusAyah})` : ''}` : p.statusAyah],
    ['C. No. HP Ayah', p.noHpAyah],
    ['C. Pendidikan / Pekerjaan Ayah', p.pendidikanAyah || p.pekerjaanAyah ? `${p.pendidikanAyah || '-'} / ${p.pekerjaanAyah || '-'}` : ''],
    ['C. Penghasilan Ayah / Bulan', p.penghasilanAyah],
    ['C. Nama Ibu (Status)', p.namaIbu ? `${p.namaIbu}${p.statusIbu ? ` (${p.statusIbu})` : ''}` : p.statusIbu],
    ['C. No. HP Ibu', p.noHpIbu],
    ['C. Pendidikan / Pekerjaan Ibu', p.pendidikanIbu || p.pekerjaanIbu ? `${p.pendidikanIbu || '-'} / ${p.pekerjaanIbu || '-'}` : ''],
    ['C. Penghasilan Ibu / Bulan', p.penghasilanIbu],
    ['C. Nama Wali (Hubungan)', p.namaWali ? `${p.namaWali}${p.hubunganWali ? ` (${p.hubunganWali})` : ''}` : p.hubunganWali],
    ['C. No. HP Wali', p.noHpWali],
    ['C. Alamat Wali', p.alamatWali],
    ['C. Kontak Darurat Lainnya', p.namaKontakDarurat || p.noHpKontakDarurat ? `${p.namaKontakDarurat || '-'} (${p.noHpKontakDarurat || '-'})` : ''],
    ['D. Anak ke / Jumlah Saudara', siblingInfo],
    ['D. Kepemilikan Rumah Keluarga', p.kepemilikanRumah],
    ['D. Penerima Bantuan', p.penerimaBantuan],
    ['D. Jenis & Nomor Kartu Bantuan', p.jenisBantuan || p.nomorKartuBantuan ? `${p.jenisBantuan || '-'} · No: ${p.nomorKartuBantuan || '-'}` : ''],
    ['D. Kendala Ekonomi Keluarga', p.kendalaEkonomi],
    ['E. Golongan Darah', p.golonganDarah],
    ['E. Tinggi & Berat Badan', bodySize],
    ['E. Riwayat Penyakit Kronis/Bawaan', p.riwayatPenyakit],
    ['E. Riwayat Alergi', p.riwayatAlergi],
    ['E. Kebutuhan Alat Bantu Khusus', p.alatBantuKhusus],
    ['E. Kondisi Psikologis / Emosional', p.kondisiPsikologis],
    ['E. Kerentanan Sosial di Kelas', p.kerentananSosial],
    ['F. Asal Sekolah Sebelumnya', p.asalSekolah],
    ['F. Mata Pelajaran Disukai', p.mapelDisukai],
    ['F. Mata Pelajaran Dianggap Sulit', p.mapelSulit],
    ['F. Kecenderungan Gaya Belajar', p.gayaBelajar],
    ['F. Hobi & Bakat Khusus', p.hobiBakat],
    ['F. Prestasi Akademik / Non-Akademik', p.prestasi],
    ['F. Ekstrakurikuler & Organisasi', p.ekstrakurikuler],
    ['F. Cita-cita & Rencana Setelah Lulus', p.citaCitaRencana],
    ['F. Aktivitas Rutin di Luar Sekolah', p.aktivitasLuarSekolah],
    ['F. Gawai & Akses Internet di Rumah', p.aksesGawaiInternet],
  ];

  return pairs
    .filter(([, value]) => (value || '').trim().length > 0)
    .map(([label, value]) => [label, String(value).trim()]);
}

interface StudentPerwalianSectionsProps {
  student: Omit<Student, 'id'>;
  savedStudent?: Omit<Student, 'id'>;
  onChangeStudent: (
    updater: (prev: Omit<Student, 'id'>) => Omit<Student, 'id'>
  ) => void;
  mode?: 'self' | 'admin';
  settings?: AppSettings;
  schoolClasses?: string[];
  counselorNames?: string[];
}

interface RouteEstimatorJob {
  requestId: number;
  homeCoords: LatLngPoint | null;
  homeAddress: string;
  schoolCoords: LatLngPoint | null;
  schoolQueries: string[];
  mode: string;
}

const GoogleRoutesCommuteRunner: React.FC<{
  job: RouteEstimatorJob | null;
  onResolvedSchool?: (coords: LatLngPoint, label: string) => void;
  onResolved: (
    requestId: number,
    result: {
      distanceKm: string;
      durationMinutes: string;
      exactRoute: boolean;
      originCoords: LatLngPoint | null;
      destCoords: LatLngPoint | null;
    }
  ) => void;
  onFailed: (requestId: number, job: RouteEstimatorJob) => void;
}> = ({ job, onResolvedSchool, onResolved, onFailed }) => {
  const routesLib = useMapsLibrary('routes');
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (!routesLib || !job) return;
    // If we need Places search to resolve school/home coordinates, wait for placesLib
    if ((!job.schoolCoords || !job.homeCoords) && !placesLib) return;
    let cancelled = false;

    const resolveViaPlaces = async (
      queries: string[]
    ): Promise<{ coords: LatLngPoint; label: string } | null> => {
      if (!placesLib?.Place?.searchByText) return null;
      for (const q of queries) {
        const cleanQ = q.trim();
        if (cleanQ.length < 3) continue;
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: cleanQ,
            fields: ['location', 'displayName', 'formattedAddress'],
            region: 'id',
            maxResultCount: 1,
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          if (cancelled) return null;
          const p = places?.[0];
          if (p?.location) {
            return {
              coords: { lat: p.location.lat(), lng: p.location.lng() },
              label: p.formattedAddress || p.displayName || cleanQ,
            };
          }
        } catch (err: unknown) {
          const msg = String(err || '');
          if (
            msg.includes('OVER_QUERY_LIMIT') ||
            msg.includes('RESOURCE_EXHAUSTED') ||
            msg.includes('QuotaExceededError') ||
            msg.includes('429')
          ) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
        }
      }
      return null;
    };

    const runCompute = async () => {
      try {
        let destCoords = job.schoolCoords;
        if (!destCoords && job.schoolQueries.length > 0) {
          const foundSchool = await resolveViaPlaces(job.schoolQueries);
          if (cancelled) return;
          if (foundSchool) {
            destCoords = foundSchool.coords;
            onResolvedSchool?.(foundSchool.coords, foundSchool.label);
          }
        }

        let originCoords = job.homeCoords;
        if (!originCoords && job.homeAddress.trim().length >= 4) {
          const foundHome = await resolveViaPlaces([job.homeAddress]);
          if (cancelled) return;
          if (foundHome) {
            originCoords = foundHome.coords;
          }
        }

        const originInput = originCoords || job.homeAddress.trim();
        const destInput = destCoords || job.schoolQueries[0]?.trim() || '';
        if (!originInput || !destInput) {
          if (!cancelled) onFailed(job.requestId, job);
          return;
        }

        const RouteClass = routesLib.Route as unknown as {
          computeRoutes: (req: {
            origin: LatLngPoint | string;
            destination: LatLngPoint | string;
            travelMode: string;
            routingPreference?: string;
            departureTime?: Date;
            fields: string[];
            internalUsageAttributionIds?: string[];
          }) => Promise<{
            routes?: Array<{
              distanceMeters?: number;
              durationMillis?: number;
            }>;
          }>;
        };

        const travelModesMap = routesLib.TravelMode as unknown as
          | Record<string, string>
          | undefined;
        const routingPrefMap = (
          routesLib as unknown as {
            RoutingPreference?: Record<string, string>;
          }
        ).RoutingPreference;
        const trafficAwarePref =
          routingPrefMap?.TRAFFIC_AWARE || 'TRAFFIC_AWARE';

        const cleanJobMode = job.mode.trim();
        const primaryTravelMode = cleanJobMode
          ? getModeProfile(cleanJobMode).googleTravelMode
          : 'DRIVING';
        const sdkPrimaryMode =
          travelModesMap?.[primaryTravelMode] || primaryTravelMode;
        const sdkDrivingMode = travelModesMap?.DRIVING || 'DRIVING';

        const primaryRequest: {
          origin: LatLngPoint | string;
          destination: LatLngPoint | string;
          travelMode: string;
          routingPreference?: string;
          departureTime?: Date;
          fields: string[];
          internalUsageAttributionIds: string[];
        } = {
          origin: originInput,
          destination: destInput,
          travelMode: sdkPrimaryMode,
          fields: cleanJobMode
            ? ['distanceMeters', 'durationMillis']
            : ['distanceMeters'],
          internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
        };

        if (
          primaryTravelMode === 'DRIVING' ||
          primaryTravelMode === 'TWO_WHEELER'
        ) {
          primaryRequest.routingPreference = trafficAwarePref;
          primaryRequest.departureTime = new Date();
        } else if (primaryTravelMode === 'TRANSIT') {
          primaryRequest.departureTime = new Date();
        }

        let response: {
          routes?: Array<{ distanceMeters?: number; durationMillis?: number }>;
        } = {};
        try {
          response = await RouteClass.computeRoutes(primaryRequest);
        } catch (primaryErr) {
          // If TWO_WHEELER or TRANSIT is unsupported in this area, fall through to DRIVING fallback below
          if (primaryTravelMode === 'DRIVING') {
            throw primaryErr;
          }
        }

        let route = response?.routes?.[0];
        let usedFallbackDriving = false;

        if (
          (!route || !route.distanceMeters) &&
          primaryTravelMode !== 'DRIVING'
        ) {
          response = await RouteClass.computeRoutes({
            origin: originInput,
            destination: destInput,
            travelMode: sdkDrivingMode,
            routingPreference: trafficAwarePref,
            departureTime: new Date(),
            fields: cleanJobMode
              ? ['distanceMeters', 'durationMillis']
              : ['distanceMeters'],
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          route = response?.routes?.[0];
          usedFallbackDriving = true;
        }

        if (cancelled) return;

        if (
          route &&
          typeof route.distanceMeters === 'number' &&
          route.distanceMeters > 0
        ) {
          const distanceKmNumber = route.distanceMeters / 1000;
          let durationMinutesText = '';
          let exactDuration = !usedFallbackDriving;

          if (cleanJobMode) {
            if (
              !usedFallbackDriving &&
              typeof route.durationMillis === 'number' &&
              route.durationMillis > 0
            ) {
              durationMinutesText = String(
                Math.max(1, Math.round(route.durationMillis / 60000))
              );
              exactDuration = true;
            } else if (
              usedFallbackDriving &&
              primaryTravelMode === 'TWO_WHEELER' &&
              typeof route.durationMillis === 'number' &&
              route.durationMillis > 0
            ) {
              durationMinutesText = String(
                Math.max(1, Math.round((route.durationMillis / 60000) * 0.9))
              );
              exactDuration = true;
            } else {
              durationMinutesText = String(
                estimateMinutesFromDistance(distanceKmNumber, cleanJobMode)
              );
              exactDuration = false;
            }
          }

          onResolved(job.requestId, {
            distanceKm: formatDistanceKm(distanceKmNumber),
            durationMinutes: durationMinutesText,
            exactRoute: exactDuration,
            originCoords,
            destCoords,
          });
          return;
        }

        onFailed(job.requestId, {
          ...job,
          homeCoords: originCoords,
          schoolCoords: destCoords,
        });
      } catch (err: unknown) {
        const msg = String(err || '');
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('QuotaExceededError') ||
          msg.includes('429')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        if (!cancelled) {
          onFailed(job.requestId, job);
        }
      }
    };

    void runCompute();

    return () => {
      cancelled = true;
    };
  }, [routesLib, placesLib, job, onResolvedSchool, onResolved, onFailed]);

  return null;
};

const isKnownText = (val?: string): boolean => {
  const clean = (val || '').trim();
  return clean.length > 0 && clean !== '-';
};

const LockBadge: React.FC = () => (
  <span className="ml-1.5 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
    <Lock className="h-2.5 w-2.5" />
    Terkunci
  </span>
);

export const StudentPerwalianSections: React.FC<StudentPerwalianSectionsProps> = ({
  student,
  savedStudent,
  onChangeStudent,
  mode = 'self',
  settings,
  schoolClasses = [],
  counselorNames = [],
}) => {
  const mapsApiKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ||
    '';

  const [activeSection, setActiveSection] = useState<PerwalianSectionId>('A');
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [commuteStatus, setCommuteStatus] = useState<string | null>(null);
  const [isComputingRoute, setIsComputingRoute] = useState(false);
  const [routeJob, setRouteJob] = useState<RouteEstimatorJob | null>(null);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [autoSchoolLocation, setAutoSchoolLocation] = useState<{
    coords: LatLngPoint;
    label: string;
  } | null>(null);
  const routeRequestIdRef = useRef(0);
  const autoDistanceSourceRef = useRef<
    'none' | 'mode-default' | 'coords' | 'osrm-route' | 'google-routes' | 'existing-distance' | 'manual'
  >('none');
  const autoDurationRef = useRef(false);
  const p = student.perwalian || {};
  const isSelf = mode === 'self';

  const adminSchoolCoords = useMemo(() => resolveSchoolCoords(settings), [settings]);
  const schoolDisplayName = useMemo(() => buildSchoolDisplayName(settings), [settings]);
  const schoolSearchQueries = useMemo(
    () => buildSchoolSearchQueries(settings),
    [settings]
  );
  const activeSchoolCoords = adminSchoolCoords || autoSchoolLocation?.coords || null;

  useEffect(() => {
    if (adminSchoolCoords || autoSchoolLocation) return;
    if (activeSection !== 'B' && activeSection !== 'ALL' && !showMapPicker) return;
    let cancelled = false;
    resolveSchoolLocationApi({ queries: schoolSearchQueries })
      .then((res) => {
        if (cancelled) return;
        setAutoSchoolLocation({
          coords: { lat: res.lat, lng: res.lng },
          label: res.label,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    adminSchoolCoords,
    autoSchoolLocation,
    activeSection,
    showMapPicker,
    schoolSearchQueries,
  ]);

  const baseline = savedStudent || student;
  const baselineBirth = splitTempatTanggalLahir(
    baseline.tempat,
    baseline.tanggalLahir
  );

  const lockNama = isSelf && isKnownText(baseline.nama);
  const lockNis = isSelf;
  const lockNisn = isSelf;
  const lockNik = isSelf && isKnownText(baseline.perwalian?.nik);
  const lockAgama = isSelf && isKnownText(baseline.perwalian?.agama);
  const lockTempat = isSelf && isKnownText(baselineBirth.tempat);
  const lockTanggalLahir =
    isSelf && Boolean(parseAnyDateToIso(baselineBirth.tanggalLahir));
  const lockJenisKelamin =
    isSelf &&
    (baseline.jenisKelamin === 'L' || baseline.jenisKelamin === 'P');

  const lockedInputClass =
    'border-slate-200 bg-slate-100/80 text-slate-600 cursor-not-allowed';
  const editableInputClass = 'border-slate-300 bg-white';

  const addressSearchHint = [
    p.alamatDomisili?.trim() || student.alamat?.trim(),
    p.kelurahan?.trim(),
    p.kecamatan?.trim(),
    p.kabupatenKota?.trim(),
  ]
    .filter(Boolean)
    .join(', ');

  useEffect(() => {
    const split = splitTempatTanggalLahir(student.tempat, student.tanggalLahir);
    if (
      split.tempat !== (student.tempat || '').trim() ||
      (split.tanggalLahir && split.tanggalLahir !== (student.tanggalLahir || '').trim())
    ) {
      onChangeStudent((prev) => {
        const next = splitTempatTanggalLahir(prev.tempat, prev.tanggalLahir);
        if (next.tempat === prev.tempat && next.tanggalLahir === prev.tanggalLahir) {
          return prev;
        }
        return {
          ...prev,
          tempat: next.tempat,
          tanggalLahir: next.tanggalLahir,
        };
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [student.nis]);

  const progress = useMemo(() => countPerwalianProgress(student), [student]);

  const setTop = <K extends keyof Omit<Student, 'id'>>(
    key: K,
    value: Omit<Student, 'id'>[K]
  ) => {
    onChangeStudent((prev) => ({ ...prev, [key]: value }));
  };

  const setP = (key: keyof StudentPerwalianData, value: string) => {
    onChangeStudent((prev) => ({
      ...prev,
      perwalian: {
        ...(prev.perwalian || {}),
        [key]: value,
      },
    }));
  };

  const runServerCommuteFallback = async (
    requestId: number,
    jobInfo: {
      mode: string;
      homeCoords: LatLngPoint | null;
      homeAddress: string;
      schoolCoords: LatLngPoint | null;
      schoolQueries: string[];
    }
  ) => {
    const cleanJobMode = jobInfo.mode.trim();
    try {
      const res = await estimateCommuteApi({
        homeLat: jobInfo.homeCoords?.lat,
        homeLng: jobInfo.homeCoords?.lng,
        homeAddress: jobInfo.homeAddress,
        schoolLat: jobInfo.schoolCoords?.lat,
        schoolLng: jobInfo.schoolCoords?.lng,
        schoolQueries: jobInfo.schoolQueries,
        mode: cleanJobMode,
      });
      if (requestId !== routeRequestIdRef.current) return;

      if (!adminSchoolCoords && res.destination) {
        setAutoSchoolLocation({
          coords: res.destination,
          label: res.schoolLabel || schoolDisplayName,
        });
      }

      autoDistanceSourceRef.current = res.routeSource;
      if (cleanJobMode && res.durationMinutes) {
        autoDurationRef.current = true;
      }
      onChangeStudent((prev) => ({
        ...prev,
        perwalian: {
          ...(prev.perwalian || {}),
          ...(cleanJobMode ? { modaTransportasi: cleanJobMode } : {}),
          jarakTempuhKm: res.distanceKm,
          ...(cleanJobMode && res.durationMinutes
            ? { waktuTempuhMenit: res.durationMinutes }
            : {}),
        },
      }));
      const schoolTag = adminSchoolCoords
        ? `${schoolDisplayName} (diatur Admin)`
        : schoolDisplayName;
      if (!cleanJobMode) {
        setCommuteStatus(
          `Jarak rumah ke ${schoolTag} (${res.destination.lat.toFixed(
            5
          )}, ${res.destination.lng.toFixed(5)}) terisi otomatis ${
            res.routeSource === 'osrm-route'
              ? 'sesuai rute jalan'
              : 'dari koordinat'
          } (${res.distanceKm} km). Pilih Moda Transportasi untuk menghitung waktu tempuh nyata.`
        );
      } else {
        setCommuteStatus(
          `${
            res.routeSource === 'osrm-route'
              ? 'Terisi otomatis sesuai rute jalan'
              : 'Terisi otomatis dari koordinat'
          } (${res.distanceKm} km · ${res.durationMinutes} menit) menuju ${schoolTag} (${res.destination.lat.toFixed(
            5
          )}, ${res.destination.lng.toFixed(5)}).`
        );
      }
    } catch {
      if (requestId !== routeRequestIdRef.current) return;
      if (jobInfo.homeCoords && jobInfo.schoolCoords) {
        const fallback = computeImmediateCommuteEstimate({
          mode: cleanJobMode,
          perwalian: {
            ...(student.perwalian || {}),
            koordinatLat: String(jobInfo.homeCoords.lat),
            koordinatLng: String(jobInfo.homeCoords.lng),
          },
          settings,
          resolvedSchoolCoords: jobInfo.schoolCoords,
          allowModeDefaultFallback: false,
        });
        if (fallback) {
          autoDistanceSourceRef.current = fallback.source;
          if (cleanJobMode && fallback.waktuTempuhMenit) {
            autoDurationRef.current = true;
          }
          onChangeStudent((prev) => ({
            ...prev,
            perwalian: {
              ...(prev.perwalian || {}),
              jarakTempuhKm: fallback.jarakTempuhKm,
              ...(cleanJobMode && fallback.waktuTempuhMenit
                ? { waktuTempuhMenit: fallback.waktuTempuhMenit }
                : {}),
            },
          }));
          setCommuteStatus(
            cleanJobMode
              ? `Terisi otomatis dari koordinat rumah ke ${schoolDisplayName} (${fallback.jarakTempuhKm} km · ${fallback.waktuTempuhMenit} menit).`
              : `Jarak rumah ke ${schoolDisplayName} terisi otomatis dari koordinat (${fallback.jarakTempuhKm} km). Pilih Moda Transportasi untuk waktu tempuh nyata.`
          );
        }
      } else {
        setCommuteStatus(
          `Titik rumah atau koordinat ${schoolDisplayName} belum lengkap. Pilih titik rumah di peta untuk menghitung jarak akurat.`
        );
      }
    } finally {
      if (requestId === routeRequestIdRef.current) {
        setIsComputingRoute(false);
        setRouteJob(null);
      }
    }
  };

  const triggerCommuteAutoFill = (
    nextTransportMode: string,
    nextPerwalian: StudentPerwalianData,
    opts?: { preserveManualDistance?: boolean }
  ) => {
    const cleanMode = nextTransportMode.trim();
    const homeCoords = resolveHomeCoords(nextPerwalian);
    const homeAddress = resolveHomeAddressText(student, nextPerwalian);
    const schoolCoords = activeSchoolCoords;

    if (!cleanMode && !homeCoords && !homeAddress) {
      setCommuteStatus(null);
      setRouteJob(null);
      setIsComputingRoute(false);
      return;
    }

    const preserveExistingDistance =
      opts?.preserveManualDistance ??
      (autoDistanceSourceRef.current === 'manual' ||
        autoDistanceSourceRef.current === 'osrm-route' ||
        autoDistanceSourceRef.current === 'google-routes');

    const rawExistingKm = (nextPerwalian.jarakTempuhKm || '')
      .trim()
      .replace(',', '.');
    const parsedExistingKm = Number.parseFloat(rawExistingKm);
    const hasValidExistingKm =
      Number.isFinite(parsedExistingKm) && parsedExistingKm > 0;

    if (
      cleanMode &&
      preserveExistingDistance &&
      hasValidExistingKm
    ) {
      const immediateMins = estimateMinutesFromDistance(
        parsedExistingKm,
        cleanMode
      );
      autoDurationRef.current = true;
      onChangeStudent((prev) => ({
        ...prev,
        perwalian: {
          ...(prev.perwalian || {}),
          modaTransportasi: cleanMode,
          jarakTempuhKm: formatDistanceKm(parsedExistingKm),
          waktuTempuhMenit: String(immediateMins),
        },
      }));
      setCommuteStatus(
        homeCoords || homeAddress
          ? `Menghitung waktu tempuh nyata ${cleanMode} untuk jarak ${formatDistanceKm(parsedExistingKm)} km...`
          : `Waktu tempuh terisi otomatis (${immediateMins} menit) berdasarkan jarak ${formatDistanceKm(parsedExistingKm)} km.`
      );
    } else {
      const immediate = computeImmediateCommuteEstimate({
        mode: cleanMode,
        perwalian: nextPerwalian,
        settings,
        resolvedSchoolCoords: schoolCoords,
        preserveExistingDistance,
        allowModeDefaultFallback: Boolean(cleanMode) && !homeCoords && !homeAddress,
      });

      if (immediate) {
        autoDistanceSourceRef.current = immediate.source;
        if (cleanMode && immediate.waktuTempuhMenit) {
          autoDurationRef.current = true;
        }
        onChangeStudent((prev) => ({
          ...prev,
          perwalian: {
            ...(prev.perwalian || {}),
            ...(cleanMode ? { modaTransportasi: cleanMode } : {}),
            jarakTempuhKm: immediate.jarakTempuhKm,
            ...(cleanMode && immediate.waktuTempuhMenit
              ? { waktuTempuhMenit: immediate.waktuTempuhMenit }
              : {}),
          },
        }));

        if (!cleanMode) {
          setCommuteStatus(
            `Jarak awal ke ${schoolDisplayName} (${immediate.jarakTempuhKm} km). Menyempurnakan jarak rute jalan...`
          );
        } else if (immediate.source === 'coords' && immediate.schoolCoords) {
          setCommuteStatus(
            `Estimasi ke ${schoolDisplayName} (${immediate.jarakTempuhKm} km · ${immediate.waktuTempuhMenit} menit). Menghitung rute & waktu tempuh nyata...`
          );
        } else if (immediate.source === 'existing-distance') {
          setCommuteStatus(
            `Waktu tempuh terisi otomatis (${immediate.waktuTempuhMenit} menit) berdasarkan jarak ${immediate.jarakTempuhKm} km.`
          );
        } else {
          setCommuteStatus(
            `Estimasi standar ${cleanMode} (${immediate.jarakTempuhKm} km · ${immediate.waktuTempuhMenit} menit). Tandai titik rumah di peta untuk jarak & waktu nyata ke ${schoolDisplayName}.`
          );
        }
      } else {
        if (cleanMode) {
          onChangeStudent((prev) => ({
            ...prev,
            perwalian: {
              ...(prev.perwalian || {}),
              modaTransportasi: cleanMode,
            },
          }));
        }
        setCommuteStatus(
          cleanMode
            ? `Menghitung jarak & waktu tempuh nyata dari rumah ke ${schoolDisplayName}...`
            : `Menghitung jarak akurat dari rumah ke ${schoolDisplayName}...`
        );
      }
    }

    if (!homeCoords && !homeAddress) {
      setIsComputingRoute(false);
      setRouteJob(null);
      return;
    }

    const requestId = ++routeRequestIdRef.current;
    const jobPayload: RouteEstimatorJob = {
      requestId,
      homeCoords,
      homeAddress,
      schoolCoords,
      schoolQueries: schoolSearchQueries,
      mode: cleanMode,
    };
    setIsComputingRoute(true);

    if (mapsApiKey) {
      setRouteJob(jobPayload);
    } else {
      setRouteJob(null);
      void runServerCommuteFallback(requestId, jobPayload);
    }
  };

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('Browser/perangkat tidak mendukung pengambilan koordinat GPS otomatis.');
      return;
    }
    setGpsStatus('Mengambil titik koordinat lokasi...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        const mapsUrl = `https://www.google.com/maps?q=${lat},${lng}`;
        const nextPerwalian: StudentPerwalianData = {
          ...(student.perwalian || {}),
          koordinatLat: lat,
          koordinatLng: lng,
          googleMapsUrl: mapsUrl,
        };
        onChangeStudent((prev) => ({
          ...prev,
          perwalian: {
            ...(prev.perwalian || {}),
            koordinatLat: lat,
            koordinatLng: lng,
            googleMapsUrl: mapsUrl,
          },
        }));
        setGpsStatus(`Koordinat berhasil diambil (${lat}, ${lng}).`);
        triggerCommuteAutoFill(
          nextPerwalian.modaTransportasi || '',
          nextPerwalian,
          { preserveManualDistance: false }
        );
      },
      () => {
        setGpsStatus(
          'Izin lokasi ditolak atau GPS belum aktif. Anda dapat mengetik Latitude & Longitude secara manual.'
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const resolvedMapsHref = (() => {
    if (p.googleMapsUrl?.trim() && /^https?:\/\//i.test(p.googleMapsUrl.trim())) {
      return p.googleMapsUrl.trim();
    }
    if (p.koordinatLat?.trim() && p.koordinatLng?.trim()) {
      return `https://www.google.com/maps?q=${encodeURIComponent(
        `${p.koordinatLat.trim()},${p.koordinatLng.trim()}`
      )}`;
    }
    return '';
  })();

  const showSection = (id: Exclude<PerwalianSectionId, 'ALL'>) =>
    activeSection === 'ALL' || activeSection === id;

  const sectionOrder: Array<Exclude<PerwalianSectionId, 'ALL'>> = [
    'A',
    'B',
    'C',
    'D',
    'E',
    'F',
  ];
  const currentIdx =
    activeSection === 'ALL' ? -1 : sectionOrder.indexOf(activeSection);

  return (
    <div className="space-y-4">
      {/* Progress & Section Navigator */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Formulir Pendataan & Buku Induk Siswa Perwalian (Bagian A–F)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Terisi{' '}
              <span className="font-mono font-bold text-teal-700 tabular-nums">
                {progress.filled} / {progress.total}
              </span>{' '}
              butir data ({progress.percent}%)
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setActiveSection((prev) => (prev === 'ALL' ? 'A' : 'ALL'))
            }
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeSection === 'ALL'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {activeSection === 'ALL'
              ? 'Mode Fokus Per Bagian'
              : 'Tampilkan Semua Bagian (A–F)'}
          </button>
        </div>

        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-teal-600 transition-all duration-300"
            style={{ width: `${progress.percent}%` }}
          />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SECTION_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSection === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSection(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-teal-700 bg-teal-700 text-white shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* A. Data Identitas & Kontak Siswa */}
      {showSection('A') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <User className="h-4 w-4 text-teal-700" />
              A. Data Identitas & Kontak Siswa
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Isikan identitas sesuai akta kelahiran / ijazah dan kontak aktif siswa.
            </p>
            {isSelf && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span>
                  Informasi diri siswa yang sudah diketahui dan tercatat oleh sekolah bertanda{' '}
                  <strong className="text-slate-700">Terkunci</strong> agar tidak berubah. Anda dapat melengkapi kolom yang masih kosong atau memperbarui kontak aktif; hubungi Admin / Guru BK bila terdapat kekeliruan data resmi.
                </span>
              </div>
            )}
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>1. Nama Lengkap Siswa (sesuai akta kelahiran/ijazah) *</span>
                {lockNama && <LockBadge />}
              </label>
              <input
                required
                disabled={lockNama}
                value={student.nama}
                onChange={(e) => {
                  if (!lockNama) setTop('nama', e.target.value);
                }}
                className={`w-full rounded-lg border px-3 py-2 text-xs ${
                  lockNama ? lockedInputClass : editableInputClass
                }`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2. Nama Panggilan
              </label>
              <input
                value={p.namaPanggilan || ''}
                onChange={(e) => setP('namaPanggilan', e.target.value)}
                placeholder="Nama panggilan sehari-hari"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>3. NIS (Nomor Induk Siswa) *</span>
                {lockNis && <LockBadge />}
              </label>
              <input
                required
                disabled={lockNis}
                value={student.nis}
                onChange={(e) => {
                  if (!lockNis) setTop('nis', e.target.value);
                }}
                className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${
                  lockNis ? lockedInputClass : editableInputClass
                }`}
              />
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>4. NISN (Nomor Induk Siswa Nasional) *</span>
                {lockNisn && <LockBadge />}
              </label>
              <input
                required
                disabled={lockNisn}
                value={student.nisn}
                onChange={(e) => {
                  if (!lockNisn) setTop('nisn', e.target.value);
                }}
                className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${
                  lockNisn ? lockedInputClass : editableInputClass
                }`}
              />
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>5. NIK (Nomor Induk Kependudukan)</span>
                {lockNik && <LockBadge />}
              </label>
              <input
                disabled={lockNik}
                value={p.nik || ''}
                onChange={(e) => {
                  if (!lockNik) setP('nik', e.target.value);
                }}
                placeholder="16 digit NIK sesuai KK/KIA"
                className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${
                  lockNik ? lockedInputClass : editableInputClass
                }`}
              />
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>6. Agama</span>
                {lockAgama && <LockBadge />}
              </label>
              <select
                disabled={lockAgama}
                value={p.agama || ''}
                onChange={(e) => {
                  if (!lockAgama) setP('agama', e.target.value);
                }}
                className={`w-full rounded-lg border px-3 py-2 text-xs ${
                  lockAgama ? lockedInputClass : editableInputClass
                }`}
              >
                <option value="">-- Pilih Agama --</option>
                <option value="Islam">Islam</option>
                <option value="Kristen Protestan">Kristen Protestan</option>
                <option value="Katolik">Katolik</option>
                <option value="Hindu">Hindu</option>
                <option value="Buddha">Buddha</option>
                <option value="Konghucu">Konghucu</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>7. Tempat Lahir</span>
                {lockTempat && <LockBadge />}
              </label>
              <input
                disabled={lockTempat}
                value={student.tempat}
                onChange={(e) => {
                  if (!lockTempat) setTop('tempat', e.target.value);
                }}
                onBlur={() => {
                  if (lockTempat) return;
                  const next = splitTempatTanggalLahir(
                    student.tempat,
                    student.tanggalLahir
                  );
                  if (
                    next.tempat !== student.tempat ||
                    next.tanggalLahir !== student.tanggalLahir
                  ) {
                    onChangeStudent((prev) => ({
                      ...prev,
                      tempat: next.tempat,
                      tanggalLahir: lockTanggalLahir
                        ? prev.tanggalLahir
                        : next.tanggalLahir,
                    }));
                  }
                }}
                placeholder="Contoh: Kudus"
                className={`w-full rounded-lg border px-3 py-2 text-xs ${
                  lockTempat ? lockedInputClass : editableInputClass
                }`}
              />
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>8. Tanggal Lahir</span>
                {lockTanggalLahir && <LockBadge />}
              </label>
              <input
                type="date"
                disabled={lockTanggalLahir}
                value={parseAnyDateToIso(student.tanggalLahir) || ''}
                onChange={(e) => {
                  if (!lockTanggalLahir) setTop('tanggalLahir', e.target.value);
                }}
                className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${
                  lockTanggalLahir ? lockedInputClass : editableInputClass
                }`}
              />
              {parseAnyDateToIso(student.tanggalLahir) && (
                <p className="mt-1 text-[11px] text-slate-500">
                  {formatBirthDateDisplay(student.tanggalLahir)}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-700">
                <span>9. Jenis Kelamin</span>
                {lockJenisKelamin && <LockBadge />}
              </label>
              <select
                disabled={lockJenisKelamin}
                value={student.jenisKelamin}
                onChange={(e) => {
                  if (!lockJenisKelamin) {
                    setTop('jenisKelamin', e.target.value as 'L' | 'P');
                  }
                }}
                className={`w-full rounded-lg border px-3 py-2 text-xs ${
                  lockJenisKelamin ? lockedInputClass : editableInputClass
                }`}
              >
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                10. Nomor HP / WhatsApp Aktif Siswa
              </label>
              <input
                value={student.noHp}
                onChange={(e) => setTop('noHp', e.target.value)}
                placeholder="Contoh: 081234567890"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                11. Alamat Email Aktif Siswa
              </label>
              <input
                type="email"
                value={student.email}
                onChange={(e) => setTop('email', e.target.value)}
                placeholder="email.siswa@domain.com"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                12. Akun Media Sosial Siswa (Opsional)
              </label>
              <input
                value={p.mediaSosial || ''}
                onChange={(e) => setP('mediaSosial', e.target.value)}
                placeholder="Misal: IG @username / TikTok @username"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            {!isSelf && schoolClasses.length > 0 ? (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kelas
                  </label>
                  <select
                    value={student.kelas}
                    onChange={(e) => setTop('kelas', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    {schoolClasses.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    No. Absen
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={student.noAbsen}
                    onChange={(e) =>
                      setTop('noAbsen', Number(e.target.value) || 1)
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Status Siswa
                  </label>
                  <select
                    value={student.status}
                    onChange={(e) =>
                      setTop('status', e.target.value as Student['status'])
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                    <option value="Pindah">Pindah</option>
                    <option value="Lulus">Lulus</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Wali Kelas
                  </label>
                  <input
                    value={student.waliKelas}
                    onChange={(e) => setTop('waliKelas', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Guru BK Pengampu
                  </label>
                  <select
                    value={student.guruBk}
                    onChange={(e) => setTop('guruBk', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="-">-- Pilih Guru BK --</option>
                    {counselorNames.map((nama) => (
                      <option key={nama} value={nama}>
                        {nama}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-600">
                    <span>Kelas</span>
                    <LockBadge />
                  </label>
                  <input
                    disabled
                    value={student.kelas || '-'}
                    className={`w-full rounded-lg border px-3 py-2 text-xs ${lockedInputClass}`}
                  />
                </div>
                <div>
                  <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-600">
                    <span>No. Absen</span>
                    <LockBadge />
                  </label>
                  <input
                    disabled
                    value={student.noAbsen ? String(student.noAbsen) : '-'}
                    className={`w-full rounded-lg border px-3 py-2 font-mono text-xs ${lockedInputClass}`}
                  />
                </div>
                <div>
                  <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-600">
                    <span>Wali Kelas (Ditetapkan Sekolah)</span>
                    <LockBadge />
                  </label>
                  <input
                    disabled
                    value={student.waliKelas || '-'}
                    className={`w-full rounded-lg border px-3 py-2 text-xs ${lockedInputClass}`}
                  />
                </div>
                <div>
                  <label className="mb-1 flex flex-wrap items-center text-xs font-semibold text-slate-600">
                    <span>Guru BK Pengampu (Ditetapkan Sekolah)</span>
                    <LockBadge />
                  </label>
                  <input
                    disabled
                    value={student.guruBk || '-'}
                    className={`w-full rounded-lg border px-3 py-2 text-xs ${lockedInputClass}`}
                  />
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* B. Data Alamat, Domisili & Geografis (Koordinat) */}
      {showSection('B') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <MapPin className="h-4 w-4 text-teal-700" />
              B. Data Alamat, Domisili & Geografis (Koordinat)
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Digunakan untuk pemetaan zonasi, akurasi alamat KK/domisili, serta memudahkan kunjungan rumah (home visit).
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                1. Alamat Lengkap sesuai Kartu Keluarga (KK) (Jalan, Gang/Blok, Nomor Rumah)
              </label>
              <textarea
                rows={2}
                value={student.alamat}
                onChange={(e) => setTop('alamat', e.target.value)}
                placeholder="Contoh: Jl. Merpati Blok C No. 14"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2. RT / RW
              </label>
              <input
                value={p.rtRw || ''}
                onChange={(e) => setP('rtRw', e.target.value)}
                placeholder="Contoh: RT 003 / RW 005"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                3. Desa / Kelurahan
              </label>
              <input
                value={p.kelurahan || ''}
                onChange={(e) => setP('kelurahan', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                4. Kecamatan
              </label>
              <input
                value={p.kecamatan || ''}
                onChange={(e) => setP('kecamatan', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                5. Kabupaten / Kota
              </label>
              <input
                value={p.kabupatenKota || ''}
                onChange={(e) => setP('kabupatenKota', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                6. Kode Pos
              </label>
              <input
                value={p.kodePos || ''}
                onChange={(e) => setP('kodePos', e.target.value)}
                placeholder="5 digit kode pos"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                7. Status Tempat Tinggal
              </label>
              <select
                value={p.statusTempatTinggal || ''}
                onChange={(e) => setP('statusTempatTinggal', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Status Tempat Tinggal --</option>
                <option value="Tinggal bersama orang tua">Tinggal bersama orang tua</option>
                <option value="Tinggal bersama wali">Tinggal bersama wali</option>
                <option value="Tinggal bersama saudara">Tinggal bersama saudara</option>
                <option value="Indekos / Kontrak">Indekos / Kontrak</option>
                <option value="Asrama / Panti">Asrama / Panti</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                8. Alamat Domisili Saat Ini (diisi jika berbeda dengan KK, misal indekos / rumah saudara)
              </label>
              <textarea
                rows={2}
                value={p.alamatDomisili || ''}
                onChange={(e) => setP('alamatDomisili', e.target.value)}
                placeholder="Kosongkan jika sama persis dengan alamat pada Kartu Keluarga"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  9. Titik Koordinat Rumah & Tautan Google Maps (Home Visit)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMapPicker(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Pilih Lokasi di Peta
                  </button>
                  <button
                    type="button"
                    onClick={handleCaptureGps}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    Ambil Koordinat GPS Saat Ini
                  </button>
                  {resolvedMapsHref && (
                    <a
                      href={resolvedMapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Buka Google Maps
                    </a>
                  )}
                </div>
              </div>

              {gpsStatus && (
                <p className="text-[11px] font-medium text-slate-600">{gpsStatus}</p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Latitude
                  </label>
                  <input
                    value={p.koordinatLat || ''}
                    onChange={(e) => {
                      const nextLat = e.target.value;
                      const nextPerwalian: StudentPerwalianData = {
                        ...p,
                        koordinatLat: nextLat,
                      };
                      setP('koordinatLat', nextLat);
                      if (resolveHomeCoords(nextPerwalian)) {
                        triggerCommuteAutoFill(
                          nextPerwalian.modaTransportasi || '',
                          nextPerwalian,
                          { preserveManualDistance: false }
                        );
                      }
                    }}
                    placeholder="Contoh: -6.811630"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Longitude
                  </label>
                  <input
                    value={p.koordinatLng || ''}
                    onChange={(e) => {
                      const nextLng = e.target.value;
                      const nextPerwalian: StudentPerwalianData = {
                        ...p,
                        koordinatLng: nextLng,
                      };
                      setP('koordinatLng', nextLng);
                      if (resolveHomeCoords(nextPerwalian)) {
                        triggerCommuteAutoFill(
                          nextPerwalian.modaTransportasi || '',
                          nextPerwalian,
                          { preserveManualDistance: false }
                        );
                      }
                    }}
                    placeholder="Contoh: 110.851470"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    10. Tautan (Link) Lokasi Google Maps Rumah
                  </label>
                  <input
                    type="text"
                    value={p.googleMapsUrl || ''}
                    onChange={(e) => {
                      const nextUrl = e.target.value;
                      const extracted = extractCoordsFromMapsUrl(nextUrl);
                      const nextPerwalian: StudentPerwalianData = {
                        ...p,
                        googleMapsUrl: nextUrl,
                        ...(extracted
                          ? {
                              koordinatLat: extracted.lat.toFixed(6),
                              koordinatLng: extracted.lng.toFixed(6),
                            }
                          : {}),
                      };
                      onChangeStudent((prev) => ({
                        ...prev,
                        perwalian: {
                          ...(prev.perwalian || {}),
                          googleMapsUrl: nextUrl,
                          ...(extracted
                            ? {
                                koordinatLat: extracted.lat.toFixed(6),
                                koordinatLng: extracted.lng.toFixed(6),
                              }
                            : {}),
                        },
                      }));
                      if (extracted) {
                        triggerCommuteAutoFill(
                          nextPerwalian.modaTransportasi || '',
                          nextPerwalian,
                          { preserveManualDistance: false }
                        );
                      }
                    }}
                    placeholder="https://maps.google.com/?q=-6.811200,110.851500 atau link share Google Maps"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                11. Jarak Tempuh dari Rumah ke Sekolah (km)
              </label>
              <input
                value={p.jarakTempuhKm || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  autoDistanceSourceRef.current = val.trim() ? 'manual' : 'none';
                  const parsedKm = Number.parseFloat(
                    val.trim().replace(',', '.')
                  );
                  if (
                    p.modaTransportasi &&
                    Number.isFinite(parsedKm) &&
                    parsedKm > 0 &&
                    (!p.waktuTempuhMenit?.trim() || autoDurationRef.current)
                  ) {
                    const mins = estimateMinutesFromDistance(
                      parsedKm,
                      p.modaTransportasi
                    );
                    autoDurationRef.current = true;
                    onChangeStudent((prev) => ({
                      ...prev,
                      perwalian: {
                        ...(prev.perwalian || {}),
                        jarakTempuhKm: val,
                        waktuTempuhMenit: String(mins),
                      },
                    }));
                    setCommuteStatus(
                      `Waktu tempuh disesuaikan otomatis (${mins} menit) untuk jarak ${val.trim()} km.`
                    );
                  } else {
                    setP('jarakTempuhKm', val);
                  }
                }}
                placeholder="Contoh: 3.5"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                12. Waktu Tempuh ke Sekolah (menit)
              </label>
              <input
                value={p.waktuTempuhMenit || ''}
                onChange={(e) => {
                  autoDurationRef.current = false;
                  setP('waktuTempuhMenit', e.target.value);
                }}
                placeholder="Contoh: 15"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  13. Moda Transportasi Utama ke Sekolah
                </label>
                {(p.modaTransportasi || resolveHomeCoords(p)) && (
                  <button
                    type="button"
                    onClick={() =>
                      triggerCommuteAutoFill(p.modaTransportasi || '', p, {
                        preserveManualDistance: false,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 hover:bg-teal-50"
                  >
                    {isComputingRoute ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    {p.modaTransportasi
                      ? 'Hitung Ulang Jarak & Waktu'
                      : 'Hitung Ulang Jarak'}
                  </button>
                )}
              </div>
              <select
                value={p.modaTransportasi || ''}
                onChange={(e) => {
                  const nextMode = e.target.value;
                  if (!nextMode) {
                    setP('modaTransportasi', '');
                    if (resolveHomeCoords(p)) {
                      triggerCommuteAutoFill('', {
                        ...p,
                        modaTransportasi: '',
                      });
                    } else {
                      setCommuteStatus(null);
                    }
                    return;
                  }
                  triggerCommuteAutoFill(nextMode, {
                    ...p,
                    modaTransportasi: nextMode,
                  });
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Moda Transportasi --</option>
                <option value="Jalan kaki">Jalan kaki</option>
                <option value="Sepeda">Sepeda</option>
                <option value="Diantar orang tua">Diantar orang tua</option>
                <option value="Angkutan umum">Angkutan umum</option>
                <option value="Sepeda motor pribadi">Sepeda motor pribadi</option>
                <option value="Lainnya">Lainnya</option>
              </select>
              {commuteStatus && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-teal-700">
                  {isComputingRoute && (
                    <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  )}
                  <span>{commuteStatus}</span>
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
                <span>
                  Titik tujuan sekolah:{' '}
                  <strong className="text-slate-800">{schoolDisplayName}</strong>
                  {activeSchoolCoords ? (
                    <span className="ml-1 font-mono text-slate-700">
                      ({activeSchoolCoords.lat.toFixed(6)},{' '}
                      {activeSchoolCoords.lng.toFixed(6)})
                      {adminSchoolCoords ? ' · Diatur Admin' : ' · Pencarian Otomatis'}
                    </span>
                  ) : (
                    <span className="ml-1 text-slate-500">
                      (koordinat otomatis saat hitung rute)
                    </span>
                  )}
                </span>
                {activeSchoolCoords && (
                  <a
                    href={`https://www.google.com/maps?q=${encodeURIComponent(
                      `${activeSchoolCoords.lat.toFixed(6)},${activeSchoolCoords.lng.toFixed(6)}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    Lihat Titik Sekolah
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* C. Data Orang Tua / Wali & Kontak Darurat */}
      {showSection('C') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
          <div className="border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 text-teal-700" />
              C. Data Orang Tua / Wali & Kontak Darurat
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Lengkapi data Ayah, Ibu, Wali (bila tidak tinggal dengan orang tua kandung), serta kontak darurat lainnya.
            </p>
          </div>

          {/* Ayah */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
            <h5 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-800">
              Data Ayah Kandung
            </h5>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Ayah
                </label>
                <input
                  value={p.namaAyah || ''}
                  onChange={(e) => setP('namaAyah', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Status Ayah
                </label>
                <select
                  value={p.statusAyah || ''}
                  onChange={(e) => setP('statusAyah', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Status --</option>
                  <option value="Masih hidup">Masih hidup</option>
                  <option value="Meninggal dunia">Meninggal dunia</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nomor HP / WhatsApp Aktif Ayah
                </label>
                <input
                  value={p.noHpAyah || ''}
                  onChange={(e) => setP('noHpAyah', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pendidikan Terakhir Ayah
                </label>
                <select
                  value={p.pendidikanAyah || ''}
                  onChange={(e) => setP('pendidikanAyah', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Pendidikan --</option>
                  <option value="Tidak Sekolah / SD">Tidak Sekolah / SD</option>
                  <option value="SMP / Sederajat">SMP / Sederajat</option>
                  <option value="SMA / SMK / Sederajat">SMA / SMK / Sederajat</option>
                  <option value="D1 / D2 / D3">D1 / D2 / D3</option>
                  <option value="S1 / D4">S1 / D4</option>
                  <option value="S2 / S3">S2 / S3</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pekerjaan Utama Ayah
                </label>
                <input
                  value={p.pekerjaanAyah || ''}
                  onChange={(e) => setP('pekerjaanAyah', e.target.value)}
                  placeholder="Contoh: Petani, Karyawan Swasta, ASN, Wiraswasta"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Penghasilan Rata-rata Ayah per Bulan
                </label>
                <select
                  value={p.penghasilanAyah || ''}
                  onChange={(e) => setP('penghasilanAyah', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Rentang Penghasilan --</option>
                  <option value="Tidak berpenghasilan">Tidak berpenghasilan</option>
                  <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                  <option value="Rp 1.000.000 - Rp 2.500.000">Rp 1.000.000 - Rp 2.500.000</option>
                  <option value="Rp 2.500.000 - Rp 5.000.000">Rp 2.500.000 - Rp 5.000.000</option>
                  <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                  <option value="> Rp 10.000.000">&gt; Rp 10.000.000</option>
                </select>
              </div>
            </div>
          </div>

          {/* Ibu */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
            <h5 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-800">
              Data Ibu Kandung
            </h5>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Ibu
                </label>
                <input
                  value={p.namaIbu || ''}
                  onChange={(e) => setP('namaIbu', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Status Ibu
                </label>
                <select
                  value={p.statusIbu || ''}
                  onChange={(e) => setP('statusIbu', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Status --</option>
                  <option value="Masih hidup">Masih hidup</option>
                  <option value="Meninggal dunia">Meninggal dunia</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nomor HP / WhatsApp Aktif Ibu
                </label>
                <input
                  value={p.noHpIbu || ''}
                  onChange={(e) => setP('noHpIbu', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pendidikan Terakhir Ibu
                </label>
                <select
                  value={p.pendidikanIbu || ''}
                  onChange={(e) => setP('pendidikanIbu', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Pendidikan --</option>
                  <option value="Tidak Sekolah / SD">Tidak Sekolah / SD</option>
                  <option value="SMP / Sederajat">SMP / Sederajat</option>
                  <option value="SMA / SMK / Sederajat">SMA / SMK / Sederajat</option>
                  <option value="D1 / D2 / D3">D1 / D2 / D3</option>
                  <option value="S1 / D4">S1 / D4</option>
                  <option value="S2 / S3">S2 / S3</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Pekerjaan Utama Ibu
                </label>
                <input
                  value={p.pekerjaanIbu || ''}
                  onChange={(e) => setP('pekerjaanIbu', e.target.value)}
                  placeholder="Contoh: Ibu Rumah Tangga, Pedagang, Guru, Karyawan"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Penghasilan Rata-rata Ibu per Bulan
                </label>
                <select
                  value={p.penghasilanIbu || ''}
                  onChange={(e) => setP('penghasilanIbu', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                >
                  <option value="">-- Pilih Rentang Penghasilan --</option>
                  <option value="Tidak berpenghasilan">Tidak berpenghasilan</option>
                  <option value="< Rp 1.000.000">&lt; Rp 1.000.000</option>
                  <option value="Rp 1.000.000 - Rp 2.500.000">Rp 1.000.000 - Rp 2.500.000</option>
                  <option value="Rp 2.500.000 - Rp 5.000.000">Rp 2.500.000 - Rp 5.000.000</option>
                  <option value="Rp 5.000.000 - Rp 10.000.000">Rp 5.000.000 - Rp 10.000.000</option>
                  <option value="> Rp 10.000.000">&gt; Rp 10.000.000</option>
                </select>
              </div>
            </div>
          </div>

          {/* Wali & Kontak Darurat */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
            <h5 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-800">
              Data Wali & Kontak Darurat Lainnya
            </h5>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Lengkap Wali (jika tidak tinggal bersama orang tua kandung)
                </label>
                <input
                  value={p.namaWali || ''}
                  onChange={(e) => setP('namaWali', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Hubungan Wali dengan Siswa
                </label>
                <input
                  value={p.hubunganWali || ''}
                  onChange={(e) => setP('hubunganWali', e.target.value)}
                  placeholder="Contoh: Kakek/Nenek, Paman/Bibi, Kakak, Ibu/Bapak Kos"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nomor HP / WhatsApp Aktif Wali
                </label>
                <input
                  value={p.noHpWali || ''}
                  onChange={(e) => setP('noHpWali', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Alamat Lengkap Wali
                </label>
                <input
                  value={p.alamatWali || ''}
                  onChange={(e) => setP('alamatWali', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Kontak Darurat Lainnya (Kerabat / Tetangga)
                </label>
                <input
                  value={p.namaKontakDarurat || ''}
                  onChange={(e) => setP('namaKontakDarurat', e.target.value)}
                  placeholder="Pihak yang bisa dihubungi mendadak"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nomor HP Kontak Darurat Lainnya
                </label>
                <input
                  value={p.noHpKontakDarurat || ''}
                  onChange={(e) => setP('noHpKontakDarurat', e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* D. Data Sosial-Ekonomi & Bantuan Pendidikan */}
      {showSection('D') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <Home className="h-4 w-4 text-teal-700" />
              D. Data Sosial-Ekonomi & Bantuan Pendidikan
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Informasi kondisi sosial-ekonomi keluarga untuk pendampingan beasiswa dan layanan kesejahteraan siswa.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                1. Anak ke-berapa
              </label>
              <input
                value={p.anakKe || ''}
                onChange={(e) => setP('anakKe', e.target.value)}
                placeholder="Contoh: 1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Jumlah Saudara Kandung
              </label>
              <input
                value={p.jumlahSaudara || ''}
                onChange={(e) => setP('jumlahSaudara', e.target.value)}
                placeholder="Contoh: 2"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2. Status Kepemilikan Rumah Keluarga
              </label>
              <select
                value={p.kepemilikanRumah || ''}
                onChange={(e) => setP('kepemilikanRumah', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Kepemilikan Rumah --</option>
                <option value="Milik sendiri">Milik sendiri</option>
                <option value="Sewa / Kontrak">Sewa / Kontrak</option>
                <option value="Menumpang">Menumpang</option>
                <option value="Rumah dinas">Rumah dinas</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                3. Status Penerima Bantuan Sosial / Pendidikan
              </label>
              <select
                value={p.penerimaBantuan || ''}
                onChange={(e) => setP('penerimaBantuan', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Status --</option>
                <option value="Tidak">Tidak</option>
                <option value="Ya">Ya</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                4. Jenis Bantuan yang Diterima
              </label>
              <select
                value={p.jenisBantuan || ''}
                onChange={(e) => setP('jenisBantuan', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Jenis Bantuan --</option>
                <option value="Tidak Ada">Tidak Ada</option>
                <option value="KIP">KIP (Kartu Indonesia Pintar)</option>
                <option value="PIP">PIP (Program Indonesia Pintar)</option>
                <option value="PKH">PKH (Program Keluarga Harapan)</option>
                <option value="KKS">KKS (Kartu Keluarga Sejahtera)</option>
                <option value="Beasiswa Daerah">Beasiswa Daerah</option>
                <option value="Beasiswa Swasta">Beasiswa Swasta</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                5. Nomor Kartu Bantuan (Nomor KIP / KKS jika ada)
              </label>
              <input
                value={p.nomorKartuBantuan || ''}
                onChange={(e) => setP('nomorKartuBantuan', e.target.value)}
                placeholder="Isi nomor kartu bantuan bila menerima"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                6. Kendala Ekonomi Keluarga Saat Ini (uraian singkat jika orang tua mengalami PHK, sakit menahun, atau kesulitan biaya)
              </label>
              <textarea
                rows={2}
                value={p.kendalaEkonomi || ''}
                onChange={(e) => setP('kendalaEkonomi', e.target.value)}
                placeholder="Tuliskan bila ada kendala ekonomi keluarga yang perlu diketahui wali kelas/BK..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </section>
      )}

      {/* E. Data Kesehatan Fisik & Psikologis */}
      {showSection('E') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <HeartPulse className="h-4 w-4 text-rose-600" />
              E. Data Kesehatan Fisik & Psikologis
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Membantu wali kelas dan Guru BK memberikan perhatian kesehatan fisik, alat bantu, maupun dukungan psikologis.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                1. Golongan Darah
              </label>
              <select
                value={p.golonganDarah || ''}
                onChange={(e) => setP('golonganDarah', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih --</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="AB">AB</option>
                <option value="O">O</option>
                <option value="Belum diketahui">Belum diketahui</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2a. Tinggi Badan (cm)
              </label>
              <input
                value={p.tinggiBadanCm || ''}
                onChange={(e) => setP('tinggiBadanCm', e.target.value)}
                placeholder="Contoh: 165"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2b. Berat Badan (kg)
              </label>
              <input
                value={p.beratBadanKg || ''}
                onChange={(e) => setP('beratBadanKg', e.target.value)}
                placeholder="Contoh: 55"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                3. Riwayat Penyakit Kronis / Bawaan (contoh: asma, epilepsi, jantung, diabetes, maag kronis, anemia)
              </label>
              <input
                value={p.riwayatPenyakit || ''}
                onChange={(e) => setP('riwayatPenyakit', e.target.value)}
                placeholder="Tulis 'Tidak ada' jika tidak memiliki riwayat penyakit kronis/bawaan"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                4. Riwayat Alergi (alergi obat-obatan tertentu atau makanan)
              </label>
              <input
                value={p.riwayatAlergi || ''}
                onChange={(e) => setP('riwayatAlergi', e.target.value)}
                placeholder="Tulis jenis obat/makanan penyebab alergi, atau 'Tidak ada'"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                5. Kebutuhan Alat Bantu Khusus (berkacamata minus/silinder, alat bantu dengar, atau alat bantu gerak)
              </label>
              <input
                value={p.alatBantuKhusus || ''}
                onChange={(e) => setP('alatBantuKhusus', e.target.value)}
                placeholder="Misal: Kacamata minus/silinder, alat bantu dengar, atau 'Tidak ada'"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
                6. Kondisi Psikologis / Emosional (catatan pribadi siswa terkait tingkat stres, kecemasan, atau trauma yang perlu diketahui wali kelas)
              </label>
              <textarea
                rows={2}
                value={p.kondisiPsikologis || ''}
                onChange={(e) => setP('kondisiPsikologis', e.target.value)}
                placeholder="Bersifat rahasia dan hanya diakses oleh wali kelas/Guru BK untuk pendampingan..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                7. Kerentanan Sosial di Kelas (riwayat mengalami perundungan/bullying atau kesulitan beradaptasi)
              </label>
              <textarea
                rows={2}
                value={p.kerentananSosial || ''}
                onChange={(e) => setP('kerentananSosial', e.target.value)}
                placeholder="Ceritakan bila pernah mengalami perundungan atau kendala adaptasi pergaulan di kelas..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </section>
      )}

      {/* F. Data Akademik, Minat & Kebiasaan */}
      {showSection('F') && (
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 border-b border-slate-100 pb-3">
            <h4 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
              <BookOpen className="h-4 w-4 text-blue-700" />
              F. Data Akademik, Minat & Kebiasaan
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Pemetaan potensi akademik, gaya belajar, bakat, cita-cita karir, dan kebiasaan belajar di rumah.
            </p>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                1. Asal Sekolah Sebelumnya (SMP/MTs asal atau kelas sebelumnya)
              </label>
              <input
                value={p.asalSekolah || ''}
                onChange={(e) => setP('asalSekolah', e.target.value)}
                placeholder="Contoh: SMP Negeri 1 ..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                2. Kecenderungan Gaya Belajar
              </label>
              <select
                value={p.gayaBelajar || ''}
                onChange={(e) => setP('gayaBelajar', e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Gaya Belajar --</option>
                <option value="Visual">Visual (Lebih mudah lewat gambar/grafik/membaca)</option>
                <option value="Auditori">Auditori (Lebih mudah lewat mendengar/diskusi)</option>
                <option value="Kinestetik">Kinestetik (Lebih mudah lewat praktik/gerakan)</option>
                <option value="Campuran">Campuran</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                3. Mata Pelajaran yang Paling Disukai
              </label>
              <input
                value={p.mapelDisukai || ''}
                onChange={(e) => setP('mapelDisukai', e.target.value)}
                placeholder="Contoh: Matematika, Informatika, Seni Budaya"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                4. Mata Pelajaran yang Dianggap Sulit
              </label>
              <input
                value={p.mapelSulit || ''}
                onChange={(e) => setP('mapelSulit', e.target.value)}
                placeholder="Contoh: Fisika, Bahasa Inggris"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                5. Hobi & Bakat Khusus
              </label>
              <input
                value={p.hobiBakat || ''}
                onChange={(e) => setP('hobiBakat', e.target.value)}
                placeholder="Contoh: Desain grafis, futsal, menulis, public speaking"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                6. Ekstrakurikuler & Organisasi yang Diikuti di Sekolah
              </label>
              <input
                value={p.ekstrakurikuler || ''}
                onChange={(e) => setP('ekstrakurikuler', e.target.value)}
                placeholder="Contoh: OSIS, Pramuka, PMR, Paskibra, Basket"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                7. Prestasi Akademik / Non-Akademik yang Pernah Diraih
              </label>
              <textarea
                rows={2}
                value={p.prestasi || ''}
                onChange={(e) => setP('prestasi', e.target.value)}
                placeholder="Sebutkan kejuaraan/peringkat/penghargaan yang pernah diraih (jika ada)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                8. Cita-cita & Rencana Setelah Lulus (Kuliah jurusan tertentu, bekerja, wirausaha, atau kedinasan/TNI/Polri)
              </label>
              <input
                value={p.citaCitaRencana || ''}
                onChange={(e) => setP('citaCitaRencana', e.target.value)}
                placeholder="Contoh: Kuliah Teknik Informatika / Kedinasan / Wirausaha kuliner"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                9. Aktivitas Rutin di Luar Jam Sekolah (mengikuti bimbingan belajar, bekerja paruh waktu, membantu usaha orang tua, atau mengasuh adik)
              </label>
              <input
                value={p.aktivitasLuarSekolah || ''}
                onChange={(e) => setP('aktivitasLuarSekolah', e.target.value)}
                placeholder="Tuliskan kegiatan rutin setelah pulang sekolah atau akhir pekan"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                10. Kepemilikan Gawai & Akses Internet di Rumah (HP milik sendiri/bergantian, ketersediaan kuota/Wi-Fi)
              </label>
              <input
                value={p.aksesGawaiInternet || ''}
                onChange={(e) => setP('aksesGawaiInternet', e.target.value)}
                placeholder="Contoh: HP milik sendiri + Wi-Fi rumah / Bergantian dengan orang tua + kuota seluler"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>
        </section>
      )}

      {/* Stepper Footer when viewing single section */}
      {activeSection !== 'ALL' && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={currentIdx <= 0}
            onClick={() => setActiveSection(sectionOrder[currentIdx - 1])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Bagian Sebelumnya
          </button>
          <span className="text-[11px] font-medium text-slate-500">
            Bagian {currentIdx + 1} dari {sectionOrder.length}
          </span>
          <button
            type="button"
            disabled={currentIdx >= sectionOrder.length - 1}
            onClick={() => setActiveSection(sectionOrder[currentIdx + 1])}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            Bagian Berikutnya
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      <MapLocationPickerModal
        open={showMapPicker}
        initialLat={p.koordinatLat}
        initialLng={p.koordinatLng}
        initialAddressHint={addressSearchHint}
        fallbackCenter={activeSchoolCoords}
        autoSearchCenterQuery={schoolSearchQueries[0] || buildSchoolAddressText(settings)}
        referenceMarker={
          activeSchoolCoords
            ? {
                lat: activeSchoolCoords.lat,
                lng: activeSchoolCoords.lng,
                title: schoolDisplayName,
              }
            : null
        }
        onClose={() => setShowMapPicker(false)}
        onConfirm={(loc) => {
          const nextPerwalian: StudentPerwalianData = {
            ...(student.perwalian || {}),
            koordinatLat: loc.lat,
            koordinatLng: loc.lng,
            googleMapsUrl: loc.googleMapsUrl,
          };
          onChangeStudent((prev) => ({
            ...prev,
            perwalian: {
              ...(prev.perwalian || {}),
              koordinatLat: loc.lat,
              koordinatLng: loc.lng,
              googleMapsUrl: loc.googleMapsUrl,
            },
          }));
          setGpsStatus(
            `Titik lokasi dipilih dari peta (${loc.lat}, ${loc.lng}).`
          );
          triggerCommuteAutoFill(
            nextPerwalian.modaTransportasi || '',
            nextPerwalian,
            { preserveManualDistance: false }
          );
        }}
      />

      {mapsApiKey && routeJob && (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={['marker', 'places', 'routes']}
          language="id"
          region="ID"
        >
          <GoogleRoutesCommuteRunner
            job={routeJob}
            onResolvedSchool={(coords, label) => {
              if (!adminSchoolCoords) {
                setAutoSchoolLocation({ coords, label });
              }
            }}
            onResolved={(reqId, res) => {
              if (reqId !== routeRequestIdRef.current) return;
              autoDistanceSourceRef.current = 'google-routes';
              if (res.durationMinutes) {
                autoDurationRef.current = true;
              }
              setIsComputingRoute(false);
              setRouteJob(null);
              onChangeStudent((prev) => ({
                ...prev,
                perwalian: {
                  ...(prev.perwalian || {}),
                  jarakTempuhKm: res.distanceKm,
                  ...(res.durationMinutes
                    ? { waktuTempuhMenit: res.durationMinutes }
                    : {}),
                },
              }));
              const coordSuffix =
                res.originCoords && res.destCoords
                  ? ` (${res.originCoords.lat.toFixed(5)}, ${res.originCoords.lng.toFixed(
                      5
                    )} → ${res.destCoords.lat.toFixed(5)}, ${res.destCoords.lng.toFixed(5)})`
                  : '';
              if (!res.durationMinutes) {
                setCommuteStatus(
                  `Jarak ke ${schoolDisplayName} terisi otomatis via rute Google Maps (${res.distanceKm} km)${coordSuffix}. Pilih Moda Transportasi untuk menghitung waktu tempuh nyata.`
                );
              } else {
                setCommuteStatus(
                  res.exactRoute
                    ? `Terisi otomatis via rute nyata Google Maps (${res.distanceKm} km · ${res.durationMinutes} menit)${coordSuffix}.`
                    : `Terisi otomatis via jarak rute Google Maps (${res.distanceKm} km · estimasi ${res.durationMinutes} menit)${coordSuffix}.`
                );
              }
            }}
            onFailed={(reqId, failedJob) => {
              if (reqId !== routeRequestIdRef.current) return;
              setRouteJob(null);
              void runServerCommuteFallback(reqId, failedJob);
            }}
          />
        </APIProvider>
      )}
    </div>
  );
};
