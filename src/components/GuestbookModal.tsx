import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  Upload,
  X,
} from 'lucide-react';
import { Counselor, GuestCategory, GuestbookEntry } from '../types';

interface GuestbookModalProps {
  isOpen: boolean;
  onClose: () => void;
  counselors: Counselor[];
  studentNames: string[];
  onSubmitGuest: (
    entry: Omit<GuestbookEntry, 'id' | 'timestamp'>
  ) => Promise<void> | void;
}

const CATEGORIES: GuestCategory[] = [
  'Wali Murid',
  'Alumni',
  'Tamu Dinas/Instansi',
  'Umum',
];

export const GuestbookModal: React.FC<GuestbookModalProps> = ({
  isOpen,
  onClose,
  counselors,
  studentNames,
  onSubmitGuest,
}) => {
  const [namaPengunjung, setNamaPengunjung] = useState('');
  const [kategori, setKategori] = useState<GuestCategory>('Wali Murid');
  const [namaSiswaTerkait, setNamaSiswaTerkait] = useState('');
  const [noWhatsapp, setNoWhatsapp] = useState('');
  const [pihakDitemui, setPihakDitemui] = useState(
    counselors[0]?.nama || 'Guru BK'
  );
  const [uraianKepentingan, setUraianKepentingan] = useState('');
  const [metodeCheckIn, setMetodeCheckIn] = useState<'Formulir Web' | 'QR Check-In'>(
    'Formulir Web'
  );
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [qrStatus, setQrStatus] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [submitted, setSubmitted] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setShowQrScanner(false);
      setSubmitted(false);
      setErrorMsg('');
    }
    return () => stopCamera();
  }, [isOpen]);

  if (!isOpen) return null;

  const applyQrPayload = (rawText: string) => {
    stopCamera();
    setMetodeCheckIn('QR Check-In');
    try {
      const parsed = JSON.parse(rawText) as Partial<GuestbookEntry>;
      if (parsed.namaPengunjung) setNamaPengunjung(parsed.namaPengunjung);
      if (parsed.kategori && CATEGORIES.includes(parsed.kategori)) {
        setKategori(parsed.kategori);
      }
      if (parsed.namaSiswaTerkait) setNamaSiswaTerkait(parsed.namaSiswaTerkait);
      if (parsed.noWhatsapp) setNoWhatsapp(parsed.noWhatsapp);
      if (parsed.pihakDitemui) setPihakDitemui(parsed.pihakDitemui);
      if (parsed.uraianKepentingan) setUraianKepentingan(parsed.uraianKepentingan);
      setQrStatus('QR tervalidasi dan data tamu berhasil dimuat ke formulir.');
    } catch {
      const parts = rawText.split('|').map((s) => s.trim());
      if (parts.length >= 2) {
        setNamaPengunjung(parts[0]);
        setNoWhatsapp(parts[1] || '');
        if (parts[2]) setUraianKepentingan(parts[2]);
        setQrStatus(`QR terbaca: ${parts[0]}. Lengkapi detail bila perlu lalu klik Simpan & Masuk.`);
      } else {
        setUraianKepentingan((prev) =>
          prev ? `${prev} (Check-In QR: ${rawText})` : `Check-In QR: ${rawText}`
        );
        setQrStatus(`QR terdeteksi: "${rawText}".`);
      }
    }
    setShowQrScanner(false);
  };

  const startCameraScanner = async () => {
    setErrorMsg('');
    setQrStatus('Mengaktifkan kamera perangkat...');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setQrStatus('Kamera tidak tersedia di peramban ini. Gunakan unggah gambar QR.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setQrStatus('Arahkan kode QR ke kamera...');

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
          scanVideoFrame();
        }
      }, 100);
    } catch {
      setQrStatus(
        'Izin kamera ditolak atau tidak ditemukan. Silakan unggah file gambar QR sebagai alternatif.'
      );
      setCameraActive(false);
    }
  };

  const scanVideoFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          applyQrPayload(code.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(scanVideoFrame);
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrStatus('Membaca gambar QR...');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code?.data) {
          applyQrPayload(code.data);
        } else {
          setQrStatus('Kode QR tidak ditemukan pada gambar tersebut. Pastikan gambar jelas.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!namaPengunjung.trim()) {
      setErrorMsg('Nama Lengkap Pengunjung wajib diisi.');
      return;
    }
    if (kategori === 'Wali Murid' && !namaSiswaTerkait.trim()) {
      setErrorMsg('Untuk kategori Wali Murid, Nama Siswa Terkait wajib diisi.');
      return;
    }
    if (!noWhatsapp.trim()) {
      setErrorMsg('Nomor WhatsApp wajib diisi.');
      return;
    }
    if (!uraianKepentingan.trim()) {
      setErrorMsg('Uraian Kepentingan wajib diisi.');
      return;
    }

    await onSubmitGuest({
      namaPengunjung: namaPengunjung.trim(),
      kategori,
      namaSiswaTerkait: kategori === 'Wali Murid' ? namaSiswaTerkait.trim() : undefined,
      noWhatsapp: noWhatsapp.trim(),
      pihakDitemui,
      uraianKepentingan: uraianKepentingan.trim(),
      metodeCheckIn,
    });
    setSubmitted(true);
  };

  const resetAndClose = () => {
    setNamaPengunjung('');
    setKategori('Wali Murid');
    setNamaSiswaTerkait('');
    setNoWhatsapp('');
    setUraianKepentingan('');
    setMetodeCheckIn('Formulir Web');
    setQrStatus('');
    setSubmitted(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guestbook-modal-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="guestbook-modal-title" className="text-lg font-semibold text-slate-900">
                Buku Tamu Digital Sapa BK
              </h2>
              <p className="text-xs text-slate-500">
                Pencatatan kunjungan tamu tanpa perlu login akun.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Tutup buku tamu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6">
          {submitted ? (
            <div className="py-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="h-7 w-7" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900">
                Kunjungan Berhasil Dicatat
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
                Terima kasih, <span className="font-medium text-slate-900">{namaPengunjung}</span>. Data kunjungan Anda telah tersimpan dan diteruskan kepada <span className="font-medium text-slate-900">{pihakDitemui}</span>.
              </p>
              <button
                type="button"
                onClick={resetAndClose}
                className="mt-6 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
              >
                Selesai
              </button>
            </div>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Check-In Cepat via Kode QR
                  </p>
                  <p className="text-xs text-slate-500">
                    Gunakan kamera langsung atau unggah gambar QR tamu.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (showQrScanner) {
                      stopCamera();
                      setShowQrScanner(false);
                    } else {
                      setShowQrScanner(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50 whitespace-nowrap"
                >
                  <QrCode className="h-4 w-4" />
                  {showQrScanner ? 'Tutup Pemindai QR' : 'Scan QR Check-In'}
                </button>
              </div>

              {showQrScanner && (
                <div className="mb-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={cameraActive ? stopCamera : startCameraScanner}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-slate-800"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {cameraActive ? 'Hentikan Kamera' : 'Buka Kamera Langsung'}
                    </button>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100">
                      <Upload className="h-3.5 w-3.5" />
                      Unggah Gambar QR
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleQrImageUpload}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {cameraActive && (
                    <div className="mt-3 overflow-hidden rounded-lg border border-slate-300 bg-black">
                      <video ref={videoRef} className="max-h-52 w-full object-cover" muted playsInline />
                      <canvas ref={canvasRef} className="hidden" />
                    </div>
                  )}

                  {qrStatus && (
                    <p className="mt-2.5 text-xs font-medium text-teal-800">{qrStatus}</p>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap Pengunjung <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    value={namaPengunjung}
                    onChange={(e) => setNamaPengunjung(e.target.value)}
                    placeholder="Contoh: Bapak Budi Santoso"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Kategori Pengunjung <span className="text-rose-600">*</span>
                    </label>
                    <select
                      value={kategori}
                      onChange={(e) => setKategori(e.target.value as GuestCategory)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nomor WhatsApp <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="tel"
                      value={noWhatsapp}
                      onChange={(e) => setNoWhatsapp(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                {kategori === 'Wali Murid' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nama Siswa Terkait <span className="text-rose-600">* (Wajib untuk Wali Murid)</span>
                    </label>
                    <input
                      type="text"
                      list="guest-student-suggestions"
                      value={namaSiswaTerkait}
                      onChange={(e) => setNamaSiswaTerkait(e.target.value)}
                      placeholder="Ketik nama putra/putri Anda..."
                      className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                    />
                    <datalist id="guest-student-suggestions">
                      {studentNames.map((n) => (
                        <option key={n} value={n} />
                      ))}
                    </datalist>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Pihak / Guru BK yang Ditemui <span className="text-rose-600">*</span>
                  </label>
                  <select
                    value={pihakDitemui}
                    onChange={(e) => setPihakDitemui(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  >
                    {counselors.map((c) => (
                      <option key={c.id} value={c.nama}>
                        {c.nama} ({c.kelasAmpuan.length > 0 ? `Ampuan: ${c.kelasAmpuan.join(', ')}` : c.jabatan})
                      </option>
                    ))}
                    <option value="Kepala Sekolah / Tata Usaha">
                      Kepala Sekolah / Tata Usaha
                    </option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Uraian Kepentingan <span className="text-rose-600">*</span>
                  </label>
                  <textarea
                    rows={3}
                    value={uraianKepentingan}
                    onChange={(e) => setUraianKepentingan(e.target.value)}
                    placeholder="Jelaskan keperluan kunjungan Anda secara singkat..."
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
                  />
                </div>

                {errorMsg && (
                  <p className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
                    {errorMsg}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800"
                  >
                    Simpan & Masuk
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
