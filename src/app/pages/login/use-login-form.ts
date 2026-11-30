import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useSession } from '../../providers/SessionProvider';
import { readRememberedEmail, writeRememberedEmail } from '../../../storage/local-storage';
import { getApiClient, isApiError } from '../../../shared/api';
import { ensureRecordsLoaded } from '../../../shared/services/records';
import { loginSchema, type LoginValues } from './login-schema';

/** Shared form logic for both login pages: validation, sign-in, remembered email and caps-lock hint. */
export function useLoginForm() {
  const { login } = useSession();
  const remembered = useRef(readRememberedEmail()).current;
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    mode: 'onTouched',
    shouldFocusError: false,
    defaultValues: { email: remembered ?? '', password: '', remember: remembered !== null },
  });
  const [pending, setPending] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const signIn = async (values: LoginValues) => {
    setPending(true);
    const client = getApiClient();
    try {
      const { user } = await client.login({ email: values.email, password: values.password });
      // Load the shared records before entering the portal, so the first page has data.
      try { await ensureRecordsLoaded(); } catch (error) { void client.logout().catch(() => undefined); throw error; }
      writeRememberedEmail(values.remember ? user.email : null);
      login(user.id);
    } catch (error) {
      setPending(false);
      if (isApiError(error) && error.code === 'invalid-credentials') {
        // The server does not say which field is wrong, so it cannot be used to find out which emails exist.
        form.setError('password', { type: 'server', message: 'authInvalidCredentials' }, { shouldFocus: true });
      } else {
        form.setError('password', { type: 'server', message: isApiError(error) && error.code === 'rate-limited' ? 'authRateLimited' : 'authServiceUnavailable' }, { shouldFocus: true });
      }
    }
  };

  /** Focus the first invalid field in visual order (email before password). */
  const onSubmit = form.handleSubmit(signIn, (errors) => { form.setFocus(errors.email ? 'email' : 'password'); });
  const onPasswordKey = (event: KeyboardEvent<HTMLInputElement>) => setCapsLock(event.getModifierState('CapsLock'));
  return { form, pending, capsLock, onSubmit, onPasswordKey, setCapsLock };
}
