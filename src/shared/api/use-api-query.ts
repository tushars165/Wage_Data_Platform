import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isApiError } from './contract';

export interface ApiQueryState<T> {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  /** Run the query again, for example after a save or from a Retry button. */
  reload: () => void;
}

/**
 * Runs an async API read and tracks loading and error state. Refetches when `deps` change and when
 * shared records change in this browser (`wage-platform:records-changed`), so the view stays current.
 * The latest answer wins: a slow, older response never overwrites a newer one.
 *
 *   const { data: suppliers, loading, error } = useApiQuery(() => getApiClient().list('suppliers'), []);
 */
export function useApiQuery<T>(query: () => Promise<T>, deps: readonly unknown[]): ApiQueryState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const latest = useRef(0);
  const queryRef = useRef(query);
  queryRef.current = query;

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    window.addEventListener('wage-platform:records-changed', reload);
    return () => window.removeEventListener('wage-platform:records-changed', reload);
  }, [reload]);

  useEffect(() => {
    const run = ++latest.current;
    setLoading(true);
    queryRef.current().then(
      (value) => { if (run === latest.current) { setData(value); setError(null); setLoading(false); } },
      (reason: unknown) => {
        if (run !== latest.current) return;
        setError(isApiError(reason) ? reason : new ApiError('server', reason instanceof Error ? reason.message : 'Unexpected error.'));
        setLoading(false);
      },
    );
    // Callers pass the query's own dependencies; the query itself is read through a ref.
  }, [revision, ...deps]);

  return { data, error, loading, reload };
}
