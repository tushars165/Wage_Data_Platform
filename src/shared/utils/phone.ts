import { formatPhoneNumberIntl, isValidPhoneNumber } from 'react-phone-number-input/min';

/** Phone numbers are stored in international E.164 form, like +351210000000. Anything else is treated as empty. */
export function normalizePhone(value: string): string {
  const compact = value.replace(/[\s().-]/g, '');
  return /^\+\d{4,15}$/.test(compact) ? compact : '';
}
/** An empty phone is allowed (the field is optional); otherwise it must be a real number for its country. */
export const isValidPhone = (value: string): boolean => value.trim() === '' || (normalizePhone(value) !== '' && isValidPhoneNumber(normalizePhone(value)));
export function formatPhone(value: string): string {
  const normalised = normalizePhone(value);
  if (!normalised) return value;
  try { return formatPhoneNumberIntl(normalised) || value; } catch { return value; }
}
