import type { PublicProfile } from '../types/domain';

export function generateId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `${prefix}_${ts}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function slugify(input: string): string {
  const base = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return base || 'profile';
}

export function sanitizeExternalUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  return undefined;
}

export function calculateProfileCompletion(
  profile: Partial<PublicProfile>,
  counts: { skills?: number; experiences?: number; educations?: number; projects?: number } = {},
): number {
  let score = 0;
  if (profile.displayName && profile.displayName.length >= 2) score += 12;
  if (profile.headline && profile.headline.length >= 2) score += 12;
  if (profile.biography && profile.biography.length >= 20) score += 12;
  if (profile.country && profile.city) score += 10;
  if (profile.profession && profile.industry) score += 12;
  if (profile.availability && profile.preferredEmploymentType) score += 8;
  if ((counts.skills ?? profile.skillsList?.length ?? 0) > 0) score += 12;
  if ((counts.experiences ?? 0) > 0) score += 8;
  if ((counts.educations ?? 0) > 0) score += 6;
  if ((counts.projects ?? 0) > 0) score += 8;
  return Math.min(100, score);
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function compressImageFile(file: File, maxDimension = 1024, quality = 0.82): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      resolve(file);
    }, 5000);
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
      const width = Math.round(img.width * scale);
      const height = Math.round(img.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else resolve(file);
        },
        'image/jpeg',
        quality,
      );
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      reject(new Error('Image decoding failed'));
    };
    img.src = url;
  });
}

export function formatFirestoreDate(value: unknown, lang: 'fr' | 'en' = 'fr'): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return '—';
  return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}
