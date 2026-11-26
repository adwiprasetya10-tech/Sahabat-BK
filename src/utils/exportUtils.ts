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
  SIGNATURE_BASE_AREA_HEIGHT_MM,
  SIGNATURE_BASE_AREA_HEIGHT_PX,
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

function getPngAspectRatio(dataUrl: string): number {
  try {
    const base64 = dataUrl.split(',')[1] || '';
    const binary = atob(base64.slice(0, 64));
    if (binary.length >= 24) {
      const bytes = new Uint8Array(24);
      for (let i = 0; i < 24; i++) bytes[i] = binary.charCodeAt(i);
      const view = new DataView(bytes.buffer);
      const w = view.getUint32(16, false);
      const h = view.getUint32(20, false);
      if (w > 0 && h > 0) return h / w;
    }
  } catch {
    // fallback aspect ratio
  }
  return 430 / 1200;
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

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) {
    return await rasterizeDataUrlToPng(url);
  }
  const candidates = getImageCandidateUrls(url);
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate);
      if (!res.ok) continue;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.startsWith('image/')) continue;
      const blob = await res.blob();
      if (!blob || blob.size === 0) continue;
      const raw = await blobToDataUrl(blob);
      if (!raw || !raw.startsWith('data:image/')) continue;
      const png = await rasterizeDataUrlToPng(raw);
      if (png) return png;
    } catch {
      // try next candidate URL
    }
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
  const marginX = pageWidth <= 165 ? 10 : 14;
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

  let cursorY = 14;

  if (vis.showKopSurat) {
    const logoSizeMm = pageWidth <= 165 ? 16 : 20;
    if (leftImg) {
      try {
        doc.addImage(leftImg, 'PNG', marginX, 10, logoSizeMm, logoSizeMm);
      } catch {
        // ignore unsupported format
      }
    }
    if (rightImg) {
      try {
        doc.addImage(rightImg, 'PNG', pageWidth - marginX - logoSizeMm, 10, logoSizeMm, logoSizeMm);
      } catch {
        // ignore unsupported format
      }
    }

    cursorY = 12;
    settings.kopLines.forEach((line) => {
      if (!line.text.trim()) return;
      const style =
        line.bold && line.italic
          ? 'bolditalic'
          : line.bold
          ? 'bold'
          : line.italic
          ? 'italic'
          : 'normal';
      doc.setFont(mapPdfFont(line.fontFamily), style);
      doc.setFontSize(Math.max(8, Math.min(16, line.fontSize * 0.78)));
      doc.text(line.text, pageWidth / 2, cursorY, {
        align: 'center',
        maxWidth: pageWidth - (marginX * 2 + 44),
      });
      cursorY += Math.max(4, line.fontSize * 0.34);
    });

    cursorY = Math.max(cursorY + 2, 34);
    doc.setLineWidth(0.7);
    doc.line(marginX, cursorY, pageWidth - marginX, cursorY);
    doc.setLineWidth(0.25);
    doc.line(marginX, cursorY + 1.2, pageWidth - marginX, cursorY + 1.2);
    cursorY += 8;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(reportTitle.toUpperCase(), pageWidth / 2, cursorY, {
    align: 'center',
    maxWidth: pageWidth - marginX * 2,
  });
  cursorY += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.text(subtitle, pageWidth / 2, cursorY, {
    align: 'center',
    maxWidth: pageWidth - marginX * 2,
  });
  cursorY += 7;

  if (narrativeText && narrativeText.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('NARASI & ANALISIS LAPORAN', marginX, cursorY);
    cursorY += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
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
          cursorY = 18;
        }
        doc.text(line, marginX, cursorY);
        cursorY += 4.2;
      }
      cursorY += 2;
    }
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
      cursorY = 18;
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
      cursorY = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(sec.title, marginX, cursorY);
    cursorY += 2;

    autoTable(doc, {
      startY: cursorY,
      head: [sec.headers],
      body: sec.rows.map((r) => r.map((c) => String(c ?? ''))),
      styles: { fontSize: pageWidth <= 165 ? 6.8 : 7.5, cellPadding: 2, overflow: 'linebreak' },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: marginX, right: marginX },
    });

    const finalY = (
      doc as unknown as { lastAutoTable?: { finalY: number } }
    ).lastAutoTable?.finalY;
    cursorY = (finalY || cursorY + 20) + 8;
  });

  // Render dynamic Signature Layout & Stamp/Signature overlays
  if (vis.showLeftBlock || vis.showRightBlock || vis.showStamp) {
    const usableWidthMm = pageWidth - marginX * 2;
    const mmPerPx = SIGNATURE_BASE_AREA_HEIGHT_MM / SIGNATURE_BASE_AREA_HEIGHT_PX;
    const areaHeightMm = sigLayout.areaHeightPx * mmPerPx;
    if (cursorY + areaHeightMm > pageHeight - 12) {
      doc.addPage();
      cursorY = 20;
    }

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

      block.lines.forEach((line) => {
        const style =
          line.bold && line.italic
            ? 'bolditalic'
            : line.bold
            ? 'bold'
            : line.italic
            ? 'italic'
            : 'normal';
        const fontSizePt = Math.max(7, Math.min(18, line.fontSize * 0.78));
        doc.setFont(mapPdfFont(line.fontFamily), style);
        doc.setFontSize(fontSizePt);

        const content = line.text || ' ';
        const wrappedLines = doc.splitTextToSize(content, blockW) as string[];
        const singleLineStep = line.fontSize * (block.lineHeight || 1.35) * mmPerPx;

        wrappedLines.forEach((wrappedLine) => {
          doc.text(wrappedLine, anchorX, lineY, {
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
            const underlineY = lineY + fontSizePt * 0.3527 * 0.95;
            doc.setLineWidth(0.22);
            doc.line(uStartX, underlineY, uStartX + textW, underlineY);
          }

          lineY += singleLineStep;
        });

        lineY += (line.spaceAfterPx || 0) * mmPerPx;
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
  const effectiveOrientation: PrintOrientation =
    orientation || settings.printOrientation || 'portrait';
  const effectivePaper = resolvePaperSize(settings, paperSize);
  const paperSpec = PAPER_SIZE_META[effectivePaper];
  const isLandscape = effectiveOrientation === 'landscape';
  const vis = resolvePrintVisibility(settings, visibility);
  const sigLayout = resolveSignatureLayout(settings);
  const [stampPng, leftSignPng, rightSignPng] = await Promise.all([
    vis.showStamp ? renderOverlayToPng(sigLayout.stamp) : Promise.resolve(null),
    vis.showLeftBlock && vis.showSignatureImages
      ? renderOverlayToPng(sigLayout.leftSignImg)
      : Promise.resolve(null),
    vis.showRightBlock && vis.showSignatureImages
      ? renderOverlayToPng(sigLayout.rightSignImg)
      : Promise.resolve(null),
  ]);

  const children: (Paragraph | Table)[] = [];

  if (vis.showKopSurat) {
    settings.kopLines.forEach((line) => {
      if (!line.text.trim()) return;
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: line.text,
              bold: line.bold,
              italics: line.italic,
              size: Math.round(line.fontSize * 1.8),
              font: line.fontFamily || 'Times New Roman',
            }),
          ],
        })
      );
    });

    children.push(
      new Paragraph({
        border: {
          bottom: { color: '0f172a', space: 4, style: BorderStyle.DOUBLE, size: 12 },
        },
        spacing: { after: 200 },
        children: [],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({ text: reportTitle.toUpperCase(), bold: true, size: 26 }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 200 },
      children: [new TextRun({ text: subtitle, size: 20, color: '475569' })],
    })
  );

  if (narrativeText && narrativeText.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 120, after: 80 },
        children: [
          new TextRun({
            text: 'Narasi & Analisis Laporan',
            bold: true,
            size: 21,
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
            spacing: { after: 110, line: 276 },
            children: [
              new TextRun({
                text: para.trim(),
                size: 20,
              }),
            ],
          })
        );
      });
  }

  if (chartImageDataUrl && chartImageDataUrl.startsWith('data:image/png')) {
    try {
      const base64 = chartImageDataUrl.split(',')[1] || '';
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const wMm = isLandscape ? paperSpec.heightMm : paperSpec.widthMm;
      const mMm = wMm <= 165 ? 10 : 14;
      const ratio = getPngAspectRatio(chartImageDataUrl);
      const chartPxW = Math.round(((wMm - mMm * 2) / 25.4) * 96);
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

  sections.forEach((sec) => {
    children.push(
      new Paragraph({
        spacing: { before: 160, after: 100 },
        children: [new TextRun({ text: sec.title, bold: true, size: 22 })],
      })
    );

    const headerRow = new TableRow({
      tableHeader: true,
      children: sec.headers.map(
        (h) =>
          new TableCell({
            shading: { fill: '0F766E' },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 18 }),
                ],
              }),
            ],
          })
      ),
    });

    const dataRows = sec.rows.map(
      (r) =>
        new TableRow({
          children: r.map(
            (cell) =>
              new TableCell({
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({ text: String(cell ?? ''), size: 17 }),
                    ],
                  }),
                ],
              })
          ),
        })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );
  });

  const activeWidthMm = isLandscape ? paperSpec.heightMm : paperSpec.widthMm;
  const pageMarginXMm = activeWidthMm <= 165 ? 10 : 14;
  const pageMarginYMm = 12;
  const printableWidthMm = activeWidthMm - pageMarginXMm * 2;
  const printableWidthTwips = convertMillimetersToTwip(printableWidthMm);
  const printableWidthPx = Math.round((printableWidthMm / 25.4) * 96);
  const areaHeightMm =
    sigLayout.areaHeightPx *
    (SIGNATURE_BASE_AREA_HEIGHT_MM / SIGNATURE_BASE_AREA_HEIGHT_PX);
  const areaHeightTwips = convertMillimetersToTwip(areaHeightMm);
  const areaHeightPxDocx = Math.round((areaHeightMm / 25.4) * 96);

  // Floating overlay builder (9525 EMUs per px at 96dpi)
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
      ((asset.xPct / 100) * printableWidthPx - (drawPxW - basePxW) / 2) * 9525
    );
    const offsetY = Math.round(
      ((asset.yPct / 100) * areaHeightPxDocx - (drawPxH - basePxH) / 2) * 9525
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
  if (leftSignPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.leftSignImg, leftSignPng));
  }
  if (rightSignPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.rightSignImg, rightSignPng));
  }
  if (stampPng) {
    floatingRuns.push(makeFloatingImageRun(sigLayout.stamp, stampPng));
  }

  const pxToTwipVertical = areaHeightTwips / sigLayout.areaHeightPx;

  const buildDocxBlockParagraphs = (block: SignatureBlockConfig) =>
    block.lines.map(
      (line) =>
        new Paragraph({
          alignment: mapDocxAlign(block.align),
          spacing: {
            line: Math.round((block.lineHeight || 1.35) * 240),
            after: Math.round((line.spaceAfterPx || 0) * pxToTwipVertical),
          },
          children: [
            new TextRun({
              text: line.text || '',
              font: line.fontFamily || 'Times New Roman',
              size: Math.round(line.fontSize * 1.8),
              bold: line.bold,
              italics: line.italic,
              underline: line.underline ? { type: UnderlineType.SINGLE } : undefined,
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
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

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
        spacing: { before: 280, after: 0 },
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
