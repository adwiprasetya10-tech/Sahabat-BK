export function extractGoogleDriveFileId(rawUrl: string): string | null {
  const url = (rawUrl || '').trim();
  if (!url) return null;

  // Pattern 1: /file/d/<ID>/... or /d/<ID>
  const dMatch = url.match(/(?:drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com)\/(?:file\/d|d)\/([a-zA-Z0-9_-]{15,})/);
  if (dMatch?.[1]) return dMatch[1];

  // Pattern 2: ?id=<ID> or &id=<ID> on google drive URLs
  if (/drive\.google\.com|docs\.google\.com|drive\.usercontent\.google\.com/i.test(url)) {
    try {
      const parsed = new URL(url);
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]{15,}$/.test(idParam)) {
        return idParam;
      }
    } catch {
      const idMatch = url.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
      if (idMatch?.[1]) return idMatch[1];
    }
  }

  return null;
}

export function getImageCandidateUrls(rawUrl?: string | null): string[] {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return [];

  // Data URI, blob URI, or local relative asset path
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('/')
  ) {
    return [trimmed];
  }

  const driveId = extractGoogleDriveFileId(trimmed);
  if (driveId) {
    const candidates = [
      `https://lh3.googleusercontent.com/d/${driveId}=w1000`,
      `https://drive.google.com/thumbnail?id=${driveId}&sz=w1000`,
      `/api/image-proxy?url=${encodeURIComponent(`https://drive.google.com/uc?export=view&id=${driveId}`)}`,
    ];
    if (
      trimmed.startsWith('https://') &&
      !candidates.includes(trimmed) &&
      !/\/view(\?|$)|\/edit(\?|$)|\/preview(\?|$)/i.test(trimmed)
    ) {
      candidates.push(trimmed);
    }
    return candidates;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
    return [trimmed, proxyUrl];
  }

  return [trimmed];
}

export function normalizeDisplayImageUrl(rawUrl?: string | null): string {
  const candidates = getImageCandidateUrls(rawUrl);
  return candidates[0] || '';
}

const AVATAR_PALETTE = [
  '#0f766e',
  '#0369a1',
  '#1d4ed8',
  '#047857',
  '#b45309',
  '#4338ca',
  '#be123c',
  '#7c3aed',
];

export function pickAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function makeInitialsAvatarDataUri(name: string, bg?: string): string {
  const clean = (name || 'SB').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  const initials = ((parts[0]?.[0] || '') + (parts[1]?.[0] || '') || clean.slice(0, 2) || 'SB').toUpperCase();
  const fill = bg || pickAvatarColor(clean);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${fill}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="44" font-weight="600">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface CompressImageOptions {
  maxSide?: number;
  maxChars?: number;
  preferPng?: boolean;
}

export async function compressImageFileToDataUrl(
  file: File,
  options: CompressImageOptions = {}
): Promise<string> {
  const maxSide = options.maxSide ?? 520;
  const maxChars = options.maxChars ?? 195000;
  const preferPng = options.preferPng ?? false;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
    reader.readAsDataURL(file);
  });

  // Load into Image element
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Format gambar tidak didukung oleh browser.'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width || maxSide;
  let height = img.naturalHeight || img.height || maxSide;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  width = Math.max(32, Math.round(width * scale));
  height = Math.max(32, Math.round(height * scale));

  const renderCanvas = (w: number, h: number, mime: string, quality?: number): string => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);
    return quality !== undefined ? canvas.toDataURL(mime, quality) : canvas.toDataURL(mime);
  };

  if (preferPng || file.type === 'image/png' || file.type === 'image/webp') {
    const pngAttempt = renderCanvas(width, height, 'image/png');
    if (pngAttempt.length <= maxChars) return pngAttempt;

    // Try slightly smaller PNG before falling back to JPEG/WebP
    const smallerPng = renderCanvas(Math.round(width * 0.72), Math.round(height * 0.72), 'image/png');
    if (smallerPng.length <= maxChars) return smallerPng;

    if (preferPng) {
      const webpAttempt = renderCanvas(width, height, 'image/webp', 0.84);
      if (webpAttempt.length <= maxChars) return webpAttempt;
    }
  }

  let currW = width;
  let currH = height;
  for (let step = 0; step < 5; step++) {
    for (const q of [0.84, 0.72, 0.58, 0.45]) {
      const attempt = renderCanvas(currW, currH, 'image/jpeg', q);
      if (attempt.length <= maxChars) {
        return attempt;
      }
    }
    currW = Math.max(64, Math.round(currW * 0.75));
    currH = Math.max(64, Math.round(currH * 0.75));
  }

  return renderCanvas(currW, currH, 'image/jpeg', 0.4);
}
