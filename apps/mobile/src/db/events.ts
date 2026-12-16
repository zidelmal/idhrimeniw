import { useCallback, useEffect, useRef, useState } from 'react';

const listeners = new Set<() => void>();

/** Call after any write so every screen reloads its data. */
export function notifyDataChanged(): void {
  for (const l of [...listeners]) l();
}

/** Run an async loader, and re-run it whenever data changes or `deps` change. */
export function useLoad<T>(loader: () => Promise<T>, deps: readonly unknown[]): { data: T | undefined; loading: boolean; reload: () => void } {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const loaderRef = useRef(loader);
  useEffect(() => {
    loaderRef.current = loader;
  });
  const seq = useRef(0);

  const reload = useCallback(() => {
    const id = ++seq.current;
    loaderRef.current().then(
      (v) => {
        if (id === seq.current) {
          setData(v);
          setLoading(false);
        }
      },
      (e) => {
        console.warn('load failed', e);
        if (id === seq.current) setLoading(false);
      },
    );
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, deps);
  useEffect(() => {
    listeners.add(reload);
    return () => {
      listeners.delete(reload);
    };
  }, [reload]);

  return { data, loading, reload };
}
