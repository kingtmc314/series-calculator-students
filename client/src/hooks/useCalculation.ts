import { useCallback, useEffect, useRef, useState } from "react";

/** Requests may finish out of order; only the latest unchanged input snapshot may publish. */
export function useCalculation<T>() {
  const epoch = useRef(0);
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(
    () => () => {
      epoch.current++;
    },
    []
  );
  const clear = useCallback(() => {
    epoch.current++;
    setResult(null);
    setError(null);
    setLoading(false);
  }, []);
  const fail = useCallback((code: string) => {
    epoch.current++;
    setResult(null);
    setError(code);
    setLoading(false);
  }, []);
  const run = async (
    request: () => Promise<T>,
    validate: (data: T) => string | undefined,
    onReady?: (data: T) => void
  ) => {
    const ticket = ++epoch.current;
    setResult(null);
    setError(null);
    setLoading(true);
    try {
      const data = await request();
      if (ticket !== epoch.current) return;
      const code = validate(data);
      if (code) setError(code);
      else {
        setResult(data);
        onReady?.(data);
      }
    } catch {
      if (ticket === epoch.current) setError("computation_failed");
    } finally {
      if (ticket === epoch.current) setLoading(false);
    }
  };
  return { result, error, loading, clear, fail, run };
}
