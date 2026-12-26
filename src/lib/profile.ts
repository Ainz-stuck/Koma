export const PROFILE_STORAGE_KEY = 'koma:profile';

export interface UserProfile {
  name: string;
  city: string;
}

const DEFAULT_PROFILE_NAMES = new Set(['host', 'guest', 'you', 'partner']);

function sanitizeField(value: unknown, maxLen = 32): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

export function readUserProfile(): UserProfile {
  if (typeof window === 'undefined') {
    return { name: '', city: '' };
  }
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { name: '', city: '' };
    const parsed = JSON.parse(raw) as Partial<UserProfile> | null;
    return {
      name: sanitizeField(parsed?.name, 32),
      city: sanitizeField(parsed?.city, 32),
    };
  } catch {
    return { name: '', city: '' };
  }
}

export function writeUserProfile(profile: Partial<UserProfile>): UserProfile {
  const current = readUserProfile();
  const next: UserProfile = {
    name:
      profile.name !== undefined
        ? sanitizeField(profile.name, 32)
        : current.name,
    city:
      profile.city !== undefined
        ? sanitizeField(profile.city, 32)
        : current.city,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota / private-browsing storage errors
    }
  }
  return next;
}

export function buildAutoStripTitle(
  participants: Array<{ name: string }>
): string {
  const customNames = participants
    .map((p) => sanitizeField(p?.name, 32))
    .filter(
      (name) =>
        name.length > 0 && !DEFAULT_PROFILE_NAMES.has(name.toLowerCase())
    );

  if (customNames.length >= 2) {
    return `${customNames[0]} & ${customNames[1]}`.slice(0, 60);
  }
  if (customNames.length === 1) {
    return customNames[0].slice(0, 60);
  }
  return 'KOMA STUDIO';
}

export function buildAutoDateline(
  participants: Array<{ city?: string }>
): string {
  const cities = participants
    .map((p) => sanitizeField(p?.city, 32).toUpperCase())
    .filter((city) => city.length > 0);

  if (cities.length >= 2) {
    if (cities[0] === cities[1]) {
      return `${cities[0]} · DUO EDITION`.slice(0, 64);
    }
    return `${cities[0]} ↔ ${cities[1]}`.slice(0, 64);
  }
  if (cities.length === 1) {
    const edition = participants.length > 1 ? 'DUO EDITION' : 'SOLO EDITION';
    return `${cities[0]} · ${edition}`.slice(0, 64);
  }
  return '';
}
