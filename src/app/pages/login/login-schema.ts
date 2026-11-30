import { z } from 'zod';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Messages are translation keys from the shared `common` namespace. */
export const loginSchema = z.object({
  email: z.string().trim().min(1, 'authEmailRequired').max(120, 'authEmailInvalid').regex(EMAIL_PATTERN, 'authEmailInvalid'),
  password: z.string().min(1, 'authPasswordRequired').min(8, 'authPasswordShort').max(128, 'authPasswordLong'),
  remember: z.boolean(),
});
export type LoginValues = z.infer<typeof loginSchema>;
