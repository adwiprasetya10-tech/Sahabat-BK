import { ALL_CLASSES, CLASS_COLORS } from '../data/seedData';
import { AppSettings } from '../types';

const EXTRA_CLASS_PALETTE = [
  '#0d9488',
  '#0284c7',
  '#2563eb',
  '#4f46e5',
  '#059669',
  '#d97706',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#7c3aed',
];

export function getSchoolClasses(settings?: Partial<AppSettings> | null): string[] {
  const raw = settings?.classes;
  if (Array.isArray(raw) && raw.length > 0) {
    const cleaned: string[] = [];
    const seen = new Set<string>();
    for (const item of raw) {
      const name = String(item || '').trim().slice(0, 32);
      if (name && !seen.has(name)) {
        seen.add(name);
        cleaned.push(name);
      }
    }
    if (cleaned.length > 0) return cleaned;
  }
  return [...ALL_CLASSES];
}

export function getClassColor(kelas: string): string {
  if (CLASS_COLORS[kelas]) return CLASS_COLORS[kelas];
  let hash = 0;
  for (let i = 0; i < kelas.length; i++) {
    hash = (hash * 33 + kelas.charCodeAt(i)) | 0;
  }
  return EXTRA_CLASS_PALETTE[Math.abs(hash) % EXTRA_CLASS_PALETTE.length];
}
