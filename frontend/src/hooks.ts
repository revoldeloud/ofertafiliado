import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
export function useResource<T>(path: string | null, version = 0) {
  const [state, set] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: !!path });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    let live = true;
    set((s) => ({ ...s, loading: true }));
    api<T>('GET', path).then((data) => live && set({ data, error: null, loading: false })).catch((e) => live && set({ data: null, error: e instanceof ApiError ? e.code : 'NETWORK', loading: false }));
    return () => { live = false; };
  }, [path, version, tick]);
  return { ...state, reload: useCallback(() => setTick((t) => t + 1), []) };
}
