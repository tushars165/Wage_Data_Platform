/**
 * A record's version: SHA-256 of its JSON with sorted keys. Absent, undefined and null fields are ignored, so the
 * server's form of a record (optional fields left out) and the browser's (sometimes `undefined` or `null`) match.
 * The browser and the server compute it the same way, so a PUT can say "only if the record is still the version I
 * loaded" (`If-Match`) without a version column in every table.
 */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).filter((key) => record[key] !== undefined && record[key] !== null).sort()
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export async function recordVersion(record: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(stableJson(record));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
