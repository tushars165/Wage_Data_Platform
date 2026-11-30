import { z } from 'zod';
import { isKnownCountry } from '../../shared/utils/countries';
import { isValidPhone } from '../../shared/utils/phone';

/** Messages are i18n keys in the `admin` namespace, resolved with t() at render time. */
const requiredText = () => z.string().trim().min(1, 'required');
const nameText = z.string().trim().min(1, 'required').min(2, 'nameLength').max(80, 'nameLength');
const dateText = z.string().min(1, 'required');
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Countries are chosen from the list, so the stored text must be a real country name. */
const countryText = z.string().trim().min(1, 'required').refine(isKnownCountry, 'countryInvalid');
const contactFields = {
  contactName: z.string().trim().max(80, 'nameLength'),
  email: z.string().trim().max(120, 'invalidEmail').refine((v) => v === '' || EMAIL_PATTERN.test(v), 'invalidEmail'),
  phone: z.string().trim().refine(isValidPhone, 'invalidPhone'),
};

export const partnerSchema = z.object({
  name: nameText,
  country: countryText,
});

export const supplierSchema = z.object({
  name: nameText,
  country: countryText,
  partnerId: requiredText(),
  ...contactFields,
});

export const facilitySchema = z.object({
  name: nameText,
  supplierId: requiredText(),
  country: countryText,
  region: z.string().trim().min(1, 'required').max(80, 'nameLength'),
  address: z.string().trim().max(160, 'addressLength'),
  ...contactFields,
});

export const cycleSchema = z.object({
  name: z.string().trim().min(1, 'required').max(80, 'nameLength'),
  year: z.string().min(1, 'required').refine((v) => /^\d{4}$/.test(v) && Number(v) >= 2000 && Number(v) <= 2100, 'invalidYear'),
  period: requiredText(),
  startDate: dateText,
  dueDate: dateText,
}).superRefine((value, ctx) => {
  if (value.startDate && value.dueDate && value.dueDate <= value.startDate) ctx.addIssue({ code: 'custom', path: ['dueDate'], message: 'invalidDates' });
});

export const assignmentSchema = z.object({
  cycleId: requiredText(),
  facilityIds: z.array(z.string()).min(1, 'selectAtLeastOneFacility'),
});

export const userSchema = z.object({
  name: nameText,
  email: z.string().trim().min(1, 'required').regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'invalidEmail'),
  role: requiredText(),
});

import { isIsoDate } from '../../shared/utils/benchmarks';

const isoDate = z.string().min(1, 'required').refine(isIsoDate, 'bench.errDate');
/** Form values are strings; the amount is parsed again when saving. Overlap with existing records is checked separately. */
export const benchmarkSchema = z.object({
  country: countryText,
  region: z.string().trim().max(80, 'nameLength'),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, 'bench.errCurrency'),
  monthlyLivingWage: z.string().trim().min(1, 'required').refine((v) => Number.isFinite(Number(v.replace(/[,\s]/g, ''))) && Number(v.replace(/[,\s]/g, '')) > 0, 'bench.errAmount'),
  effectiveFrom: isoDate,
  effectiveTo: z.string().refine((v) => v === '' || isIsoDate(v), 'bench.errDate'),
  source: z.string().trim().min(1, 'required').max(120, 'nameLength'),
  notes: z.string().max(240, 'nameLength'),
}).superRefine((value, ctx) => {
  if (value.effectiveFrom && value.effectiveTo && isIsoDate(value.effectiveFrom) && isIsoDate(value.effectiveTo) && value.effectiveTo < value.effectiveFrom) ctx.addIssue({ code: 'custom', path: ['effectiveTo'], message: 'bench.errEndBeforeStart' });
});

export type FieldErrors = Record<string, string>;

/** Returns the first message key per field path (empty object when valid). */
export function validate(schema: z.ZodType, values: unknown): FieldErrors {
  const result = schema.safeParse(values);
  const errors: FieldErrors = {};
  if (!result.success) for (const issue of result.error.issues) { const key = String(issue.path[0] ?? ''); if (!(key in errors)) errors[key] = issue.message; }
  return errors;
}
