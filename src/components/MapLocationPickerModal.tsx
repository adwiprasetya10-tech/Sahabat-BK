import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Crosshair,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { resolveSchoolLocationApi } from '../services/apiClient';
import { extractCoordsFromMapsUrl, parseLatLngPair } from '../utils/commuteCalculator';

export interface SelectedMapLocation {
  lat: string;
  lng: string;
  googleMapsUrl: string;
  label?: string;
}

interface MapLocationPickerModalProps {
  open: boolean;
  initialLat?: string;
  initialLng?: string;
  initialAddressHint?: string;
  fallbackCenter?: { lat: number; lng: number } | null;
  autoSearchCenterQuery?: string;
  autoSelectSearchOnEmpty?: boolean;
  referenceMarker?: { lat: number; lng: number; title?: string } | null;
  title?: string;
  subtitle?: string;
  markerTitle?: string;
  onClose: () => void;
  onConfirm: (loc: SelectedMapLocation) => void;
}

const DEFAULT_FALLBACK_CENTER = { lat: -7.150975, lng: 110.140259 };

function parseValidCoords(
  latStr?: string,
  lngStr?: string
): { lat: number; lng: number } | null {
  return parseLatLngPair(latStr, lngStr);
}

function useAutocompleteSuggestions(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef =
    useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const trimmed = inputString.trim();
    if (!placesLib || trimmed.length < 2) {
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }
      setIsLoading(true);
      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['id'],
      })
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions || []);
          }
        })
        .catch((err: unknown) => {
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
            setSuggestions([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setIsLoading(false);
          }
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, inputString]);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    setSuggestions([]);
  }, []);

  return { suggestions, isLoading, resetSession };
}

interface InnerMapContentProps {
  selectedPos: { lat: number; lng: number } | null;
  onSelectPos: (pos: { lat: number; lng: number }, label?: string) => void;
  mapTypeId: 'roadmap' | 'hybrid';
  initialAddressHint?: string;
  fallbackCenter?: { lat: number; lng: number } | null;
  autoSearchCenterQuery?: string;
  autoSelectSearchOnEmpty?: boolean;
  referenceMarker?: { lat: number; lng: number; title?: string } | null;
  markerTitle?: string;
}

