import { useCallback, useEffect, useRef, useState, type FocusEvent, type FormEvent } from 'react';
import type { TFunction } from 'i18next';
import { validate, type FieldErrors } from '../validation';
import type { z } from 'zod';

export const errorId = (name: string) => `err-${name}`;

/** Inline field message; render right after the input it describes. */
export function FieldError({ name, message, t }: { name: string; message?: string; t: TFunction }) {
  return message ? <small className="field-error" id={errorId(name)} role="alert">{t(message)}</small> : null;
}

/**
 * Field-level validation: validate on submit, then on blur and as the user fixes fields
 * after the first failed submit. `extra` adds non-schema errors (e.g. duplicate email).
 */
export function useFieldValidation<T extends object>(schema: z.ZodType, values: T, extra?: (values: T) => FieldErrors) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitted, setSubmitted] = useState(false);
  const latest = useRef(values);
  latest.current = values;
  const extraRef = useRef(extra);
  extraRef.current = extra;
  const run = useCallback((v: T) => ({ ...validate(schema, v), ...(extraRef.current?.(v) ?? {}) }), [schema]);
  useEffect(() => { if (submitted) setErrors(run(values)); }, [values, submitted, run]);
  // Selects and pickers change the value after blur validation has already run, so keep every visible error in step with the latest values.
  useEffect(() => {
    setErrors((current) => {
      const keys = Object.keys(current);
      if (keys.length === 0) return current;
      const found = run(values);
      const next: FieldErrors = {};
      let changed = false;
      for (const key of keys) { if (found[key]) { next[key] = found[key]; if (found[key] !== current[key]) changed = true; } else changed = true; }
      return changed ? next : current;
    });
  }, [values, run]);
  const reset = () => { setErrors({}); setSubmitted(false); };
  /** Returns true when valid; otherwise shows errors and focuses the first invalid field. */
  const check = (event?: FormEvent): boolean => {
    const found = run(latest.current);
    setErrors(found); setSubmitted(true);
    const keys = Object.keys(found);
    if (keys.length === 0) return true;
    const form = event?.currentTarget instanceof HTMLFormElement ? event.currentTarget : undefined;
    const first = form ? [...form.querySelectorAll<HTMLElement>('[data-field]')].find((el) => keys.includes(el.dataset.field ?? '')) : undefined;
    first?.focus();
    return false;
  };
  const bind = (name: string) => ({
    name, 'data-field': name,
    'aria-invalid': errors[name] ? (true as const) : undefined,
    'aria-describedby': errors[name] ? errorId(name) : undefined,
    onBlur: (_event: FocusEvent<HTMLElement>) => { const found = run(latest.current); setErrors((current) => { const next = { ...current }; if (found[name]) next[name] = found[name]; else delete next[name]; return next; }); },
  });
  return { errors, check, bind, reset, setErrors };
}
