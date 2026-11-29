import React, { useEffect, useState } from 'react';
import { APIProvider, useMapsLibrary } from '@vis.gl/react-google-maps';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  CheckCircle2,
  Crosshair,
  Database,
  ExternalLink,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Move,
  Plus,
  RotateCcw,
  Save,
  Search,
  Stamp,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ALL_CLASSES } from '../data/seedData';
import { resolveSchoolLocationApi } from '../services/apiClient';
import {
  buildSchoolAddressText,
  buildSchoolDisplayName,
  buildSchoolSearchQueries,
  extractCoordsFromMapsUrl,
  parseLatLngPair,
} from '../utils/commuteCalculator';
import {
  AppSettings,
  CloudConfig,
  KopSuratLine,
  ParagraphAlign,
  PrintOrientation,
  PrintPaperSize,
  PrintVisibilityOptions,
  ReportDateMode,
  SignatureBlockConfig,
  SignatureLayoutConfig,
  SignatureLine,
  SignatureOverlayAsset,
} from '../types';
import { getSchoolClasses } from '../utils/classUtils';
import { compressImageFileToDataUrl } from '../utils/imageUrlUtils';
import { PAPER_SIZE_LIST } from '../utils/paperUtils';
import {
  buildDefaultSignatureLayout,
  formatCityDateLine,
  formatIndonesianDate,
  getTodayIsoDate,
  parseIndonesianDateToIso,
  resolvePrintVisibility,
  resolveReportDateText,
  resolveSignatureLayout,
  sanitizeLegacySignatureSettings,
  SIGNATURE_FONT_FAMILIES,
} from '../utils/signatureUtils';
import { MapLocationPickerModal } from './MapLocationPickerModal';
import { ResilientImage } from './ResilientImage';
import {
  SelectedCanvasItem,
  SignatureStudioCanvas,
} from './SignatureStudioCanvas';

interface SettingsViewProps {
  settings: AppSettings;
  cloudConfig: CloudConfig;
  onSaveSettings: (next: AppSettings) => void;
  onOpenCloudConfig: () => void;
}

