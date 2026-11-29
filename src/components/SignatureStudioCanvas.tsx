import React, { useRef, useState } from 'react';
import { Move, ZoomIn, ZoomOut } from 'lucide-react';
import {
  AppSettings,
  PrintVisibilityOptions,
  SignatureBlockConfig,
  SignatureLayoutConfig,
  SignatureOverlayAsset,
} from '../types';
import {
  resolvePrintVisibility,
  resolveSignatureLayout,
  SIGNATURE_OVERLAY_BASE_WIDTH_PCT,
} from '../utils/signatureUtils';
import { ResilientImage } from './ResilientImage';

export type SelectedCanvasItem =
  | 'leftBlock'
  | 'rightBlock'
  | 'stamp'
  | 'leftSignImg'
  | 'rightSignImg'
  | null;

interface SignatureStudioCanvasProps {
  settings: AppSettings;
  editable?: boolean;
  visibility?: Partial<PrintVisibilityOptions>;
  selectedItem?: SelectedCanvasItem;
  onSelectItem?: (item: SelectedCanvasItem) => void;
  onChangeLayout?: (next: SignatureLayoutConfig) => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export const SignatureStudioCanvas: React.FC<SignatureStudioCanvasProps> = ({
  settings,
  editable = false,
  visibility,
  selectedItem = null,
  onSelectItem,
  onChangeLayout,
}) => {
  const layout = resolveSignatureLayout(settings);
  const vis = resolvePrintVisibility(settings, visibility);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingItem, setDraggingItem] = useState<SelectedCanvasItem>(null);
  const dragOriginRef = useRef<{
    item: Exclude<SelectedCanvasItem, null>;
    startClientX: number;
    startClientY: number;
    startXPct: number;
    startYPct: number;
  } | null>(null);

  const resizeOriginRef = useRef<{
    item: 'stamp' | 'leftSignImg' | 'rightSignImg';
    startClientX: number;
    startScale: number;
  } | null>(null);

  const startDrag = (
    e: React.PointerEvent,
    item: Exclude<SelectedCanvasItem, null>,
    startXPct: number,
    startYPct: number
  ) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectItem?.(item);
    setDraggingItem(item);
    dragOriginRef.current = {
      item,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXPct,
      startYPct,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!editable || !dragOriginRef.current || !containerRef.current || !onChangeLayout) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dxPct = ((e.clientX - dragOriginRef.current.startClientX) / rect.width) * 100;
    const dyPct = ((e.clientY - dragOriginRef.current.startClientY) / rect.height) * 100;

    const { item, startXPct, startYPct } = dragOriginRef.current;
    const nextXPct = Number(clamp(startXPct + dxPct, -40, 120).toFixed(1));
    const nextYPct = Number(clamp(startYPct + dyPct, -500, 150).toFixed(1));