const InnerMapContent: React.FC<InnerMapContentProps> = ({
  selectedPos,
  onSelectPos,
  mapTypeId,
  initialAddressHint,
  fallbackCenter,
  autoSearchCenterQuery,
  autoSelectSearchOnEmpty = false,
  referenceMarker,
  markerTitle = 'Lokasi Rumah Siswa (seret untuk menyesuaikan)',
}) => {
  const map = useMap();
  const isLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const [searchQuery, setSearchQuery] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    'Klik di mana saja pada peta untuk menandai lokasi, atau seret pin.'
  );
  const autoCenteredRef = useRef(false);

  const { suggestions, isLoading, resetSession } =
    useAutocompleteSuggestions(searchQuery);

  // When opening with empty selectedPos and no fallbackCenter, center automatically on autoSearchCenterQuery (e.g. SMA Negeri 1 Kudus)
  useEffect(() => {
    if (autoCenteredRef.current) return;
    if (selectedPos) {
      autoCenteredRef.current = true;
      return;
    }
    if (fallbackCenter) {
      if (map) {
        map.panTo(fallbackCenter);
        map.setZoom(15);
        autoCenteredRef.current = true;
      }
      return;
    }
    if (!autoSearchCenterQuery) return;

    let cancelled = false;
    const centerViaPlacesOrServer = async () => {
      if (placesLib?.Place?.searchByText) {
        try {
          const { places } = await placesLib.Place.searchByText({
            textQuery: autoSearchCenterQuery,
            fields: ['location', 'displayName', 'formattedAddress'],
            region: 'id',
            maxResultCount: 1,
            internalUsageAttributionIds: ['gmp_mcp_codeassist_v1_aistudio'],
          });
          if (cancelled) return;
          const topPlace = places?.[0];
          if (topPlace?.location) {
            const loc = {
              lat: topPlace.location.lat(),
              lng: topPlace.location.lng(),
            };
            autoCenteredRef.current = true;
            if (map) {
              map.panTo(loc);
              map.setZoom(16);
            }
            const label =
              topPlace.formattedAddress ||
              topPlace.displayName ||
              autoSearchCenterQuery;
            if (autoSelectSearchOnEmpty) {
              onSelectPos(loc, label);
              setStatusMessage(
                `Peta dipusatkan ke ${label}. Seret pin atau klik peta jika perlu penyesuaian.`
              );
            } else {
              setStatusMessage(
                `Peta dipusatkan di sekitar ${label}. Klik lokasi rumah pada peta.`
              );
            }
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

      try {
        const res = await resolveSchoolLocationApi({
          queries: [autoSearchCenterQuery],
        });
        if (cancelled) return;
        const loc = { lat: res.lat, lng: res.lng };
        autoCenteredRef.current = true;
        if (map) {
          map.panTo(loc);
          map.setZoom(15);
        }
        if (autoSelectSearchOnEmpty) {
          onSelectPos(loc, res.label);
        }
      } catch {
        // Ignore if unavailable
      }
    };

    void centerViaPlacesOrServer();

    return () => {
      cancelled = true;
    };
  }, [
    selectedPos,
    fallbackCenter,
    autoSearchCenterQuery,
    autoSelectSearchOnEmpty,
    placesLib,
    map,
    onSelectPos,
  ]);

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      const latLng = ev.detail.latLng;
      if (!latLng) return;
      onSelectPos({ lat: latLng.lat, lng: latLng.lng });
      setStatusMessage(
        `Titik lokasi dipilih (${latLng.lat.toFixed(6)}, ${latLng.lng.toFixed(6)}).`
      );
    },
    [onSelectPos]
  );

  const handleMarkerDragEnd = useCallback(
    (ev: google.maps.MapMouseEvent) => {
      if (!ev.latLng) return;
      const lat = ev.latLng.lat();
      const lng = ev.latLng.lng();
      onSelectPos({ lat, lng });
      setStatusMessage(
        `Pin digeser ke (${lat.toFixed(6)}, ${lng.toFixed(6)}).`
      );
    },
    [onSelectPos]
  );

  const handleSuggestionSelect = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        resetSession();
        setShowDropdown(false);

        const label =
          place.formattedAddress ||
          place.displayName ||
          suggestion.placePrediction.text.text;
        setSearchQuery(label || '');

        if (place.location) {
          const lat = place.location.lat();
          const lng = place.location.lng();
          onSelectPos({ lat, lng }, label);
          setStatusMessage(
            `Lokasi ditemukan: ${label}. Klik peta atau geser pin jika perlu penyesuaian.`
          );
          if (map) {
            if (place.viewport) {
              map.fitBounds(place.viewport);
            }
            map.setCenter({ lat, lng });
            map.setZoom(17);
          }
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
        setStatusMessage(
          'Gagal memuat detail lokasi yang dipilih. Silakan klik langsung pada peta.'
        );
      }
    },
    [placesLib, map, onSelectPos, resetSession]
  );

  const handleUseMyGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatusMessage('Browser/perangkat tidak mendukung layanan GPS.');
      return;
    }
    setGpsLoading(true);
    setStatusMessage('Mengambil posisi GPS perangkat saat ini...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        onSelectPos({ lat, lng }, 'Lokasi GPS Perangkat');
        if (map) {
          map.panTo({ lat, lng });
          map.setZoom(17);
        }
        setStatusMessage(
          `Berhasil memusatkan ke lokasi GPS (${lat.toFixed(6)}, ${lng.toFixed(6)}).`
        );
        setGpsLoading(false);
      },
      () => {
        setStatusMessage(
          'Izin GPS ditolak atau tidak tersedia. Silakan klik lokasi langsung pada peta.'
        );
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, [map, onSelectPos]);

  if (
    loadingStatus === APILoadingStatus.FAILED ||
    loadingStatus === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <div className="flex h-[380px] flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center">
        <MapPin className="mb-2 h-8 w-8 text-amber-700" />
        <p className="text-sm font-bold text-slate-900">
          Peta Google Maps tidak dapat dimuat
        </p>
        <p className="mt-1 max-w-md text-xs text-slate-600">
          Periksa koneksi internet atau pastikan konfigurasi Google Maps API key
          pada proyek sudah aktif. Anda tetap dapat mengambil koordinat melalui
          GPS perangkat.
        </p>
        <button
          type="button"
          onClick={handleUseMyGps}
          disabled={gpsLoading}
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          <Crosshair className="h-3.5 w-3.5" />
          Ambil Koordinat GPS Saat Ini
        </button>
      </div>
    );
  }

  const initialMapCenter =
    selectedPos || fallbackCenter || DEFAULT_FALLBACK_CENTER;
  const initialMapZoom = selectedPos ? 16 : fallbackCenter ? 14 : 9;

  return (
    <div className="space-y-3">
      {/* Search & Controls */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onFocus={() => setShowDropdown(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowDropdown(true);
            }}
            placeholder="Cari jalan, desa/kelurahan, sekolah, atau patokan terdekat..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-8 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                resetSession();
              }}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {showDropdown && (suggestions.length > 0 || isLoading) && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
              {isLoading && suggestions.length === 0 ? (
                <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Mencari lokasi...
                </div>
              ) : (
                suggestions.map((suggestion, idx) => {
                  const text = suggestion.placePrediction?.text.text;
                  if (!text) return null;
                  return (
                    <button
                      key={`${text}-${idx}`}
                      type="button"
                      onClick={() => handleSuggestionSelect(suggestion)}
                      className="flex w-full items-start gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs text-slate-700 last:border-b-0 hover:bg-teal-50"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" />
                      <span>{text}</span>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {initialAddressHint && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery(initialAddressHint);
                setShowDropdown(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
              title={`Cari: ${initialAddressHint}`}
            >
              <Search className="h-3 w-3 text-teal-700" />
              Cari Alamat
            </button>
          )}
          <button
            type="button"
            onClick={handleUseMyGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-2.5 py-2 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            {gpsLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" />
            )}
            GPS Saya
          </button>
        </div>
      </div>

      {/* Interactive Map Area */}
      <div className="relative h-[360px] w-full overflow-hidden rounded-xl border border-slate-300 bg-slate-100 sm:h-[420px]">
        {!isLoaded && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-slate-100/90 text-xs font-medium text-slate-600">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-teal-700" />
            Memuat peta interaktif Google Maps...
          </div>
        )}
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={initialMapCenter}
          defaultZoom={initialMapZoom}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          streetViewControl={false}
          fullscreenControl={false}
          mapTypeControl={false}
          clickableIcons={false}
          onClick={handleMapClick}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          {referenceMarker && (
            <AdvancedMarker
              position={{ lat: referenceMarker.lat, lng: referenceMarker.lng }}
              title={referenceMarker.title || 'Lokasi Sekolah'}
            >
              <Pin
                background="#1d4ed8"
                borderColor="#1e3a8a"
                glyphColor="#ffffff"
                glyphText="S"
              />
            </AdvancedMarker>
          )}
          {selectedPos && (
            <AdvancedMarker
              position={selectedPos}
              draggable={true}
              onDragEnd={handleMarkerDragEnd}
              title={markerTitle}
            >
              <Pin
                background="#0f766e"
                borderColor="#134e4a"
                glyphColor="#ffffff"
              />
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
        {statusMessage && <span>{statusMessage}</span>}
        {referenceMarker && (
          <span className="inline-flex items-center gap-1.5 text-blue-700">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-blue-700" />
            Pin biru (S): {referenceMarker.title || 'Titik Sekolah'}
          </span>
        )}
      </div>
    </div>
  );
};

export const MapLocationPickerModal: React.FC<MapLocationPickerModalProps> = ({
  open,
  initialLat,
  initialLng,
  initialAddressHint,
  fallbackCenter,
  autoSearchCenterQuery,
  autoSelectSearchOnEmpty = false,
  referenceMarker,
  title = 'Pilih Lokasi Rumah Siswa di Peta',
  subtitle = 'Klik langsung titik rumah pada peta untuk mengisi koordinat & tautan Google Maps otomatis.',
  markerTitle = 'Lokasi Rumah Siswa (seret untuk menyesuaikan)',
  onClose,
  onConfirm,
}) => {
  const apiKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ||
    '';

  const [selectedPos, setSelectedPos] = useState<{
    lat: number;
    lng: number;
  } | null>(() => parseValidCoords(initialLat, initialLng));
  const [selectedLabel, setSelectedLabel] = useState<string>('');
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap');
  const [fallbackGpsMsg, setFallbackGpsMsg] = useState<string | null>(null);
  const [pastedMapsLink, setPastedMapsLink] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedPos(parseValidCoords(initialLat, initialLng));
    setSelectedLabel('');
    setFallbackGpsMsg(null);
    setPastedMapsLink('');
  }, [open, initialLat, initialLng]);

  const handleSelectPos = useCallback(
    (pos: { lat: number; lng: number }, label?: string) => {
      setSelectedPos(pos);
      if (label !== undefined) {
        setSelectedLabel(label);
      }
    },
    []
  );

  const handleFallbackGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setFallbackGpsMsg('Perangkat/browser tidak mendukung GPS.');
      return;
    }
    setFallbackGpsMsg('Mengambil koordinat GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSelectedPos({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setFallbackGpsMsg(
          `Koordinat GPS diambil (${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}).`
        );
      },
      () => {
        setFallbackGpsMsg('Izin GPS ditolak atau perangkat tidak menemukan lokasi.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  if (!open) return null;

  const formattedLat = selectedPos ? selectedPos.lat.toFixed(6) : '';
  const formattedLng = selectedPos ? selectedPos.lng.toFixed(6) : '';
  const previewMapsUrl =
    formattedLat && formattedLng
      ? `https://www.google.com/maps?q=${formattedLat},${formattedLng}`
      : '';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
              <MapPin className="h-4 w-4" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {title}
              </h3>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {apiKey && (
              <div className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setMapTypeId('roadmap')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 transition-colors ${
                    mapTypeId === 'roadmap'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                  Peta
                </button>
                <button
                  type="button"
                  onClick={() => setMapTypeId('hybrid')}
                  className={`px-2.5 py-1.5 transition-colors ${
                    mapTypeId === 'hybrid'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Satelit
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup peta"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {apiKey ? (
            <APIProvider
              apiKey={apiKey}
              libraries={['marker', 'places', 'routes']}
              language="id"
              region="ID"
            >
              <InnerMapContent
                selectedPos={selectedPos}
                onSelectPos={handleSelectPos}
                mapTypeId={mapTypeId}
                initialAddressHint={initialAddressHint}
                fallbackCenter={fallbackCenter}
                autoSearchCenterQuery={autoSearchCenterQuery}
                autoSelectSearchOnEmpty={autoSelectSearchOnEmpty}
                referenceMarker={referenceMarker}
                markerTitle={markerTitle}
              />
            </APIProvider>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 p-6 text-center">
              <MapPin className="mb-2 h-8 w-8 text-amber-700" />
              <p className="text-sm font-bold text-slate-900">
                Peta Interaktif Memerlukan Kunci Google Maps API
              </p>
              <p className="mt-1 max-w-lg text-xs text-slate-600">
                Anda tetap dapat mengambil koordinat GPS, membuka Google Maps
                lalu menempelkan tautan/koordinatnya di bawah ini.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleFallbackGps}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  Ambil Koordinat GPS Saat Ini
                </button>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    initialAddressHint || autoSearchCenterQuery || 'Indonesia'
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Buka Google Maps
                </a>
              </div>
              <div className="mt-4 w-full max-w-md text-left">
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Tempel Tautan Google Maps atau Koordinat (lat, lng)
                </label>
                <input
                  type="text"
                  value={pastedMapsLink}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPastedMapsLink(val);
                    const extracted = extractCoordsFromMapsUrl(val);
                    if (extracted) {
                      setSelectedPos(extracted);
                      setSelectedLabel('Diambil dari tautan Google Maps');
                      setFallbackGpsMsg(
                        `Koordinat terbaca (${extracted.lat.toFixed(6)}, ${extracted.lng.toFixed(6)}).`
                      );
                    }
                  }}
                  placeholder="Contoh: https://maps.google.com/?q=-6.8112,110.8515 atau -6.8112, 110.8515"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
              </div>
              {fallbackGpsMsg && (
                <p className="mt-2.5 text-xs font-medium text-slate-700">
                  {fallbackGpsMsg}
                </p>
              )}
            </div>
          )}

          {/* Selected Coordinate Preview */}
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Titik Terpilih
                </span>
                {selectedPos ? (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-800">
                    <span className="font-mono font-semibold text-teal-800">
                      Lat: {formattedLat}
                    </span>
                    <span className="font-mono font-semibold text-teal-800">
                      Lng: {formattedLng}
                    </span>
                    {selectedLabel && (
                      <span className="text-slate-600">— {selectedLabel}</span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Belum ada titik yang dipilih. Klik lokasi di peta di atas.
                  </p>
                )}
              </div>

              {previewMapsUrl && (
                <a
                  href={previewMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                >
                  <ExternalLink className="h-3 w-3" />
                  Pratinjau Tautan
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!selectedPos}
            onClick={() => {
              if (!selectedPos) return;
              onConfirm({
                lat: formattedLat,
                lng: formattedLng,
                googleMapsUrl: previewMapsUrl,
                label: selectedLabel || undefined,
              });
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            Gunakan Lokasi Ini
          </button>
        </div>
      </div>
    </div>
  );
};