const GooglePlacesSchoolLookupRunner: React.FC<{
  queries: string[];
  onResolved: (loc: { lat: string; lng: string; label: string }) => void;
  onFallbackNeeded: () => void;
}> = ({ queries, onResolved, onFallbackNeeded }) => {
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (!placesLib) return;
    let cancelled = false;

    const runLookup = async () => {
      for (const query of queries) {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: query,
            fields: ['location', 'displayName', 'formattedAddress'],
            region: 'id',
            maxResultCount: 1,
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          if (cancelled) return;
          const place = places?.[0];
          if (place?.location) {
            onResolved({
              lat: place.location.lat().toFixed(6),
              lng: place.location.lng().toFixed(6),
              label: place.formattedAddress || place.displayName || query,
            });
            return;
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
      if (!cancelled) {
        onFallbackNeeded();
      }
    };

    void runLookup();
    return () => {
      cancelled = true;
    };
  }, [placesLib, queries, onResolved, onFallbackNeeded]);

  return null;
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  cloudConfig,
  onSaveSettings,
  onOpenCloudConfig,
}) => {
  const mapsApiKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ||
    '';
  const [draft, setDraft] = useState<AppSettings>(() => {
    const clean = sanitizeLegacySignatureSettings(settings);
    return {
      ...clean,
      classes: getSchoolClasses(clean),
      printVisibility: resolvePrintVisibility(clean),
      signatureLayout: resolveSignatureLayout(clean),
    };
  });
  const [isDirty, setIsDirty] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [savedMsg, setSavedMsg] = useState(false);
  const [activeBlockTab, setActiveBlockTab] = useState<'leftBlock' | 'rightBlock'>(
    'rightBlock'
  );
  const [activeOverlayTab, setActiveOverlayTab] = useState<
    'stamp' | 'leftSignImg' | 'rightSignImg'
  >('stamp');
  const [selectedCanvasItem, setSelectedCanvasItem] =
    useState<SelectedCanvasItem>(null);
  const [showSchoolMapPicker, setShowSchoolMapPicker] = useState(false);
  const [schoolGpsMsg, setSchoolGpsMsg] = useState<string | null>(null);
  const [schoolMapsPaste, setSchoolMapsPaste] = useState('');
  const [isResolvingSchool, setIsResolvingSchool] = useState(false);
  const [placesLookupQueries, setPlacesLookupQueries] = useState<string[] | null>(
    null
  );

  useEffect(() => {
    if (!isDirty) {
      const clean = sanitizeLegacySignatureSettings(settings);
      setDraft({
        ...clean,
        classes: getSchoolClasses(clean),
        printVisibility: resolvePrintVisibility(clean),
        signatureLayout: resolveSignatureLayout(clean),
      });
    }
  }, [settings, isDirty]);

  const updateDraft = (updater: (prev: AppSettings) => AppSettings) => {
    setIsDirty(true);
    setDraft(updater);
  };

  const sigLayout = resolveSignatureLayout(draft);
  const draftClasses = getSchoolClasses(draft);

  const handleImageUpload = (
    field: 'appLogoUrl' | 'kopLogoLeft' | 'kopLogoRight',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void compressImageFileToDataUrl(file, {
      maxSide: 420,
      maxChars: 185000,
      preferPng: true,
    })
      .then((optimized) => {
        updateDraft((prev) => ({ ...prev, [field]: optimized }));
      })
      .catch(() => undefined);
    e.target.value = '';
  };

  const handleOverlayUpload = (
    assetKey: 'stamp' | 'leftSignImg' | 'rightSignImg',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void compressImageFileToDataUrl(file, {
      maxSide: 480,
      maxChars: 175000,
      preferPng: true,
    })
      .then((optimized) => {
        updateOverlay(assetKey, { imageUrl: optimized });
        setSelectedCanvasItem(assetKey);
      })
      .catch(() => undefined);
    e.target.value = '';
  };

  const updateKopLine = (index: number, patch: Partial<KopSuratLine>) => {
    updateDraft((prev) => {
      const nextLines = [...prev.kopLines];
      nextLines[index] = { ...nextLines[index], ...patch };
      return { ...prev, kopLines: nextLines };
    });
  };

  const updateSignatureLayout = (nextLayout: SignatureLayoutConfig) => {
    updateDraft((prev) => ({
      ...prev,
      signatureLayout: nextLayout,
    }));
  };

  const updateBlock = (
    blockKey: 'leftBlock' | 'rightBlock',
    patch: Partial<SignatureBlockConfig>
  ) => {
    updateSignatureLayout({
      ...sigLayout,
      [blockKey]: {
        ...sigLayout[blockKey],
        ...patch,
      },
    });
  };

  const updateBlockLine = (
    blockKey: 'leftBlock' | 'rightBlock',
    lineIdx: number,
    patch: Partial<SignatureLine>
  ) => {
    const lines = [...sigLayout[blockKey].lines];
    lines[lineIdx] = { ...lines[lineIdx], ...patch };
    updateBlock(blockKey, { lines });
  };

  const addBlockLine = (blockKey: 'leftBlock' | 'rightBlock') => {
    const existing = sigLayout[blockKey].lines;
    const last = existing[existing.length - 1];
    const nextLine: SignatureLine = {
      id: `sig-${blockKey}-${Date.now()}`,
      text: 'Baris Tanda Tangan Baru',
      fontFamily: last?.fontFamily || 'Times New Roman',
      fontSize: last?.fontSize || 12,
      bold: false,
      italic: false,
      underline: false,
      spaceAfterPx: 2,
    };
    updateBlock(blockKey, { lines: [...existing, nextLine] });
  };

  const removeBlockLine = (
    blockKey: 'leftBlock' | 'rightBlock',
    lineIdx: number
  ) => {
    const lines = sigLayout[blockKey].lines;
    updateBlock(blockKey, { lines: lines.filter((_, i) => i !== lineIdx) });
  };

  const moveBlockLine = (
    blockKey: 'leftBlock' | 'rightBlock',
    lineIdx: number,
    dir: -1 | 1
  ) => {
    const lines = [...sigLayout[blockKey].lines];
    const targetIdx = lineIdx + dir;
    if (targetIdx < 0 || targetIdx >= lines.length) return;
    const [moved] = lines.splice(lineIdx, 1);
    lines.splice(targetIdx, 0, moved);
    updateBlock(blockKey, { lines });
  };

  const applyFontToAllLines = (
    blockKey: 'leftBlock' | 'rightBlock',
    fontFamily: string,
    fontSize: number
  ) => {
    const lines = sigLayout[blockKey].lines.map((l) => ({
      ...l,
      fontFamily,
      fontSize,
    }));
    updateBlock(blockKey, { lines });
  };

  const updateOverlay = (
    assetKey: 'stamp' | 'leftSignImg' | 'rightSignImg',
    patch: Partial<SignatureOverlayAsset>
  ) => {
    updateSignatureLayout({
      ...sigLayout,
      [assetKey]: {
        ...sigLayout[assetKey],
        ...patch,
      },
    });
  };

  const handleSwapBlocks = () => {
    updateSignatureLayout({
      ...sigLayout,
      leftBlock: {
        ...sigLayout.leftBlock,
        xPct: sigLayout.rightBlock.xPct,
        yPct: sigLayout.rightBlock.yPct,
      },
      rightBlock: {
        ...sigLayout.rightBlock,
        xPct: sigLayout.leftBlock.xPct,
        yPct: sigLayout.leftBlock.yPct,
      },
    });
  };

  const handleResetSignaturePositions = () => {
    const fresh = buildDefaultSignatureLayout(draft);
    updateSignatureLayout({
      ...sigLayout,
      areaHeightPx: fresh.areaHeightPx,
      leftBlock: {
        ...sigLayout.leftBlock,
        xPct: fresh.leftBlock.xPct,
        yPct: fresh.leftBlock.yPct,
        widthPct: fresh.leftBlock.widthPct,
      },
      rightBlock: {
        ...sigLayout.rightBlock,
        xPct: fresh.rightBlock.xPct,
        yPct: fresh.rightBlock.yPct,
        widthPct: fresh.rightBlock.widthPct,
      },
      stamp: {
        ...sigLayout.stamp,
        xPct: fresh.stamp.xPct,
        yPct: fresh.stamp.yPct,
        scale: fresh.stamp.scale,
        rotation: fresh.stamp.rotation,
      },
      leftSignImg: {
        ...sigLayout.leftSignImg,
        xPct: fresh.leftSignImg.xPct,
        yPct: fresh.leftSignImg.yPct,
        scale: fresh.leftSignImg.scale,
      },
      rightSignImg: {
        ...sigLayout.rightSignImg,
        xPct: fresh.rightSignImg.xPct,
        yPct: fresh.rightSignImg.yPct,
        scale: fresh.rightSignImg.scale,
      },
    });
  };

  const applyCityDateToSettings = (
    prev: AppSettings,
    nextCity: string,
    nextMode: ReportDateMode,
    nextManualDate: string
  ): AppSettings => {
    const resolvedDate = resolveReportDateText({
      reportDateMode: nextMode,
      signDate: nextManualDate,
    });
    const layout = resolveSignatureLayout(prev);
    const lines = [...layout.rightBlock.lines];
    if (lines.length > 0) {
      const idx = lines.findIndex((l) => l.id === 'sig-r-date');
      const targetIdx = idx >= 0 ? idx : 0;
      lines[targetIdx] = {
        ...lines[targetIdx],
        text: formatCityDateLine(nextCity, resolvedDate),
      };
    }
    return {
      ...prev,
      signCity: nextCity,
      reportDateMode: nextMode,
      signDate: nextManualDate,
      signatureLayout: {
        ...layout,
        rightBlock: {
          ...layout.rightBlock,
          lines,
        },
      },
    };
  };

  const syncCityDateToRightLine1 = () => {
    updateDraft((prev) =>
      applyCityDateToSettings(
        prev,
        prev.signCity,
        prev.reportDateMode === 'manual' ? 'manual' : 'auto',
        prev.signDate
      )
    );
  };

  const handleSelectFromCanvas = (item: SelectedCanvasItem) => {
    setSelectedCanvasItem(item);
    if (item === 'leftBlock' || item === 'rightBlock') {
      setActiveBlockTab(item);
    } else if (
      item === 'stamp' ||
      item === 'leftSignImg' ||
      item === 'rightSignImg'
    ) {
      setActiveOverlayTab(item);
    }
  };

  const handleAddClass = () => {
    const clean = newClassName.trim().slice(0, 32);
    if (!clean || draftClasses.includes(clean)) return;
    updateDraft((prev) => ({
      ...prev,
      classes: [...getSchoolClasses(prev), clean],
    }));
    setNewClassName('');
  };

  const handleRenameClass = (idx: number, nextName: string) => {
    const clean = nextName.slice(0, 32);
    updateDraft((prev) => {
      const nextList = [...getSchoolClasses(prev)];
      nextList[idx] = clean;
      return { ...prev, classes: nextList };
    });
  };

  const handleMoveClass = (idx: number, dir: -1 | 1) => {
    const nextList = [...draftClasses];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= nextList.length) return;
    const [moved] = nextList.splice(idx, 1);
    nextList.splice(targetIdx, 0, moved);
    updateDraft((prev) => ({ ...prev, classes: nextList }));
  };

  const handleRemoveClass = (idx: number) => {
    if (draftClasses.length <= 1) return;
    updateDraft((prev) => ({
      ...prev,
      classes: getSchoolClasses(prev).filter((_, i) => i !== idx),
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedClasses = getSchoolClasses({
      classes: draftClasses.map((c) => c.trim()).filter(Boolean),
    });
    const finalSettings: AppSettings = {
      ...draft,
      classes: cleanedClasses,
      signatureLayout: sigLayout,
    };
    onSaveSettings(finalSettings);
    setDraft(finalSettings);
    setIsDirty(false);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 3000);
  };

  const activeBlock = sigLayout[activeBlockTab];
  const activeOverlay = sigLayout[activeOverlayTab];
  const firstLineFont = activeBlock.lines[0]?.fontFamily || 'Times New Roman';
  const firstLineSize = activeBlock.lines[0]?.fontSize || 12;

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Pengaturan Identitas Web, Kop Surat, Tanda Tangan & Database
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Atur identitas aplikasi, kop surat, serta tata letak tanda tangan, font, paragraf, dan stempel untuk seluruh laporan resmi.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenCloudConfig}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
          >
            <Database className="h-4 w-4 text-teal-700" />
            Database Cloud ({cloudConfig.provider.toUpperCase()})
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            Simpan Pengaturan
          </button>
        </div>
      </div>

      {savedMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          Pengaturan Identitas Web, Kop Surat & Studio Tanda Tangan berhasil disimpan.
        </div>
      )}

      {/* 1. Identitas Web */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          1. Identitas Web Aplikasi
        </h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Aplikasi
            </label>
            <input
              type="text"
              value={draft.appName}
              onChange={(e) => updateDraft((p) => ({ ...p, appName: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Subjudul / Deskripsi Singkat
            </label>
            <input
              type="text"
              value={draft.appSubtitle}
              onChange={(e) => updateDraft((p) => ({ ...p, appSubtitle: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Logo Aplikasi (Link URL / Google Drive atau Unggah File Gambar)
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {draft.appLogoUrl && (
                <ResilientImage
                  src={draft.appLogoUrl}
                  alt="Preview Logo"
                  fallbackName={draft.appName}
                  className="h-11 w-11 rounded-lg border border-slate-200 object-contain p-1"
                />
              )}
              <input
                type="text"
                value={draft.appLogoUrl}
                onChange={(e) => updateDraft((p) => ({ ...p, appLogoUrl: e.target.value }))}
                placeholder="https://... atau link Google Drive atau unggah gambar"
                className="min-w-[220px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                Unggah Logo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('appLogoUrl', e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <MapPin className="h-3.5 w-3.5 text-teal-700" />
                  Titik Koordinat Lokasi Sekolah ({buildSchoolDisplayName(draft)})
                </span>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Digunakan sebagai titik tujuan perhitungan jarak (km) &amp; waktu tempuh (menit) dari titik rumah siswa.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isResolvingSchool}
                  onClick={async () => {
                    const queries = buildSchoolSearchQueries(draft);
                    setIsResolvingSchool(true);
                    setSchoolGpsMsg(
                      `Mencari koordinat ${buildSchoolDisplayName(draft)}...`
                    );
                    if (mapsApiKey) {
                      setPlacesLookupQueries(queries);
                      return;
                    }
                    try {
                      const res = await resolveSchoolLocationApi({
                        queries,
                        ignoreSaved: true,
                      });
                      const lat = res.lat.toFixed(6);
                      const lng = res.lng.toFixed(6);
                      updateDraft((p) => ({ ...p, schoolLat: lat, schoolLng: lng }));
                      setSchoolGpsMsg(
                        `Koordinat ${buildSchoolDisplayName(draft)} ditemukan (${lat}, ${lng}) — ${res.label}. Klik Simpan Pengaturan untuk menerapkan.`
                      );
                    } catch (err) {
                      setSchoolGpsMsg(
                        err instanceof Error
                          ? err.message
                          : 'Lokasi sekolah belum ditemukan otomatis. Silakan pilih langsung di peta.'
                      );
                    } finally {
                      setIsResolvingSchool(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                >
                  {isResolvingSchool ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Cari Otomatis {buildSchoolDisplayName(draft)}
                </button>
                <button
                  type="button"
                  onClick={() => setShowSchoolMapPicker(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-800"
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  Pilih Lokasi Sekolah di Peta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (typeof navigator === 'undefined' || !navigator.geolocation) {
                      setSchoolGpsMsg('Perangkat/browser tidak mendukung GPS otomatis.');
                      return;
                    }
                    setSchoolGpsMsg('Mengambil titik GPS lokasi sekolah...');
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        const lat = pos.coords.latitude.toFixed(6);
                        const lng = pos.coords.longitude.toFixed(6);
                        updateDraft((p) => ({ ...p, schoolLat: lat, schoolLng: lng }));
                        setSchoolGpsMsg(
                          `Koordinat sekolah berhasil diambil (${lat}, ${lng}). Klik Simpan Pengaturan untuk menyimpan.`
                        );
                      },
                      () => {
                        setSchoolGpsMsg('Izin lokasi ditolak atau GPS belum aktif.');
                      },
                      { enableHighAccuracy: true, timeout: 8000 }
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Ambil GPS Sekolah
                </button>
                {parseLatLngPair(draft.schoolLat, draft.schoolLng) && (
                  <a
                    href={`https://www.google.com/maps?q=${encodeURIComponent(
                      `${draft.schoolLat?.trim()},${draft.schoolLng?.trim()}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-blue-600" />
                    Cek di Google Maps
                  </a>
                )}
              </div>
            </div>
            {schoolGpsMsg && (
              <p className="text-[11px] font-medium text-slate-600">{schoolGpsMsg}</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Latitude Sekolah
                </label>
                <input
                  type="text"
                  value={draft.schoolLat || ''}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, schoolLat: e.target.value }))
                  }
                  placeholder="Belum diatur — gunakan Cari Otomatis / Pilih di Peta"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Longitude Sekolah
                </label>
                <input
                  type="text"
                  value={draft.schoolLng || ''}
                  onChange={(e) =>
                    updateDraft((p) => ({ ...p, schoolLng: e.target.value }))
                  }
                  placeholder="Belum diatur — gunakan Cari Otomatis / Pilih di Peta"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Atau Tempel Tautan Google Maps Lokasi Sekolah
                </label>
                <input
                  type="text"
                  value={schoolMapsPaste}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSchoolMapsPaste(val);
                    const extracted = extractCoordsFromMapsUrl(val);
                    if (extracted) {
                      const lat = extracted.lat.toFixed(6);
                      const lng = extracted.lng.toFixed(6);
                      updateDraft((p) => ({ ...p, schoolLat: lat, schoolLng: lng }));
                      setSchoolGpsMsg(
                        `Koordinat sekolah terbaca dari tautan (${lat}, ${lng}). Klik Simpan Pengaturan.`
                      );
                    }
                  }}
                  placeholder="Tempel link share Google Maps SMA Negeri 1 Kudus untuk mengisi Lat/Lng otomatis"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Kop Surat */}
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <h3 className="font-display text-base font-semibold text-slate-900">
          2. Kop Surat Resmi (2 Logo & 6 Baris Tulisan)
        </h3>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Logo Kop Kiri (URL / Unggah)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft.kopLogoLeft}
                onChange={(e) => updateDraft((p) => ({ ...p, kopLogoLeft: e.target.value }))}
                placeholder="URL langsung / Link Google Drive..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                File
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('kopLogoLeft', e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Logo Kop Kanan (URL / Google Drive / Unggah)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft.kopLogoRight}
                onChange={(e) => updateDraft((p) => ({ ...p, kopLogoRight: e.target.value }))}
                placeholder="URL langsung / Link Google Drive..."
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
                <Upload className="h-3.5 w-3.5" />
                File
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleImageUpload('kopLogoRight', e)}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-2.5">
          <p className="text-xs font-semibold text-slate-700">
            6 Baris Teks Kop Surat (Dengan Jenis & Ukuran Huruf)
          </p>
          {draft.kopLines.map((line, idx) => (
            <div
              key={idx}
              className="grid items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 sm:grid-cols-12"
            >
              <span className="font-mono text-[11px] font-semibold text-slate-500 sm:col-span-1">
                #{idx + 1}
              </span>
              <input
                type="text"
                value={line.text}
                onChange={(e) => updateKopLine(idx, { text: e.target.value })}
                placeholder={`Teks baris ke-${idx + 1}`}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
              />
              <select
                value={line.fontFamily}
                onChange={(e) => updateKopLine(idx, { fontFamily: e.target.value })}
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs sm:col-span-3"
              >
                {SIGNATURE_FONT_FAMILIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={8}
                max={28}
                value={line.fontSize}
                onChange={(e) =>
                  updateKopLine(idx, { fontSize: Number(e.target.value) || 12 })
                }
                className="rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs sm:col-span-1"
                title="Ukuran huruf (px)"
              />
              <div className="flex items-center gap-2 sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-slate-700">
                  <input
                    type="checkbox"
                    checked={line.bold}
                    onChange={(e) => updateKopLine(idx, { bold: e.target.checked })}
                    className="accent-blue-600"
                  />
                  B
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1 text-xs italic text-slate-700">
                  <input
                    type="checkbox"
                    checked={line.italic}
                    onChange={(e) => updateKopLine(idx, { italic: e.target.checked })}
                    className="accent-blue-600"
                  />
                  I
                </label>
              </div>
            </div>
          ))}
        </div>

        {/* Live Kop Surat Preview */}
        <div className="mt-6 rounded-lg border border-slate-300 bg-white p-5">
          <p className="mb-2 text-[11px] font-semibold text-slate-400">
            Pratinjau Kop Surat
          </p>
          <div className="flex items-center justify-between gap-4 border-b-4 border-double border-slate-900 pb-3">
            {draft.kopLogoLeft ? (
              <ResilientImage
                src={draft.kopLogoLeft}
                alt="Kop Kiri"
                fallbackName="Kop Kiri"
                className="h-16 w-16 shrink-0 object-contain"
              />
            ) : (
              <div className="h-16 w-16 shrink-0" />
            )}
            <div className="flex-1 text-center">
              {draft.kopLines.map((line, i) =>
                line.text.trim() ? (
                  <div
                    key={i}
                    style={{
                      fontFamily: line.fontFamily,
                      fontSize: `${line.fontSize}px`,
                      fontWeight: line.bold ? 700 : 400,
                      fontStyle: line.italic ? 'italic' : 'normal',
                    }}
                    className="leading-snug text-slate-900"
                  >
                    {line.text}
                  </div>
                ) : null
              )}
            </div>
            {draft.kopLogoRight ? (
              <ResilientImage
                src={draft.kopLogoRight}
                alt="Kop Kanan"
                fallbackName="Kop Kanan"
                className="h-16 w-16 shrink-0 object-contain"
              />
            ) : (
              <div className="h-16 w-16 shrink-0" />
            )}
          </div>
        </div>
      </div>

      {/* 3. Studio Tanda Tangan, Paragraf, Baris Dinamis & Stempel */}
      <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-slate-900">
              3. Studio Tanda Tangan, Font, Paragraf & Stempel Resmi
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Seret blok teks tanda tangan, gambar TTD, maupun stempel langsung pada kanvas di bawah. Saat mencetak/ekspor laporan, nama &amp; NIP pada blok kanan otomatis menyesuaikan dengan user yang sedang login.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSwapBlocks}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 text-blue-600" />
              Tukar Kiri ↔ Kanan
            </button>
            <button
              type="button"
              onClick={handleResetSignaturePositions}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-600" />
              Reset Posisi
            </button>
          </div>
        </div>

        {/* City / Date Mode & Quick Sync, Print Paper Size, Print Orientation & Canvas Height */}
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Kota Terbit
            </label>
            <input
              value={draft.signCity}
              onChange={(e) => {
                const nextCity = e.target.value;
                updateDraft((p) =>
                  applyCityDateToSettings(
                    p,
                    nextCity,
                    p.reportDateMode === 'manual' ? 'manual' : 'auto',
                    p.signDate
                  )
                );
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Mode Tanggal
            </label>
            <select
              value={draft.reportDateMode === 'manual' ? 'manual' : 'auto'}
              onChange={(e) => {
                const nextMode = e.target.value as ReportDateMode;
                updateDraft((p) =>
                  applyCityDateToSettings(
                    p,
                    p.signCity,
                    nextMode,
                    p.signDate || formatIndonesianDate(new Date())
                  )
                );
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="auto">Otomatis (Hari Ini)</option>
              <option value="manual">Atur Manual</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              {draft.reportDateMode === 'manual'
                ? 'Tanggal Laporan (Kalender / Teks)'
                : 'Tanggal Otomatis Hari Ini'}
            </label>
            {draft.reportDateMode === 'manual' ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={parseIndonesianDateToIso(draft.signDate) || getTodayIsoDate()}
                  onChange={(e) => {
                    const formatted = formatIndonesianDate(e.target.value);
                    updateDraft((p) =>
                      applyCityDateToSettings(p, p.signCity, 'manual', formatted)
                    );
                  }}
                  aria-label="Pilih tanggal kalender"
                  className="w-32 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                />
                <input
                  value={draft.signDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDraft((p) =>
                      applyCityDateToSettings(p, p.signCity, 'manual', val)
                    );
                  }}
                  placeholder="cth. 24 November 2026"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                />
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
                <span>{formatIndonesianDate(new Date())}</span>
                <span className="text-[10px] font-medium text-emerald-700">Auto</span>
              </div>
            )}
          </div>
          <div className="sm:col-span-1">
            <button
              type="button"
              onClick={syncCityDateToRightLine1}
              title="Sinkronkan Kota & Tanggal ke Baris #1 Kanan"
              className="w-full rounded-lg border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
            >
              Terapkan
            </button>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Jenis Kertas Cetak
            </label>
            <select
              value={draft.printPaperSize || 'A4'}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  printPaperSize: e.target.value as PrintPaperSize,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              {PAPER_SIZE_LIST.map((paper) => (
                <option key={paper.id} value={paper.id}>
                  {paper.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-semibold text-slate-700">
              Posisi Cetak Default
            </label>
            <select
              value={draft.printOrientation || 'portrait'}
              onChange={(e) =>
                updateDraft((p) => ({
                  ...p,
                  printOrientation: e.target.value as PrintOrientation,
                }))
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="portrait">Portrait (Tegak)</option>
              <option value="landscape">Landscape (Mendatar)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span>Tinggi TTD</span>
              <span className="font-mono text-slate-500 tabular-nums">
                {sigLayout.areaHeightPx}px
              </span>
            </label>
            <input
              type="range"
              min={180}
              max={420}
              step={10}
              value={sigLayout.areaHeightPx}
              onChange={(e) =>
                updateSignatureLayout({
                  ...sigLayout,
                  areaHeightPx: Number(e.target.value),
                })
              }
              className="w-full accent-blue-600"
            />
          </div>
        </div>

        {/* Default Print Visibility Checkboxes */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <span className="mr-1 text-xs font-semibold text-slate-700">
            Elemen Tampil Default Saat Cetak / Ekspor:
          </span>
          {(
            [
              { key: 'showKopSurat', label: 'Kop Surat' },
              { key: 'showLeftBlock', label: 'TTD Kepsek (Kiri)' },
              { key: 'showRightBlock', label: 'TTD User / BK (Kanan)' },
              { key: 'showSignatureImages', label: 'Gambar Tanda Tangan' },
              { key: 'showStamp', label: 'Stempel Resmi' },
            ] as const
          ).map((item) => {
            const currentVis = resolvePrintVisibility(draft);
            const active = currentVis[item.key];
            return (
              <label
                key={item.key}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-blue-200 bg-blue-50 text-blue-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => {
                    const nextVis: PrintVisibilityOptions = {
                      ...currentVis,
                      [item.key]: e.target.checked,
                    };
                    updateDraft((p) => ({ ...p, printVisibility: nextVis }));
                  }}
                  className="accent-blue-600"
                />
                {item.label}
              </label>
            );
          })}
        </div>

        {/* Interactive Drag & Drop + Zoom Canvas */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <Move className="h-3.5 w-3.5 text-blue-600" />
              Kanvas Interaktif (Skala &amp; lebar mengikuti kertas cetak; klik &amp; geser bebas blok TTD, gambar TTD, atau stempel)
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-100/70 p-4 pt-8">
            <div
              className={`mx-auto ${
                (draft.printOrientation || 'portrait') === 'landscape'
                  ? 'max-w-6xl'
                  : draft.printPaperSize === 'A5'
                  ? 'max-w-2xl'
                  : draft.printPaperSize === 'B5'
                  ? 'max-w-3xl'
                  : 'max-w-4xl'
              }`}
            >
              <SignatureStudioCanvas
                settings={draft}
                editable={true}
                visibility={draft.printVisibility}
                selectedItem={selectedCanvasItem}
                onSelectItem={handleSelectFromCanvas}
                onChangeLayout={updateSignatureLayout}
              />
            </div>
          </div>
        </div>

        {/* Section A: Paragraph, Position & Dynamic Lines Editor */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveBlockTab('leftBlock');
                  setSelectedCanvasItem('leftBlock');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeBlockTab === 'leftBlock'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Blok Tanda Tangan Kiri ({sigLayout.leftBlock.lines.length} baris)
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveBlockTab('rightBlock');
                  setSelectedCanvasItem('rightBlock');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  activeBlockTab === 'rightBlock'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Blok Tanda Tangan Kanan ({sigLayout.rightBlock.lines.length} baris)
              </button>
            </div>

            <button
              type="button"
              onClick={() => addBlockLine(activeBlockTab)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris
            </button>
          </div>

          {/* Paragraph & Position Controls for Active Block */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Perataan Paragraf
              </label>
              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
                {(
                  [
                    { val: 'left', icon: AlignLeft, title: 'Rata Kiri' },
                    { val: 'center', icon: AlignCenter, title: 'Rata Tengah' },
                    { val: 'right', icon: AlignRight, title: 'Rata Kanan' },
                    { val: 'justify', icon: AlignJustify, title: 'Rata Kanan-Kiri' },
                  ] as const
                ).map(({ val, icon: Icon, title }) => (
                  <button
                    key={val}
                    type="button"
                    title={title}
                    onClick={() =>
                      updateBlock(activeBlockTab, { align: val as ParagraphAlign })
                    }
                    className={`flex-1 rounded py-1 flex items-center justify-center ${
                      activeBlock.align === val
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Spasi Antar Baris (Line Height)
              </label>
              <select
                value={activeBlock.lineHeight}
                onChange={(e) =>
                  updateBlock(activeBlockTab, {
                    lineHeight: Number(e.target.value) || 1.35,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value={1.1}>1.10 (Rapat)</option>
                <option value={1.25}>1.25</option>
                <option value={1.35}>1.35 (Standar)</option>
                <option value={1.5}>1.50 (1.5 Spasi)</option>
                <option value={1.75}>1.75</option>
                <option value={2.0}>2.00 (2 Spasi)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                <span>Posisi Horizontal (X)</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {Number(activeBlock.xPct.toFixed(1))}%
                </span>
              </label>
              <input
                type="range"
                min={-50}
                max={120}
                step={0.1}
                value={activeBlock.xPct}
                onChange={(e) =>
                  updateBlock(activeBlockTab, { xPct: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <label className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                <span>Posisi Vertikal (Y)</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {Number(activeBlock.yPct.toFixed(1))}%
                </span>
              </label>
              <input
                type="range"
                min={-50}
                max={120}
                step={0.1}
                value={activeBlock.yPct}
                onChange={(e) =>
                  updateBlock(activeBlockTab, { yPct: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <label className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                <span>Lebar Blok</span>
                <span className="font-mono text-slate-500 tabular-nums">
                  {Math.round(activeBlock.widthPct)}%
                </span>
              </label>
              <input
                type="range"
                min={15}
                max={85}
                step={1}
                value={activeBlock.widthPct}
                onChange={(e) =>
                  updateBlock(activeBlockTab, { widthPct: Number(e.target.value) })
                }
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          {/* Quick Apply Font to All Lines */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
            <span className="text-[11px] font-medium text-slate-600">
              Terapkan font seragam untuk blok ini:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={firstLineFont}
                onChange={(e) =>
                  applyFontToAllLines(activeBlockTab, e.target.value, firstLineSize)
                }
                className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {SIGNATURE_FONT_FAMILIES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  applyFontToAllLines(activeBlockTab, firstLineFont, firstLineSize)
                }
                className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
              >
                Samakan Semua Baris
              </button>
            </div>
          </div>

          {/* Dynamic Lines List */}
          <div className="mt-3 space-y-2">
            {activeBlock.lines.map((line, idx) => (
              <div
                key={line.id}
                className="grid items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 lg:grid-cols-12"
              >
                <span className="font-mono text-[11px] font-semibold text-slate-400 lg:col-span-1">
                  #{idx + 1}
                </span>

                <input
                  type="text"
                  value={line.text}
                  onChange={(e) =>
                    updateBlockLine(activeBlockTab, idx, { text: e.target.value })
                  }
                  placeholder={`Teks baris #${idx + 1}`}
                  className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs lg:col-span-4"
                />

                <select
                  value={line.fontFamily}
                  onChange={(e) =>
                    updateBlockLine(activeBlockTab, idx, {
                      fontFamily: e.target.value,
                    })
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs lg:col-span-2"
                >
                  {SIGNATURE_FONT_FAMILIES.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min={8}
                  max={24}
                  value={line.fontSize}
                  onChange={(e) =>
                    updateBlockLine(activeBlockTab, idx, {
                      fontSize: Number(e.target.value) || 12,
                    })
                  }
                  title="Ukuran font (px)"
                  className="rounded-md border border-slate-300 px-2 py-1.5 font-mono text-xs lg:col-span-1"
                />

                <div className="flex items-center gap-2 lg:col-span-2">
                  <label className="inline-flex cursor-pointer items-center gap-0.5 text-xs font-bold text-slate-700">
                    <input
                      type="checkbox"
                      checked={line.bold}
                      onChange={(e) =>
                        updateBlockLine(activeBlockTab, idx, {
                          bold: e.target.checked,
                        })
                      }
                      className="accent-blue-600"
                    />
                    B
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-0.5 text-xs italic text-slate-700">
                    <input
                      type="checkbox"
                      checked={line.italic}
                      onChange={(e) =>
                        updateBlockLine(activeBlockTab, idx, {
                          italic: e.target.checked,
                        })
                      }
                      className="accent-blue-600"
                    />
                    I
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-0.5 text-xs underline text-slate-700">
                    <input
                      type="checkbox"
                      checked={line.underline}
                      onChange={(e) =>
                        updateBlockLine(activeBlockTab, idx, {
                          underline: e.target.checked,
                        })
                      }
                      className="accent-blue-600"
                    />
                    U
                  </label>
                </div>

                <div className="flex items-center justify-between gap-1 lg:col-span-2">
                  <input
                    type="number"
                    min={0}
                    max={140}
                    value={line.spaceAfterPx ?? 0}
                    onChange={(e) =>
                      updateBlockLine(activeBlockTab, idx, {
                        spaceAfterPx: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    title="Spasi bawah / ruang tanda tangan (px)"
                    className="w-16 rounded-md border border-slate-300 px-1.5 py-1 font-mono text-[11px]"
                  />
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveBlockLine(activeBlockTab, idx, -1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      title="Naik"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeBlock.lines.length - 1}
                      onClick={() => moveBlockLine(activeBlockTab, idx, 1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      title="Turun"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBlockLine(activeBlockTab, idx)}
                      className="rounded p-1 text-rose-500 hover:bg-rose-50"
                      title="Hapus baris"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Tips: Isi kolom angka paling kanan (Spasi Bawah) dengan <strong>56</strong> pada baris jabatan terakhir untuk memberi ruang tanda tangan basah atau gambar TTD.
          </p>
        </div>

        {/* Section B: Insert Stempel & Tanda Tangan Digital + Zoom & Gerak Bebas */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <Stamp className="h-4 w-4 text-blue-600" />
              <span className="text-xs font-bold text-slate-900">
                Sisipkan Stempel & Gambar Tanda Tangan (Zoom & Gerak Bebas)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
              {(
                [
                  { key: 'stamp', label: 'Stempel Resmi' },
                  { key: 'leftSignImg', label: 'Gambar TTD Kiri' },
                  { key: 'rightSignImg', label: 'Gambar TTD Kanan' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setActiveOverlayTab(tab.key);
                    setSelectedCanvasItem(tab.key);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeOverlayTab === tab.key
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  {sigLayout[tab.key].imageUrl ? ' ✓' : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-12">
            {/* Upload & URL */}
            <div className="space-y-3 lg:col-span-6">
              <label className="block text-xs font-semibold text-slate-700">
                File Gambar (PNG transparan disarankan / JPG / SVG) atau Link URL
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={activeOverlay.imageUrl}
                  onChange={(e) =>
                    updateOverlay(activeOverlayTab, { imageUrl: e.target.value })
                  }
                  placeholder="Tempel URL gambar atau klik Unggah File..."
                  className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                  <Upload className="h-3.5 w-3.5" />
                  Unggah Gambar
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleOverlayUpload(activeOverlayTab, e)}
                    className="hidden"
                  />
                </label>
                {activeOverlay.imageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      updateOverlay(activeOverlayTab, { imageUrl: '' })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </button>
                )}
              </div>

              {activeOverlay.imageUrl && (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2.5">
                  <ResilientImage
                    src={activeOverlay.imageUrl}
                    alt="Pratinjau overlay"
                    fallbackName={activeOverlayTab}
                    className="h-14 w-14 rounded border border-slate-100 object-contain p-1"
                  />
                  <div className="text-[11px] text-slate-600">
                    Gambar aktif di kanvas (mendukung URL, unggahan file, maupun link berbagi Google Drive). Seret langsung di area kanvas di atas untuk memindahkan posisi secara bebas.
                  </div>
                </div>
              )}
            </div>

            {/* Zoom, Opacity, Rotation, X/Y Sliders */}
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-700">
                  <span>Zoom Ukuran</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateOverlay(activeOverlayTab, {
                          scale: Number(
                            Math.max(0.3, activeOverlay.scale - 0.1).toFixed(2)
                          ),
                        })
                      }
                      className="rounded border border-slate-300 bg-white p-0.5 hover:bg-slate-100"
                    >
                      <ZoomOut className="h-3 w-3" />
                    </button>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {Math.round(activeOverlay.scale * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateOverlay(activeOverlayTab, {
                          scale: Number(
                            Math.min(2.5, activeOverlay.scale + 0.1).toFixed(2)
                          ),
                        })
                      }
                      className="rounded border border-slate-300 bg-white p-0.5 hover:bg-slate-100"
                    >
                      <ZoomIn className="h-3 w-3" />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  value={activeOverlay.scale}
                  onChange={(e) =>
                    updateOverlay(activeOverlayTab, {
                      scale: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                  <span>Transparansi (Opacity)</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {Math.round(activeOverlay.opacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={activeOverlay.opacity}
                  onChange={(e) =>
                    updateOverlay(activeOverlayTab, {
                      opacity: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-700">
                  <span>Rotasi Kemiringan</span>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {activeOverlay.rotation}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-30}
                  max={30}
                  step={1}
                  value={activeOverlay.rotation}
                  onChange={(e) =>
                    updateOverlay(activeOverlayTab, {
                      rotation: Number(e.target.value),
                    })
                  }
                  className="w-full accent-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Posisi X (%)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={activeOverlay.xPct}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      updateOverlay(activeOverlayTab, {
                        xPct: Number.isFinite(val) ? val : 0,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                    Posisi Y (%)
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={activeOverlay.yPct}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      updateOverlay(activeOverlayTab, {
                        yPct: Number.isFinite(val) ? val : 0,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Pengaturan Daftar Kelas Sekolah */}
      <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900">
              <Layers className="h-4 w-4 text-teal-700" />
              4. Pengaturan Kelas Sekolah ({draftClasses.length} Kelas Aktif)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tambah, ubah nama, atur urutan, atau hapus rombongan belajar. Daftar kelas ini otomatis digunakan di seluruh menu Siswa, Absensi, Jurnal BK, Pembagian Kelas Guru BK, dan Laporan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => updateDraft((p) => ({ ...p, classes: [...ALL_CLASSES] }))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset 10 Kelas Default
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newClassName}
            onChange={(e) => setNewClassName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddClass();
              }
            }}
            placeholder="Tambah nama kelas baru (contoh: X-5, XI IPA 1, XII-4)..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:min-w-[240px] sm:flex-1"
          />
          <button
            type="button"
            onClick={handleAddClass}
            disabled={!newClassName.trim() || draftClasses.includes(newClassName.trim())}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Kelas
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {draftClasses.map((kelasName, idx) => (
            <div
              key={`${idx}-${kelasName}`}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2"
            >
              <span className="w-6 text-center font-mono text-[11px] font-semibold text-slate-400">
                {idx + 1}.
              </span>
              <input
                type="text"
                value={kelasName}
                onChange={(e) => handleRenameClass(idx, e.target.value)}
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
              />
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => handleMoveClass(idx, -1)}
                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                title="Geser naik"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={idx === draftClasses.length - 1}
                onClick={() => handleMoveClass(idx, 1)}
                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30"
                title="Geser turun"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={draftClasses.length <= 1}
                onClick={() => handleRemoveClass(idx)}
                className="rounded p-1 text-rose-500 hover:bg-rose-50 disabled:opacity-30"
                title="Hapus kelas"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-4 w-4" />
            Simpan Semua Pengaturan
          </button>
        </div>
      </div>

      <MapLocationPickerModal
        open={showSchoolMapPicker}
        initialLat={draft.schoolLat}
        initialLng={draft.schoolLng}
        initialAddressHint={buildSchoolAddressText(draft)}
        autoSearchCenterQuery={buildSchoolSearchQueries(draft)[0]}
        autoSelectSearchOnEmpty={true}
        title={`Pilih Titik Lokasi Sekolah (${buildSchoolDisplayName(draft)})`}
        subtitle="Tandai lokasi sekolah pada peta sebagai titik tujuan perhitungan jarak & waktu tempuh siswa."
        markerTitle={`${buildSchoolDisplayName(draft)} (seret untuk menyesuaikan)`}
        onClose={() => setShowSchoolMapPicker(false)}
        onConfirm={(loc) => {
          updateDraft((p) => ({
            ...p,
            schoolLat: loc.lat,
            schoolLng: loc.lng,
          }));
          setSchoolGpsMsg(
            `Titik lokasi sekolah dipilih (${loc.lat}, ${loc.lng}). Jangan lupa klik Simpan Pengaturan.`
          );
        }}
      />

      {mapsApiKey && placesLookupQueries && (
        <APIProvider
          apiKey={mapsApiKey}
          libraries={['places']}
          language="id"
          region="ID"
        >
          <GooglePlacesSchoolLookupRunner
            queries={placesLookupQueries}
            onResolved={(loc) => {
              setPlacesLookupQueries(null);
              setIsResolvingSchool(false);
              updateDraft((p) => ({
                ...p,
                schoolLat: loc.lat,
                schoolLng: loc.lng,
              }));
              setSchoolGpsMsg(
                `Koordinat sekolah ditemukan (${loc.lat}, ${loc.lng}) — ${loc.label}. Jangan lupa klik Simpan Pengaturan.`
              );
            }}
            onFallbackNeeded={async () => {
              const queries = placesLookupQueries;
              setPlacesLookupQueries(null);
              try {
                const res = await resolveSchoolLocationApi({
                  queries: queries || undefined,
                  ignoreSaved: true,
                });
                const lat = res.lat.toFixed(6);
                const lng = res.lng.toFixed(6);
                updateDraft((p) => ({ ...p, schoolLat: lat, schoolLng: lng }));
                setSchoolGpsMsg(
                  `Koordinat sekolah ditemukan (${lat}, ${lng}) — ${res.label}. Jangan lupa klik Simpan Pengaturan.`
                );
              } catch (err) {
                setSchoolGpsMsg(
                  err instanceof Error
                    ? err.message
                    : 'Lokasi sekolah belum ditemukan otomatis. Silakan pilih langsung di peta.'
                );
              } finally {
                setIsResolvingSchool(false);
              }
            }}
          />
        </APIProvider>
      )}
    </form>
  );
};
