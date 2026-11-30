import { z } from 'zod';

/** The server's password rules (server/src/passwords.ts). Messages are keys in the shared `common` namespace. */
const newPassword = z.string().min(1, 'authPasswordRequired').min(8, 'authPasswordShort').max(128, 'authPasswordLong')
  .regex(/[A-Za-z]/, 'authPasswordWeak').regex(/\d/, 'authPasswordWeak');

/** Shared by the accept-invitation and reset-password screens. */
export const newPasswordSchema = z.object({
  password: newPassword,
  confirm: z.string().min(1, 'authConfirmRequired'),
}).refine((value) => value.password === value.confirm, { path: ['confirm'], message: 'authMismatch' });
export type NewPasswordValues = z.infer<typeof newPasswordSchema>;

/** The profile page's change-password form. */
export const changePasswordSchema = z.object({
  current: z.string().min(1, 'profileCurrentRequired'),
  password: newPassword,
  confirm: z.string().min(1, 'authConfirmRequired'),
}).refine((value) => value.password === value.confirm, { path: ['confirm'], message: 'authMismatch' })
  .refine((value) => !value.current || value.password !== value.current, { path: ['password'], message: 'profilePasswordSame' });
export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;

export type Strength = 'weak' | 'fair' | 'strong';
export function passwordStrength(value: string): Strength {
  const score = Number(value.length >= 8) + Number(value.length >= 12) + Number(/[a-z]/.test(value) && /[A-Z]/.test(value)) + Number(/\d/.test(value)) + Number(/[^A-Za-z0-9]/.test(value));
  return score >= 4 ? 'strong' : score === 3 ? 'fair' : 'weak';
}
export const emailSchema = z.object({ email: z.string().trim().min(1, 'authEmailRequired').max(120, 'authEmailInvalid').regex(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, 'authEmailInvalid') });
export type EmailValues = z.infer<typeof emailSchema>;
