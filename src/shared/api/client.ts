import type { ApiClient } from './contract';
import { createHttpClient } from './http-client';

/** Fired when the server says the session is missing or expired. SessionProvider listens and signs the user out. */
export const UNAUTHORIZED_EVENT = 'wage-platform:unauthorized';

let client: ApiClient | null = null;

/** The app-wide API client. The API is served by the same Next.js app, so requests go to this origin. */
export function getApiClient(): ApiClient {
  client ??= createHttpClient({ baseUrl: '', onUnauthorized: () => { window.dispatchEvent(new Event(UNAUTHORIZED_EVENT)); } });
  return client;
}

/** Tests swap in a fake client. Pass null to go back to the real one. */
export function setApiClient(next: ApiClient | null): void {
  client = next;
}
