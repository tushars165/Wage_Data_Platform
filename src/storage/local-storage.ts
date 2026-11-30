import { STORAGE_KEYS } from '../shared/constants';
import type { DemoSession } from '../shared/types';

function storageAvailable(): boolean {
  try { return typeof window !== 'undefined' && !!window.localStorage; } catch { return false; }
}

export function readSession(): DemoSession | null {
  if (!storageAvailable()) return null;
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.session) ?? 'null');
    return typeof value === 'object' && value !== null && 'userId' in value && typeof value.userId === 'string'
      ? { userId: value.userId } : null;
  } catch { return null; }
}
export function writeSession(session: DemoSession): void {
  try { if (storageAvailable()) window.localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(session)); } catch { /* Storage can be disabled in private or restricted contexts. */ }
}
export function clearSession(): void {
  try { if (storageAvailable()) window.localStorage.removeItem(STORAGE_KEYS.session); } catch { /* Best-effort cleanup. */ }
}
export function readLanguage(): string | null {
  try { return storageAvailable() ? window.localStorage.getItem(STORAGE_KEYS.language) : null; } catch { return null; }
}
export function writeLanguage(language: string): void {
  try { if (storageAvailable()) window.localStorage.setItem(STORAGE_KEYS.language, language); } catch { /* Preference remains available in memory. */ }
}
export function readRememberedEmail(): string | null {
  try { return storageAvailable() ? window.localStorage.getItem(STORAGE_KEYS.rememberedEmail) : null; } catch { return null; }
}
export function writeRememberedEmail(email: string | null): void {
  try {
    if (!storageAvailable()) return;
    if (email) window.localStorage.setItem(STORAGE_KEYS.rememberedEmail, email);
    else window.localStorage.removeItem(STORAGE_KEYS.rememberedEmail);
  } catch { /* The preference is optional. */ }
}

/**
 * Earlier builds kept an API bearer token here. The session is now an httpOnly cookie the page cannot read,
 * so any old token is deleted.
 */
export function removeLegacyApiToken(): void {
  try { if (storageAvailable()) window.localStorage.removeItem(STORAGE_KEYS.apiToken); } catch { /* nothing to remove */ }
}
