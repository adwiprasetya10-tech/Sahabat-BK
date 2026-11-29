import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  Document,
  HorizontalPositionRelativeFrom,
  ImageRun,
  OverlapType,
  Packer,
  PageOrientation,
  Paragraph,
  Table,
  TableAnchorType,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalAlign,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  AppSettings,
  ParagraphAlign,
  PrintOrientation,
  PrintPaperSize,
  PrintVisibilityOptions,
  SignatureBlockConfig,
  SignatureOverlayAsset,
} from '../types';
import { getImageCandidateUrls } from './imageUrlUtils';
import { PAPER_SIZE_META, resolvePaperSize } from './paperUtils';
import {
  resolvePrintVisibility,
  resolveSignatureLayout,
  SIGNATURE_OVERLAY_BASE_WIDTH_PCT,
} from './signatureUtils';

export interface ReportSection {
  title: string;
  headers: string[];
  rows: (string | number)[][];
}

function escapeCsvCell(val: string | number | boolean | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getPngDimensions(dataUrl: string): { width: number; height: number } | null {
  try {
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64.slice(0, 64));
    if (binary.length >= 24) {
      const bytes = new Uint8Array(24);
      for (let i = 0; i < 24; i++) bytes[i] = binary.charCodeAt(i);
      const view = new DataView(bytes.buffer);
      const w = view.getUint32(16, false);
      const h = view.getUint32(20, false);
      if (w > 0 && h > 0) return { width: w, height: h };
    }
  } catch {
    // fallback
  }
  return null;
}

