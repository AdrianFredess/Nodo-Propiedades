import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAgenda, type Visita } from '../../shared/api/client';
import { parseDate } from '../../shared/lib/time';

const POLL_MS = 60_000;

/** Fecha + hora del turno como Date local (o null si la fila está rota). */
export function visitaDate(v: Visita): Date | null {
  return parseDate(`${v.fecha} ${v.hora || '00:00'}`);
}

export function useAgenda(refreshKey = 0) {
  const [visitas, setVisitas] = useState<Visita[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    try {
      const res = await fetchAgenda();
      if (!mounted.current) return;
      if (res.ok) {
        setVisitas(res.visitas);
        setError(null);
      } else {
        setError('No se pudo leer la agenda. Probá de nuevo en un rato.');
      }
    } catch {
      if (mounted.current) setError('No se pudo leer la agenda. Probá de nuevo en un rato.');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const t = window.setInterval(() => void refresh(), POLL_MS);
    return () => {
      mounted.current = false;
      window.clearInterval(t);
    };
  }, [refresh, refreshKey]);

  const patchLocal = useCallback((slotId: string, patch: Partial<Visita>) => {
    setVisitas((prev) => prev.map((v) => (v.slotId === slotId ? { ...v, ...patch } : v)));
  }, []);

  return { visitas, loading, error, refresh, patchLocal };
}

/** Turnos pedidos o confirmados desde ahora, en orden. */
export function proximasVisitas(visitas: Visita[], now: Date, limit = 6): Visita[] {
  return visitas
    .filter((v) => v.estado !== 'libre')
    .map((v) => ({ v, d: visitaDate(v) }))
    .filter((x): x is { v: Visita; d: Date } => x.d !== null && x.d.getTime() >= now.getTime() - 60 * 60 * 1000)
    .sort((a, b) => a.d.getTime() - b.d.getTime())
    .slice(0, limit)
    .map((x) => x.v);
}
