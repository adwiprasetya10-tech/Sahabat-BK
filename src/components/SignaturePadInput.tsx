import React, { useRef, useState } from 'react';
import {
  Check,
  Eraser,
  PenTool,
  Trash2,
  Upload,
} from 'lucide-react';
import { compressImageFileToDataUrl } from '../utils/imageUrlUtils';
import { ResilientImage } from './ResilientImage';

interface SignaturePadInputProps {
  value: string;
  onChange: (nextUrl: string) => void;
  signerName?: string;
  compact?: boolean;
}

export const SignaturePadInput: React.FC<SignaturePadInputProps> = ({
  value,
  onChange,
  signerName = 'Guru BK',
  compact = false,
}) => {
  const [showDrawPad, setShowDrawPad] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [penColor, setPenColor] = useState<'#0f172a' | '#1e3a8a'>('#0f172a');
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const trimmed = (value || '').trim();
  const isDataUri = trimmed.startsWith('data:image/');

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      const optimized = await compressImageFileToDataUrl(file, {
        maxSide: 480,
        maxChars: 175000,
        preferPng: true,
      });
      onChange(optimized);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal memproses berkas tanda tangan.'
      );
    } finally {
      setUploading(false);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.fillStyle = penColor;
      ctx.arc(pt.x, pt.y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawn(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !lastPointRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  };

  const handleApplyDrawnSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas || !hasDrawn) return;
    const dataUrl = canvas.toDataURL('image/png');
    onChange(dataUrl);
    setShowDrawPad(false);
    setHasDrawn(false);
    setErrorMsg(null);
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
      <div className="flex flex-wrap items-start gap-3">
        {/* Preview Box */}
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-white ${
            compact ? 'h-20 w-40' : 'h-24 w-52'
          }`}
        >
          {trimmed ? (
            <ResilientImage
              src={trimmed}
              alt={`Tanda tangan ${signerName}`}
              hideOnError
              className="max-h-full max-w-full object-contain p-1.5"
            />
          ) : (
            <span className="px-3 text-center text-[11px] font-medium text-slate-400">
              Belum ada gambar TTD
            </span>
          )}
        </div>

        {/* Actions + URL Input */}
        <div className="min-w-[200px] flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-teal-700 bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Memproses...' : 'Unggah Gambar TTD'}
              <input
                type="file"
                accept="image/*"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
                disabled={uploading}
              />
            </label>

            <button
              type="button"
              onClick={() => {
                setShowDrawPad((v) => !v);
                setHasDrawn(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                showDrawPad
                  ? 'border-blue-700 bg-blue-50 text-blue-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <PenTool className="h-3.5 w-3.5" />
              {showDrawPad ? 'Tutup Kanvas TTD' : 'Gambar TTD Langsung'}
            </button>

            {trimmed && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setErrorMsg(null);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus TTD
              </button>
            )}
          </div>

          <div>
            <input
              type="text"
              value={isDataUri ? '' : trimmed}
              onChange={(e) => {
                setErrorMsg(null);
                onChange(e.target.value);
              }}
              placeholder={
                isDataUri
                  ? 'File/gambar TTD tersimpan · atau tempel URL/Google Drive baru di sini'
                  : 'Atau tempel URL gambar TTD transparan / link Google Drive...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
            />
          </div>

          <p className="text-[11px] text-slate-500">
            Disarankan PNG transparan. Otomatis tampil pada laporan cetak, PDF, dan Word atas nama{' '}
            <span className="font-semibold text-slate-700">{signerName}</span>.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      )}

      {showDrawPad && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-white p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-700">
              Goreskan tanda tangan di kotak di bawah ini:
            </span>
            <div className="flex items-center gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setPenColor('#0f172a')}
                className={`rounded-md border px-2 py-0.5 font-semibold ${
                  penColor === '#0f172a'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                Tinta Hitam
              </button>
              <button
                type="button"
                onClick={() => setPenColor('#1e3a8a')}
                className={`rounded-md border px-2 py-0.5 font-semibold ${
                  penColor === '#1e3a8a'
                    ? 'border-blue-800 bg-blue-800 text-white'
                    : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                Tinta Biru
              </button>
            </div>
          </div>

          <canvas
            ref={canvasRef}
            width={440}
            height={150}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ touchAction: 'none' }}
            className="h-36 w-full cursor-crosshair rounded-lg border border-dashed border-slate-300 bg-slate-50/40"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClearCanvas}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Eraser className="h-3.5 w-3.5" />
              Bersihkan
            </button>
            <button
              type="button"
              disabled={!hasDrawn}
              onClick={handleApplyDrawnSignature}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" />
              Gunakan Tanda Tangan Ini
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
