const PATTERN = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export const isVersion = (value: string): boolean => PATTERN.test(value);

/** Compare two x.y.z versions numerically (1.10.0 is newer than 1.9.0). Negative when a is older. */
export function compareVersions(a: string, b: string): number {
  const left = PATTERN.exec(a)?.slice(1).map(Number) ?? [0, 0, 0];
  const right = PATTERN.exec(b)?.slice(1).map(Number) ?? [0, 0, 0];
  for (let i = 0; i < 3; i += 1) if (left[i] !== right[i]) return (left[i] ?? 0) - (right[i] ?? 0);
  return 0;
}

/** The next minor version after `version`, e.g. 1.1.0 -> 1.2.0. */
export function nextMinor(version: string): string {
  const [major = 1, minor = 0] = PATTERN.exec(version)?.slice(1).map(Number) ?? [1, 0];
  return `${major}.${minor + 1}.0`;
}