function getPngAspectRatio(dataUrl: string): number {
  const dims = getPngDimensions(dataUrl);
  if (dims) return dims.height / dims.width;
  return 430 / 1200;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function fitContainedSize(
  aspectRatio: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  const safeRatio = aspectRatio > 0 && Number.isFinite(aspectRatio) ? aspectRatio : 1;
  let w = maxWidth;
  let h = w * safeRatio;
  if (h > maxHeight) {
    h = maxHeight;
    w = h / safeRatio;
  }
  return { width: w, height: h };
}

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  saveAs(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

export function exportSectionsToExcel(
  filename: string,
  sections: ReportSection[]
): void {
  const wb = XLSX.utils.book_new();
  sections.forEach((sec, idx) => {
    const aoa = [sec.headers, ...sec.rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const sheetName = (sec.title || `Laporan ${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, '')
      .slice(0, 30);
    XLSX.utils.book_append_sheet(wb, ws, sheetName || `Sheet${idx + 1}`);
  });
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  saveAs(blob, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  return await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function rasterizeDataUrlToPng(dataUrl: string): Promise<string | null> {
  if (dataUrl.startsWith('data:image/png')) return dataUrl;
  return await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = Math.max(16, img.naturalWidth || 240);
        const h = Math.max(16, img.naturalHeight || 240);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

async function loadImageViaElementToPng(src: string): Promise<string | null> {
  return await new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      try {
        const w = Math.max(16, img.naturalWidth || 240);
        const h = Math.max(16, img.naturalHeight || 240);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    return await rasterizeDataUrlToPng(url);
  }
  const candidates = getImageCandidateUrls(url);
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate);
      if (res.ok) {
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (
          !contentType ||
          contentType.startsWith('image/') ||
          contentType.includes('octet-stream')
        ) {
          const blob = await res.blob();
          if (blob && blob.size > 0) {
            const raw = await blobToDataUrl(blob);
            if (raw) {
              const normalizedRaw = raw.startsWith('data:image/')
                ? raw
                : `data:image/png;base64,${raw.split(',')[1] || ''}`;
              const png = await rasterizeDataUrlToPng(normalizedRaw);
              if (png && png.startsWith('data:image/png')) return png;
            }
          }
        }
      }
    } catch {
      // fallback to Image element below
    }
    const viaEl = await loadImageViaElementToPng(candidate);
    if (viaEl) return viaEl;
  }
  return null;
}

interface RenderedOverlayPng {
  dataUrl: string;
  bytes: Uint8Array;
  aspectRatio: number;
  unrotatedAspectRatio: number;
  scaleW: number;
  scaleH: number;
}

async function renderOverlayToPng(
  asset: SignatureOverlayAsset
): Promise<RenderedOverlayPng | null> {
  if (!asset.imageUrl) return null;
  const rawDataUrl = await loadImageAsDataUrl(asset.imageUrl);
  if (!rawDataUrl) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const natW = img.naturalWidth || 240;
        const natH = img.naturalHeight || 240;
        const rad = ((asset.rotation || 0) * Math.PI) / 180;
        const sin = Math.abs(Math.sin(rad));
        const cos = Math.abs(Math.cos(rad));
        const outW = Math.max(10, Math.round(natW * cos + natH * sin));
        const outH = Math.max(10, Math.round(natW * sin + natH * cos));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.clearRect(0, 0, outW, outH);
        ctx.globalAlpha = Math.max(0.1, Math.min(1, asset.opacity ?? 1));
        ctx.translate(outW / 2, outH / 2);
        ctx.rotate(rad);
        ctx.drawImage(img, -natW / 2, -natH / 2, natW, natH);

        const pngDataUrl = canvas.toDataURL('image/png');
        const base64 = pngDataUrl.split(',')[1] || '';
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        resolve({
          dataUrl: pngDataUrl,
          bytes,
          aspectRatio: outH / outW,
          unrotatedAspectRatio: natH / natW,
          scaleW: outW / natW,
          scaleH: outH / natH,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = rawDataUrl;
  });
}

function mapPdfFont(fontFamily: string): 'times' | 'courier' | 'helvetica' {
  const lowerFont = (fontFamily || '').toLowerCase();
  if (lowerFont.includes('courier')) return 'courier';
  if (
    lowerFont.includes('times') ||
    lowerFont.includes('georgia') ||
    lowerFont.includes('cambria') ||
    lowerFont.includes('garamond') ||
    lowerFont.includes('antiqua')
  ) {
    return 'times';
  }
  return 'helvetica';
}

function mapDocxAlign(
  align: ParagraphAlign
): (typeof AlignmentType)[keyof typeof AlignmentType] {
  if (align === 'center') return AlignmentType.CENTER;
  if (align === 'right') return AlignmentType.RIGHT;
  if (align === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

export async function exportSectionsToPdf(
  filename: string,
  reportTitle: string,
  subtitle: string,
  settings: AppSettings,
  sections: ReportSection[],
  orientation?: PrintOrientation,
  visibility?: Partial<PrintVisibilityOptions>,
  paperSize?: PrintPaperSize,
  narrativeText?: string,
  chartImageDataUrl?: string
): Promise<void> {
  const PX_TO_MM = 25.4 / 96;
  const PX_TO_PT = 0.75;

  const effectiveOrientation: PrintOrientation =
    orientation || settings.printOrientation || 'portrait';
  const effectivePaper = resolvePaperSize(settings, paperSize);
  const paperSpec = PAPER_SIZE_META[effectivePaper];
  const vis = resolvePrintVisibility(settings, visibility);
  const doc = new jsPDF({
    orientation: effectiveOrientation,
    unit: 'mm',
    format: [paperSpec.widthMm, paperSpec.heightMm],
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = pageWidth <= 165 ? 10 : 12;
  const marginY = 12;
  const sigLayout = resolveSignatureLayout(settings);

  const [leftImg, rightImg, stampPng, leftSignPng, rightSignPng] =
    await Promise.all([
      vis.showKopSurat ? loadImageAsDataUrl(settings.kopLogoLeft) : Promise.resolve(null),
      vis.showKopSurat ? loadImageAsDataUrl(settings.kopLogoRight) : Promise.resolve(null),
      vis.showStamp ? renderOverlayToPng(sigLayout.stamp) : Promise.resolve(null),
      vis.showLeftBlock && vis.showSignatureImages
        ? renderOverlayToPng(sigLayout.leftSignImg)
        : Promise.resolve(null),
      vis.showRightBlock && vis.showSignatureImages
        ? renderOverlayToPng(sigLayout.rightSignImg)
        : Promise.resolve(null),
    ]);

  let cursorY = marginY;

  if (vis.showKopSurat) {
    const logoSizeMm = pageWidth <= 165 ? 16 : 20;
    const textMaxWidth = Math.max(40, pageWidth - marginX * 2 - logoSizeMm * 2 - 8);
    const activeKopLines = settings.kopLines.filter((l) => l.text.trim());

    const measuredKop = activeKopLines.map((line) => {
      const style =
        line.bold && line.italic
          ? 'bolditalic'
          : line.bold
          ? 'bold'
          : line.italic
          ? 'italic'
          : 'normal';
      const fontPt = Math.max(7, line.fontSize * PX_TO_PT);
      doc.setFont(mapPdfFont(line.fontFamily), style);
      doc.setFontSize(fontPt);
      const wrapped = doc.splitTextToSize(line.text, textMaxWidth) as string[];
      const stepMm = line.fontSize * 1.35 * PX_TO_MM;
      return { line, style, fontPt, wrapped, stepMm };
    });

    const totalTextH = measuredKop.reduce(
      (sum, item) => sum + item.wrapped.length * item.stepMm,
      0
    );
    const kopRowH = Math.max(logoSizeMm, totalTextH);

    if (leftImg) {
      try {
        const fitted = fitContainedSize(getPngAspectRatio(leftImg), logoSizeMm, logoSizeMm);
        const lx = marginX + (logoSizeMm - fitted.width) / 2;
        const ly = cursorY + (kopRowH - fitted.height) / 2;
        doc.addImage(leftImg, 'PNG', lx, ly, fitted.width, fitted.height);
      } catch {
        // ignore unsupported format
      }
    }
    if (rightImg) {
      try {
        const fitted = fitContainedSize(getPngAspectRatio(rightImg), logoSizeMm, logoSizeMm);
        const rx = pageWidth - marginX - logoSizeMm + (logoSizeMm - fitted.width) / 2;
        const ry = cursorY + (kopRowH - fitted.height) / 2;
        doc.addImage(rightImg, 'PNG', rx, ry, fitted.width, fitted.height);
      } catch {
        // ignore unsupported format
      }
    }

    let textY = cursorY + Math.max(0, (kopRowH - totalTextH) / 2);
    doc.setTextColor(15, 23, 42);
    measuredKop.forEach(({ line, style, fontPt, wrapped, stepMm }) => {
      doc.setFont(mapPdfFont(line.fontFamily), style);
      doc.setFontSize(fontPt);
      wrapped.forEach((wLine) => {
        doc.text(wLine, pageWidth / 2, textY, {
          align: 'center',
          baseline: 'top',
        });
        textY += stepMm;
      });
    });

    cursorY = cursorY + kopRowH + 3.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.75);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    doc.setLineWidth(0.25);
    doc.line(marginX, cursorY + 1.1, pageWidth - marginX, cursorY + 1.1);
    cursorY += 7.5;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(reportTitle.toUpperCase(), pageWidth / 2, cursorY, {
    align: 'center',
    maxWidth: pageWidth - marginX * 2,
    baseline: 'top',
  });
  cursorY += 5.5;
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(subtitle, pageWidth / 2, cursorY, {
    align: 'center',
    maxWidth: pageWidth - marginX * 2,
    baseline: 'top',
  });
  doc.setTextColor(15, 23, 42);
  cursorY += 7.5;

  if (narrativeText && narrativeText.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('NARASI & ANALISIS LAPORAN', marginX, cursorY, { baseline: 'top' });
    cursorY += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const paragraphs = narrativeText.trim().split(/\n+/);
    for (const para of paragraphs) {
      const cleanPara = para.trim();
      if (!cleanPara) {
        cursorY += 2;
        continue;
      }
      const wrapped = doc.splitTextToSize(cleanPara, pageWidth - marginX * 2) as string[];
      for (const line of wrapped) {
        if (cursorY > pageHeight - 25) {
          doc.addPage();
          cursorY = 16;
        }
        doc.text(line, marginX, cursorY, { baseline: 'top' });
        cursorY += 4.2;
      }
      cursorY += 2;
    }
    doc.setTextColor(15, 23, 42);
    cursorY += 3;
  }

  if (chartImageDataUrl && chartImageDataUrl.startsWith('data:image/')) {
    const chartW = pageWidth - marginX * 2;
    const ratio = getPngAspectRatio(chartImageDataUrl);
    let chartH = chartW * ratio;
    const maxChartH = pageHeight - 38;
    let renderW = chartW;
    let renderX = marginX;
    if (chartH > maxChartH) {
      chartH = maxChartH;
      renderW = chartH / ratio;
      renderX = marginX + (chartW - renderW) / 2;
    }
    if (cursorY + chartH > pageHeight - 20) {
      doc.addPage();
      cursorY = 16;
    }
    try {
      doc.addImage(chartImageDataUrl, 'PNG', renderX, cursorY, renderW, chartH);
      cursorY += chartH + 6;
    } catch {
      // ignore unsupported chart image
    }
  }

  sections.forEach((sec) => {
    if (cursorY > pageHeight - 45) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setTextColor(30, 41, 59);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(`${sec.title} (${sec.rows.length} Baris)`.toUpperCase(), marginX, cursorY, {
      baseline: 'top',
    });
    cursorY += 4.5;

    autoTable(doc, {
      startY: cursorY,
      head: [sec.headers],
      body:
        sec.rows.length > 0
          ? sec.rows.map((r) => r.map((c) => String(c ?? '')))
          : [[{ content: 'Tidak ada data pada filter ini.', colSpan: Math.max(1, sec.headers.length), styles: { halign: 'center', textColor: [100, 116, 139] } }]],
      styles: {
        fontSize: pageWidth <= 165 ? 7 : 8,
        cellPadding: 2,
        overflow: 'linebreak',
        textColor: [30, 41, 59],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    });

    const finalY = (
      doc as unknown as { lastAutoTable?: { finalY: number } }
    ).lastAutoTable?.finalY;
    cursorY = (finalY || cursorY + 20) + 8.5;
  });

  // Render dynamic Signature Layout & Stamp/Signature overlays (exact 1:1 96dpi metrics)
  if (vis.showLeftBlock || vis.showRightBlock || vis.showStamp) {
    const usableWidthMm = pageWidth - marginX * 2;
    const areaHeightMm = sigLayout.areaHeightPx * PX_TO_MM;

    const visibleYPcts: number[] = [0];
    if (vis.showLeftBlock) visibleYPcts.push(sigLayout.leftBlock.yPct);
    if (vis.showRightBlock) visibleYPcts.push(sigLayout.rightBlock.yPct);
    if (vis.showLeftBlock && vis.showSignatureImages && leftSignPng) {
      visibleYPcts.push(sigLayout.leftSignImg.yPct);
    }
    if (vis.showRightBlock && vis.showSignatureImages && rightSignPng) {
      visibleYPcts.push(sigLayout.rightSignImg.yPct);
    }
    if (vis.showStamp && stampPng) {
      visibleYPcts.push(sigLayout.stamp.yPct);
    }
    const minOffsetMm = (Math.min(...visibleYPcts) / 100) * areaHeightMm;

    if (cursorY + areaHeightMm > pageHeight - 12) {
      doc.addPage();
      cursorY = Math.max(18, marginY + 2 - minOffsetMm);
    }

    doc.setTextColor(15, 23, 42);

    const renderPdfBlock = (block: SignatureBlockConfig) => {
      const blockX = marginX + (block.xPct / 100) * usableWidthMm;
      const blockW = Math.max(5, (block.widthPct / 100) * usableWidthMm);
      let lineY = cursorY + (block.yPct / 100) * areaHeightMm;

      const alignOpt: 'left' | 'center' | 'right' =
        block.align === 'center'
          ? 'center'
          : block.align === 'right'
          ? 'right'
          : 'left';
      const anchorX =
        alignOpt === 'center'
          ? blockX + blockW / 2
          : alignOpt === 'right'
          ? blockX + blockW
          : blockX;

      const lineHeightRatio = block.lineHeight || 1.35;

      block.lines.forEach((line) => {
        const style =
          line.bold && line.italic
            ? 'bolditalic'
            : line.bold
            ? 'bold'
            : line.italic
            ? 'italic'
            : 'normal';
        const fontSizePt = Math.max(6, line.fontSize * PX_TO_PT);
        doc.setFont(mapPdfFont(line.fontFamily), style);
        doc.setFontSize(fontSizePt);

        const content = line.text || ' ';
        const wrappedLines = doc.splitTextToSize(content, blockW) as string[];
        const singleLineStep = line.fontSize * lineHeightRatio * PX_TO_MM;
        const halfLeadingMm =
          Math.max(0, ((lineHeightRatio - 1) * line.fontSize) / 2) * PX_TO_MM;

        wrappedLines.forEach((wrappedLine) => {
          const textDrawY = lineY + halfLeadingMm;
          doc.text(wrappedLine, anchorX, textDrawY, {
            align: alignOpt,
            baseline: 'top',
          });

          if (line.underline && wrappedLine.trim()) {
            const textW = Math.min(blockW, doc.getTextWidth(wrappedLine));
            const uStartX =
              alignOpt === 'center'
                ? anchorX - textW / 2
                : alignOpt === 'right'
                ? anchorX - textW
                : anchorX;
            const underlineY = textDrawY + fontSizePt * 0.3527 * 0.94;
            doc.setDrawColor(15, 23, 42);
            doc.setLineWidth(0.22);
            doc.line(uStartX, underlineY, uStartX + textW, underlineY);
          }

          lineY += singleLineStep;
        });

        lineY += (line.spaceAfterPx || 0) * PX_TO_MM;
      });
    };

    if (vis.showLeftBlock) renderPdfBlock(sigLayout.leftBlock);
    if (vis.showRightBlock) renderPdfBlock(sigLayout.rightBlock);

    const renderPdfOverlay = (
      asset: SignatureOverlayAsset,
      rendered: RenderedOverlayPng | null
    ) => {
      if (!rendered) return;
      const baseW =
        ((SIGNATURE_OVERLAY_BASE_WIDTH_PCT * (asset.scale || 1)) / 100) *
        usableWidthMm;
      const baseH = baseW * rendered.unrotatedAspectRatio;
      const drawW = baseW * rendered.scaleW;
      const drawH = baseH * rendered.scaleH;
      const imgX =
        marginX + (asset.xPct / 100) * usableWidthMm - (drawW - baseW) / 2;
      const imgY =
        cursorY + (asset.yPct / 100) * areaHeightMm - (drawH - baseH) / 2;
      try {
        doc.addImage(rendered.dataUrl, 'PNG', imgX, imgY, drawW, drawH);
      } catch {
        // ignore unsupported format
      }
    };

    if (vis.showLeftBlock && vis.showSignatureImages) {
      renderPdfOverlay(sigLayout.leftSignImg, leftSignPng);
    }
    if (vis.showRightBlock && vis.showSignatureImages) {
      renderPdfOverlay(sigLayout.rightSignImg, rightSignPng);
    }
    if (vis.showStamp) {
      renderPdfOverlay(sigLayout.stamp, stampPng);
    }
  }

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportSectionsToWord(
  filename: string,
  reportTitle: string,
  subtitle: string,
  settings: AppSettings,
  sections: ReportSection[],
  orientation?: PrintOrientation,
  visibility?: Partial<PrintVisibilityOptions>,
  paperSize?: PrintPaperSize,
  narrativeText?: string,
  chartImageDataUrl?: string
): Promise<void> {
  const PX_TO_TWIP = 15;
  const PX_TO_EMU = 9525;

  const effectiveOrientation: PrintOrientation =
    orientation || settings.printOrientation || 'portrait';
  const effectivePaper = resolvePaperSize(settings, paperSize);
  const paperSpec = PAPER_SIZE_META[effectivePaper];
  const isLandscape = effectiveOrientation === 'landscape';
  const vis = resolvePrintVisibility(settings, visibility);
  const sigLayout = resolveSignatureLayout(settings);
  const [leftKopImg, rightKopImg, stampPng, leftSignPng, rightSignPng] =
    await Promise.all([
      vis.showKopSurat ? loadImageAsDataUrl(settings.kopLogoLeft) : Promise.resolve(null),
      vis.showKopSurat ? loadImageAsDataUrl(settings.kopLogoRight) : Promise.resolve(null),
      vis.showStamp ? renderOverlayToPng(sigLayout.stamp) : Promise.resolve(null),
      vis.showLeftBlock && vis.showSignatureImages
        ? renderOverlayToPng(sigLayout.leftSignImg)
        : Promise.resolve(null),
      vis.showRightBlock && vis.showSignatureImages
        ? renderOverlayToPng(sigLayout.rightSignImg)
        : Promise.resolve(null),
    ]);

  const activeWidthMm = isLandscape ? paperSpec.heightMm : paperSpec.widthMm;
  const pageMarginXMm = activeWidthMm <= 165 ? 10 : 12;
  const pageMarginYMm = 12;
  const printableWidthMm = activeWidthMm - pageMarginXMm * 2;
  const printableWidthTwips = convertMillimetersToTwip(printableWidthMm);
  const printableWidthPx = (printableWidthMm / 25.4) * 96;

  const children: (Paragraph | Table)[] = [];
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

  if (vis.showKopSurat) {
    const logoSizeMm = activeWidthMm <= 165 ? 16 : 20;
    const logoColTwips = convertMillimetersToTwip(logoSizeMm + 2);
    const centerColTwips = Math.max(1200, printableWidthTwips - logoColTwips * 2);
    const logoMaxPx = Math.round((logoSizeMm / 25.4) * 96);

    const makeLogoParagraph = (imgDataUrl: string | null) => {
      if (!imgDataUrl) {
        return new Paragraph({ children: [] });
      }
      const fitted = fitContainedSize(getPngAspectRatio(imgDataUrl), logoMaxPx, logoMaxPx);
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [
          new ImageRun({
            type: 'png',
            data: dataUrlToUint8Array(imgDataUrl),
            transformation: {
              width: Math.max(12, Math.round(fitted.width)),
              height: Math.max(12, Math.round(fitted.height)),
            },
          }),
        ],
      });
    };

    const kopParagraphs = settings.kopLines
      .filter((line) => line.text.trim())
      .map(
        (line) =>
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 0, after: 20, line: Math.round(1.3 * 240) },
            children: [
              new TextRun({
                text: line.text,
                bold: line.bold,
                italics: line.italic,
                size: Math.round(line.fontSize * 1.5),
                font: line.fontFamily || 'Times New Roman',
                color: '0F172A',
              }),
            ],
          })
      );

    children.push(
      new Table({
        width: { size: printableWidthTwips, type: WidthType.DXA },
        borders: {
          top: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
          bottom: { color: '0F172A', space: 6, style: BorderStyle.DOUBLE, size: 12 },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: logoColTwips, type: WidthType.DXA },
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 120, left: 0, right: 80 },
                borders: {
                  top: noBorder,
                  left: noBorder,
                  right: noBorder,
                  bottom: { color: '0F172A', space: 6, style: BorderStyle.DOUBLE, size: 12 },
                },
                children: [makeLogoParagraph(leftKopImg)],
              }),
              new TableCell({
                width: { size: centerColTwips, type: WidthType.DXA },
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 120, left: 60, right: 60 },
                borders: {
                  top: noBorder,
                  left: noBorder,
                  right: noBorder,
                  bottom: { color: '0F172A', space: 6, style: BorderStyle.DOUBLE, size: 12 },
                },
                children:
                  kopParagraphs.length > 0
                    ? kopParagraphs
                    : [new Paragraph({ children: [] })],
              }),
              new TableCell({
                width: { size: logoColTwips, type: WidthType.DXA },
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 120, left: 80, right: 0 },
                borders: {
                  top: noBorder,
                  left: noBorder,
                  right: noBorder,
                  bottom: { color: '0F172A', space: 6, style: BorderStyle.DOUBLE, size: 12 },
                },
                children: [makeLogoParagraph(rightKopImg)],
              }),
            ],
          }),
        ],
      })
    );

    children.push(
      new Paragraph({
        spacing: { before: 0, after: 140 },
        children: [],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 60 },
      children: [
        new TextRun({
          text: reportTitle.toUpperCase(),
          bold: true,
          size: 24,
          color: '0F172A',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 200 },
      children: [new TextRun({ text: subtitle, size: 18, color: '475569' })],
    })
  );

  if (narrativeText && narrativeText.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 100, after: 60 },
        children: [
          new TextRun({
            text: 'NARASI & ANALISIS LAPORAN',
            bold: true,
            size: 17,
            color: '334155',
          }),
        ],
      })
    );
    narrativeText
      .trim()
      .split(/\n+/)
      .filter((p) => p.trim().length > 0)
      .forEach((para) => {
        children.push(
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            spacing: { before: 0, after: 100, line: 276 },
            children: [
              new TextRun({
                text: para.trim(),
                size: 18,
                color: '1E293B',
              }),
            ],
          })
        );
      });
  }

  if (chartImageDataUrl && chartImageDataUrl.startsWith('data:image/png')) {
    try {
      const bytes = dataUrlToUint8Array(chartImageDataUrl);
      const ratio = getPngAspectRatio(chartImageDataUrl);
      const chartPxW = Math.round(printableWidthPx);
      const chartPxH = Math.round(chartPxW * ratio);
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 160 },
          children: [
            new ImageRun({
              type: 'png',
              data: bytes,
              transformation: { width: chartPxW, height: chartPxH },
            }),
          ],
        })
      );
    } catch {
      // ignore chart embed failure
    }
  }

  const tableCellBorder = { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' };

  sections.forEach((sec) => {
    children.push(
      new Paragraph({
        spacing: { before: 160, after: 80 },
        children: [
          new TextRun({
            text: `${sec.title} (${sec.rows.length} Baris)`.toUpperCase(),
            bold: true,
            size: 18,
            color: '1E293B',
          }),
        ],
      })
    );

    const headerRow = new TableRow({
      tableHeader: true,
      children: sec.headers.map(
        (h) =>
          new TableCell({
            shading: { fill: 'F1F5F9' },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            borders: {
              top: tableCellBorder,
              bottom: tableCellBorder,
              left: tableCellBorder,
              right: tableCellBorder,
            },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({ text: h, bold: true, color: '0F172A', size: 17 }),
                ],
              }),
            ],
          })
      ),
    });

    const dataRows =
      sec.rows.length > 0
        ? sec.rows.map(
            (r, rIdx) =>
              new TableRow({
                children: r.map(
                  (cell) =>
                    new TableCell({
                      shading: rIdx % 2 === 1 ? { fill: 'F8FAFC' } : undefined,
                      margins: { top: 65, bottom: 65, left: 100, right: 100 },
                      borders: {
                        top: tableCellBorder,
                        bottom: tableCellBorder,
                        left: tableCellBorder,
                        right: tableCellBorder,
                      },
                      children: [
                        new Paragraph({
                          spacing: { before: 0, after: 0 },
                          children: [
                            new TextRun({
                              text: String(cell ?? ''),
                              size: 17,
                              color: '1E293B',
                            }),
                          ],
                        }),
                      ],
                    })
                ),
              })
          )
        : [
            new TableRow({
              children: [
                new TableCell({
                  columnSpan: Math.max(1, sec.headers.length),
                  margins: { top: 100, bottom: 100, left: 100, right: 100 },
                  borders: {
                    top: tableCellBorder,
                    bottom: tableCellBorder,
                    left: tableCellBorder,
                    right: tableCellBorder,
                  },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: [
                        new TextRun({
                          text: 'Tidak ada data pada filter ini.',
                          size: 17,
                          color: '64748B',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ];

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );
  });

  const areaHeightTwips = Math.round(sigLayout.areaHeightPx * PX_TO_TWIP);

  // Floating overlay builder (9525 EMUs per px at 96dpi, exact 1:1 with CSS)
  const makeFloatingImageRun = (
    asset: SignatureOverlayAsset,
    rendered: RenderedOverlayPng
  ) => {
    const basePxW =
      ((SIGNATURE_OVERLAY_BASE_WIDTH_PCT * (asset.scale || 1)) / 100) *
      printableWidthPx;
    const basePxH = basePxW * rendered.unrotatedAspectRatio;
    const drawPxW = Math.max(8, Math.round(basePxW * rendered.scaleW));
    const drawPxH = Math.max(8, Math.round(basePxH * rendered.scaleH));
    const offsetX = Math.round(
      ((asset.xPct / 100) * printableWidthPx - (drawPxW - basePxW) / 2) *
        PX_TO_EMU
    );
    const offsetY = Math.round(
      ((asset.yPct / 100) * sigLayout.areaHeightPx - (drawPxH - basePxH) / 2) *
        PX_TO_EMU
    );
    return new ImageRun({
      type: 'png',
      data: rendered.bytes,
      transformation: { width: drawPxW, height: drawPxH },
      floating: {
        horizontalPosition: {
          relative: HorizontalPositionRelativeFrom.MARGIN,
          offset: offsetX,
        },
        verticalPosition: {
          relative: VerticalPositionRelativeFrom.PARAGRAPH,
          offset: offsetY,
        },
        allowOverlap: true,
        behindDocument: false,
        wrap: {
          type: TextWrappingType.NONE,
        },
      },
    });
  };

  const floatingRuns: ImageRun[] = [];
  if (vis.showLeftBlock && vis.showSignatureImages && leftSignPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.leftSignImg, leftSignPng));
  }
  if (vis.showRightBlock && vis.showSignatureImages && rightSignPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.rightSignImg, rightSignPng));
  }
  if (vis.showStamp && stampPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.stamp, stampPng));
  }

  const buildDocxBlockParagraphs = (block: SignatureBlockConfig) =>
    block.lines.map(
      (line) =>
        new Paragraph({
          alignment: mapDocxAlign(block.align),
          keepLines: true,
          spacing: {
            before: 0,
            line: Math.round((block.lineHeight || 1.35) * 240),
            after: Math.round((line.spaceAfterPx || 0) * PX_TO_TWIP),
          },
          children: [
            new TextRun({
              text: line.text || '',
              font: line.fontFamily || 'Times New Roman',
              size: Math.round(line.fontSize * 1.5),
              bold: line.bold,
              italics: line.italic,
              underline: line.underline ? { type: UnderlineType.SINGLE } : undefined,
              color: '0F172A',
            }),
          ],
        })
    );

  const buildFloatingBlockTable = (block: SignatureBlockConfig) => {
    const blockWidthTwips = Math.max(
      720,
      Math.round((block.widthPct / 100) * printableWidthTwips)
    );
    const posXTwips = Math.round((block.xPct / 100) * printableWidthTwips);
    const posYTwips = Math.round((block.yPct / 100) * areaHeightTwips);

    return new Table({
      width: { size: blockWidthTwips, type: WidthType.DXA },
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      float: {
        horizontalAnchor: TableAnchorType.MARGIN,
        verticalAnchor: TableAnchorType.TEXT,
        absoluteHorizontalPosition: posXTwips,
        absoluteVerticalPosition: posYTwips,
        overlap: OverlapType.OVERLAP,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: blockWidthTwips, type: WidthType.DXA },
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
              children: buildDocxBlockParagraphs(block),
            }),
          ],
        }),
      ],
    });
  };

  if (vis.showLeftBlock || vis.showRightBlock || vis.showStamp) {
    children.push(
      new Paragraph({
        spacing: { before: 320, after: 0 },
        children: [],
      })
    );
    if (vis.showLeftBlock) {
      children.push(buildFloatingBlockTable(sigLayout.leftBlock));
    }
    if (vis.showRightBlock) {
      children.push(buildFloatingBlockTable(sigLayout.rightBlock));
    }
    children.push(
      new Paragraph({
        spacing: { before: 0, after: areaHeightTwips },
        children: floatingRuns,
      })
    );
  }

  const wordDoc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: convertMillimetersToTwip(paperSpec.widthMm),
              height: convertMillimetersToTwip(paperSpec.heightMm),
              orientation: isLandscape
                ? PageOrientation.LANDSCAPE
                : PageOrientation.PORTRAIT,
            },
            margin: {
              top: convertMillimetersToTwip(pageMarginYMm),
              right: convertMillimetersToTwip(pageMarginXMm),
              bottom: convertMillimetersToTwip(pageMarginYMm),
              left: convertMillimetersToTwip(pageMarginXMm),
            },
          },
        },
        children,
      },
    ],
  });
  const blob = await Packer.toBlob(wordDoc);
  saveAs(blob, filename.endsWith('.docx') ? filename : `${filename}.docx`);
}

export async function parseSpreadsheetFile(
  file: File
): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) {
    throw new Error('Berkas tidak memiliki lembar data yang terbaca.');
  }
  const ws = wb.Sheets[firstSheet];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    defval: '',
  });
  const headers = rawRows.length > 0 ? Object.keys(rawRows[0]) : [];
  const rows = rawRows.map((row) => {
    const clean: Record<string, string> = {};
    Object.entries(row).forEach(([k, v]) => {
      clean[k.trim()] = String(v ?? '').trim();
    });
    return clean;
  });
  return { headers, rows };
}
