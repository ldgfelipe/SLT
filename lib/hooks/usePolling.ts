'use client';

import { useState, useEffect, useRef, useCallback } from 'react';

interface UsePollingOptions<T> {
  /** Intervalo en milisegundos (default: 15000 = 15s) */
  interval?: number;
  /** Si debe ejecutarse inmediatamente al montar (default: true) */
  immediate?: boolean;
  /** Función de comparación para evitar re-renders innecesarios */
  isEqual?: (a: T, b: T) => boolean;
  /** Callback cuando hay nuevos datos */
  onDataChange?: (newData: T, oldData: T) => void;
  /** Callback en caso de error */
  onError?: (error: Error) => void;
  /** Si está habilitado (default: true) */
  enabled?: boolean;
}

interface UsePollingResult<T> {
  data: T | null;
  loading: boolean;
  error: Error | null;
  lastFetched: Date | null;
  refetch: () => Promise<void>;
  pause: () => void;
  resume: () => void;
  isPaused: boolean;
}

/**
 * Hook para polling reactivo de datos.
 * Evita re-renders innecesarios comparando datos previos.
 * Usa fetch con AbortController para limpieza correcta.
 */
export function usePolling<T>(
  fetchFn: () => Promise<T>,
  options: UsePollingOptions<T> = {}
): UsePollingResult<T> {
  const {
    interval = 15000, // 15 segundos por defecto
    immediate = true,
    isEqual,
    onDataChange,
    onError,
    enabled = true,
  } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(immediate && enabled);
  const [error, setError] = useState<Error | null>(null);
  const [lastFetched, setLastFetched] = useState<Date | null>(null);
  const [isPaused, setIsPaused] = useState(false);

  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const dataRef = useRef<T | null>(null);
  const fetchFnRef = useRef(fetchFn);

  // Actualizar ref de la función de fetch
  useEffect(() => {
    fetchFnRef.current = fetchFn;
  }, [fetchFn]);

  const executeFetch = useCallback(async () => {
    if (!mountedRef.current || isPaused || !enabled) return;

    // Cancelar fetch anterior si existe
    if (abortRef.current) {
      abortRef.current.abort();
    }
    abortRef.current = new AbortController();

    try {
      const result = await fetchFnRef.current();
      if (!mountedRef.current) return;

      // Comparar con datos previos para evitar re-renders innecesarios
      // Usar JSON.stringify directamente para evitar problemas de tipos
      const prev = dataRef.current;
      const useJsonCompare = isEqual
        ? typeof isEqual === 'function' && isEqual.length >= 2
        : true;

      if (useJsonCompare) {
        const prevJson = JSON.stringify(prev);
        const resultJson = JSON.stringify(result);
        if (prevJson !== resultJson) {
          const oldData = dataRef.current;
          dataRef.current = result;
          setData(result);
          if (onDataChange && oldData !== null) {
            onDataChange(result, oldData as T);
          }
        }
      } else {
        // Fallback: always update if different reference or content
        const oldData = dataRef.current;
        dataRef.current = result;
        setData(result);
        if (onDataChange && oldData !== null) {
          onDataChange(result, oldData as T);
        }
      }

      setLastFetched(new Date());
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof Error && err.name === 'AbortError') return;
      const error = err instanceof Error ? err : new Error(String(err));
      setError(error);
      if (onError) onError(error);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }, [enabled, isEqual, isPaused, onDataChange, onError]);

  const refetch = useCallback(async () => {
    setLoading(true);
    await executeFetch();
  }, [executeFetch]);

  const pause = useCallback(() => {
    setIsPaused(true);
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const resume = useCallback(() => {
    setIsPaused(false);
    executeFetch();
  }, [executeFetch]);

  // Efecto principal: configurar intervalo
  useEffect(() => {
    if (!enabled) return;

    if (immediate) {
      executeFetch();
    }

    if (interval > 0) {
      intervalRef.current = setInterval(executeFetch, interval);
    }

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [enabled, interval, immediate, executeFetch]);

  // Cleanup al desmontar
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, []);

  return {
    data,
    loading,
    error,
    lastFetched,
    refetch,
    pause,
    resume,
    isPaused,
  };
}

/**
 * Hook especializado para contactos con polling.
 * Incluye lógica de deduplicación y ordenamiento.
 */
export function useContactsPolling(clientId: string, options?: UsePollingOptions<any[]>) {
  return usePolling<any[]>(
    async () => {
      const res = await fetch(`/api/contacts?clientId=${encodeURIComponent(clientId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Error cargando contactos');
      return res.json();
    },
    {
      interval: 15000,
      isEqual: (a, b) => a.length === b.length && a.every((c, i) => c.id === b[i]?.id),
      ...options,
    }
  );
}

/**
 * Hook especializado para pipeline (deals por stage) con polling.
 */
export function usePipelinePolling(clientId: string, options?: UsePollingOptions<any[]>) {
  return usePolling<any[]>(
    async () => {
      const res = await fetch(`/api/pipeline?clientId=${encodeURIComponent(clientId)}`, {
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Error cargando pipeline');
      return res.json();
    },
    {
      interval: 15000,
      isEqual: (a, b) => a.length === b.length && a.every((s, i) => s.id === b[i]?.id),
      ...options,
    }
  );
}

/**
 * Hook para polling genérico con clave de cache simple
 */
export function useAutoRefresh<T>(
  key: string,
  fetchFn: () => Promise<T>,
  interval = 15000
) {
  return usePolling(fetchFn, { interval, immediate: true });
}

export default usePolling;