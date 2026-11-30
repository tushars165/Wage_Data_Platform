import countries from 'i18n-iso-countries';

/**
 * ISO 3166-1 countries. The stored value is always the English country name (the shared contract keeps `country: string`),
 * while the picker shows the name in the interface language with the country flag.
 */
export interface CountryOption { code: string; value: string; label: string; }

const CODES = Object.keys(countries.getAlpha2Codes()).sort();
const ALIASES: Record<string, string> = { 'viet nam': 'VN', uk: 'GB', 'great britain': 'GB', usa: 'US', 'united states of america': 'US', 'czech republic': 'CZ', turkey: 'TR', 'ivory coast': 'CI', burma: 'MM', 'republic of korea': 'KR', 'south korea': 'KR' };
const namers = new Map<string, Intl.DisplayNames>();
const namer = (lang: string): Intl.DisplayNames => {
  let found = namers.get(lang);
  if (!found) {
    try { found = new Intl.DisplayNames([lang], { type: 'region' }); } catch { found = new Intl.DisplayNames(['en'], { type: 'region' }); }
    namers.set(lang, found);
  }
  return found;
};
const nameOf = (code: string, lang: string): string => namer(lang).of(code) ?? code;

let byEnglishName: Map<string, string> | null = null;
const englishIndex = (): Map<string, string> => {
  if (!byEnglishName) byEnglishName = new Map(CODES.map((code) => [nameOf(code, 'en').toLowerCase(), code]));
  return byEnglishName;
};

/** Resolve an English name, alias, or ISO alpha-2 or alpha-3 code to an alpha-2 code. */
export function countryCode(input: string): string | undefined {
  const text = input.trim();
  if (!text) return undefined;
  const lower = text.toLowerCase();
  if (/^[a-z]{2}$/i.test(text) && CODES.includes(text.toUpperCase())) return text.toUpperCase();
  if (/^[a-z]{3}$/i.test(text)) { const alpha2 = countries.alpha3ToAlpha2(text.toUpperCase()); if (alpha2 && CODES.includes(alpha2)) return alpha2; }
  return englishIndex().get(lower) ?? ALIASES[lower];
}
/** The canonical stored value for a country, or undefined when the text is not a real country. */
export function canonicalCountry(input: string): string | undefined {
  const code = countryCode(input);
  return code ? nameOf(code, 'en') : undefined;
}
export const isKnownCountry = (input: string): boolean => canonicalCountry(input) === input.trim() && input.trim() !== '';
/** Country name in the interface language, falling back to the stored text. */
export function localizedCountry(stored: string, lang: string): string {
  const code = countryCode(stored);
  return code ? nameOf(code, lang) : stored;
}
export function countryOptions(lang: string): CountryOption[] {
  return CODES.map((code) => ({ code, value: nameOf(code, 'en'), label: nameOf(code, lang) })).sort((a, b) => a.label.localeCompare(b.label, lang));
}