    if (item === 'leftBlock' || item === 'rightBlock') {
      onChangeLayout({
        ...layout,
        [item]: {
          ...layout[item],
          xPct: nextXPct,
          yPct: nextYPct,
        },
      });
    } else {
      onChangeLayout({
        ...layout,
        [item]: {
          ...layout[item],
          xPct: nextXPct,
          yPct: nextYPct,
        },
      });
    }
  };

  const endDrag = () => {
    dragOriginRef.current = null;
    setDraggingItem(null);
  };

  const startResize = (
    e: React.PointerEvent,
    item: 'stamp' | 'leftSignImg' | 'rightSignImg',
    startScale: number
  ) => {
    if (!editable) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectItem?.(item);
    resizeOriginRef.current = {
      item,
      startClientX: e.clientX,
      startScale,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleResizeMove = (e: React.PointerEvent) => {
    if (!editable || !resizeOriginRef.current || !containerRef.current || !onChangeLayout) {
      return;
    }
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const { item, startScale } = resizeOriginRef.current;
    const dx = e.clientX - resizeOriginRef.current.startClientX;
    const deltaScale = (dx / (rect.width * (SIGNATURE_OVERLAY_BASE_WIDTH_PCT / 100))) * 0.85;
    const nextScale = Number(clamp(startScale + deltaScale, 0.3, 2.5).toFixed(2));
    onChangeLayout({
      ...layout,
      [item]: {
        ...layout[item],
        scale: nextScale,
      },
    });
  };

  const endResize = () => {
    resizeOriginRef.current = null;
  };

  const adjustScale = (
    item: 'stamp' | 'leftSignImg' | 'rightSignImg',
    delta: number
  ) => {
    if (!onChangeLayout) return;
    const current = layout[item];
    const nextScale = Number(clamp(current.scale + delta, 0.3, 2.5).toFixed(2));
    onChangeLayout({
      ...layout,
      [item]: { ...current, scale: nextScale },
    });
  };

  const renderBlock = (
    keyName: 'leftBlock' | 'rightBlock',
    label: string,
    block: SignatureBlockConfig
  ) => {
    const isSelected = editable && selectedItem === keyName;
    const isDragging = editable && draggingItem === keyName;

    return (
      <div
        key={keyName}
        onClick={(e) => {
          if (editable) e.stopPropagation();
        }}
        onPointerDown={(e) => startDrag(e, keyName, block.xPct, block.yPct)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        style={{
          left: `${block.xPct}%`,
          top: `${block.yPct}%`,
          width: `${block.widthPct}%`,
          textAlign: block.align,
          lineHeight: block.lineHeight,
          touchAction: editable ? 'none' : 'auto',
        }}
        className={`absolute select-none ${
          editable
            ? `cursor-grab active:cursor-grabbing rounded-sm transition-shadow print:outline-none print:bg-transparent ${
                isSelected || isDragging
                  ? 'z-10 outline-2 outline-dashed outline-blue-600 bg-blue-50/20'
                  : 'z-10 outline-1 outline-dashed outline-slate-300/90 hover:outline-blue-400 hover:bg-slate-50/30'
              }`
            : 'z-10'
        }`}
      >
        {editable && (
          <div className="pointer-events-none absolute -top-5 left-0 flex items-center gap-2 whitespace-nowrap rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-blue-600 shadow-2xs ring-1 ring-slate-200 print:hidden">
            <span className="inline-flex items-center gap-1">
              <Move className="h-2.5 w-2.5" /> {label}
            </span>
            <span className="font-mono text-[9px] text-slate-500 tabular-nums">
              {Number(block.xPct.toFixed(1))}%, {Number(block.yPct.toFixed(1))}%
            </span>
          </div>
        )}

        <div>
          {block.lines.map((line) => (
            <div
              key={line.id}
              style={{
                fontFamily: line.fontFamily,
                fontSize: `${line.fontSize}px`,
                fontWeight: line.bold ? 700 : 400,
                fontStyle: line.italic ? 'italic' : 'normal',
                textDecoration: line.underline ? 'underline' : 'none',
                marginBottom: `${line.spaceAfterPx ?? 0}px`,
              }}
              className="text-slate-900 break-words"
            >
              {line.text || '\u00A0'}
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderOverlay = (
    keyName: 'stamp' | 'leftSignImg' | 'rightSignImg',
    label: string,
    asset: SignatureOverlayAsset
  ) => {
    if (!asset.imageUrl) return null;
    const isSelected = editable && selectedItem === keyName;
    const isDragging = editable && draggingItem === keyName;
    const widthPct = Number(
      (SIGNATURE_OVERLAY_BASE_WIDTH_PCT * (asset.scale || 1)).toFixed(3)
    );

    return (
      <div
        key={keyName}
        onClick={(e) => {
          if (editable) e.stopPropagation();
        }}
        onPointerDown={(e) => startDrag(e, keyName, asset.xPct, asset.yPct)}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onWheel={(e) => {
          if (!editable || !isSelected) return;
          e.preventDefault();
          adjustScale(keyName, e.deltaY < 0 ? 0.08 : -0.08);
        }}
        style={{
          left: `${asset.xPct}%`,
          top: `${asset.yPct}%`,
          width: `${widthPct}%`,
          touchAction: editable ? 'none' : 'auto',
        }}
        className={`absolute select-none ${
          editable
            ? `cursor-grab active:cursor-grabbing rounded-sm print:outline-none print:bg-transparent ${
                isSelected || isDragging
                  ? 'z-30 outline-2 outline-blue-600 bg-blue-50/15'
                  : 'z-20 outline-1 outline-dashed outline-blue-300/80 hover:outline-blue-500'
              }`
            : 'z-20 pointer-events-none'
        }`}
      >
        {editable && isSelected && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute -top-7 left-0 z-40 flex items-center gap-1 rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-md whitespace-nowrap print:hidden"
          >
            <span>{label}</span>
            <button
              type="button"
              onClick={() => adjustScale(keyName, -0.1)}
              className="rounded p-0.5 hover:bg-slate-700"
              title="Perkecil"
            >
              <ZoomOut className="h-3 w-3" />
            </button>
            <span className="font-mono tabular-nums">
              {Math.round(asset.scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => adjustScale(keyName, 0.1)}
              className="rounded p-0.5 hover:bg-slate-700"
              title="Perbesar"
            >
              <ZoomIn className="h-3 w-3" />
            </button>
          </div>
        )}

        <ResilientImage
          src={asset.imageUrl}
          alt={label}
          fallbackName={label}
          draggable={false}
          style={{
            opacity: asset.opacity,
            transform: `rotate(${asset.rotation}deg)`,
          }}
          className="block h-auto w-full object-contain pointer-events-none"
        />

        {editable && isSelected && (
          <button
            type="button"
            aria-label={`Ubah ukuran ${label}`}
            title="Seret sudut kanan bawah untuk ubah ukuran"
            onPointerDown={(e) => startResize(e, keyName, asset.scale)}
            onPointerMove={handleResizeMove}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            style={{ touchAction: 'none' }}
            className="absolute -right-1.5 -bottom-1.5 z-40 h-3.5 w-3.5 cursor-nwse-resize rounded-full border-2 border-white bg-blue-600 shadow-sm print:hidden"
          />
        )}
      </div>
    );
  };

  const hasVisibleSignatureSection =
    vis.showLeftBlock || vis.showRightBlock || vis.showStamp;

  if (!editable && !hasVisibleSignatureSection) {
    return null;
  }

  return (
    <div
      ref={containerRef}
      onClick={() => editable && onSelectItem?.(null)}
      style={{ height: `${layout.areaHeightPx}px` }}
      className={`relative w-full overflow-visible ${
        editable
          ? 'rounded-lg border border-slate-300 bg-white/75 shadow-inner print:border-none print:bg-transparent print:shadow-none'
          : 'bg-transparent'
      }`}
    >
      {/* Subtle alignment grid in editable mode */}
      {editable && (
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg opacity-30 print:hidden"
          style={{
            backgroundImage:
              'linear-gradient(to right, #e2e8f0 1px, transparent 1px), linear-gradient(to bottom, #e2e8f0 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {vis.showLeftBlock && renderBlock('leftBlock', 'Blok Kiri', layout.leftBlock)}
      {vis.showRightBlock && renderBlock('rightBlock', 'Blok Kanan', layout.rightBlock)}

      {vis.showLeftBlock &&
        vis.showSignatureImages &&
        renderOverlay('leftSignImg', 'TTD Kiri', layout.leftSignImg)}
      {vis.showRightBlock &&
        vis.showSignatureImages &&
        renderOverlay('rightSignImg', 'TTD Kanan', layout.rightSignImg)}
      {vis.showStamp && renderOverlay('stamp', 'Stempel', layout.stamp)}
    </div>
  );
};
