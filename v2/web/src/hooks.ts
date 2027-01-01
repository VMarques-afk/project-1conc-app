import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from './services/api.ts';

/** Carrega dados da API com estado de erro e nova tentativa. `load` precisa ser estável. */
export function useApi<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    setError('');
    try {
      setData(await load());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload };
}
