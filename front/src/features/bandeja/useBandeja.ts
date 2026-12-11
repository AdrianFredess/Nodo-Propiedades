import { useCallback, useEffect, useRef, useState } from 'react';
import { config } from '../../shared/api/client';
import type { RealtimeEvent, RealtimeStatus } from '../../shared/hooks/useRealtime';
import type { CanalOrigen, Temperatura } from '../../shared/types/lead';
import { cambiarIa, enviarMensaje, fetchBandeja, MENSAJE_ERROR_ACCION } from './api';
import { agregarMensaje, mapConversacion, ordenar, teToca, unir, type Conversacion, type MensajeBandeja } from './model';

const POLL_MS = 20_000;
const POLL_WS_MS = 60_000;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

/** El bot manda la memoria entera del chat en cada mensaje: alcanza para dibujarlo igual que la planilla. */
function mensajesDeHistorial(raw: unknown): MensajeBandeja[] | null {
  let arr: unknown;
  try {
    arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (!Array.isArray(arr) || !arr.length) return null;
  const conv = mapConversacion({
    chatId: 'x',
    mensajes: arr.map((m, i) => {
      const x = asRecord(m);
      return {
        id: String(i),
        autor: x.role === 'user' ? 'cliente' : x.autor === 'asesor' ? 'asesor' : 'ia',
        texto: x.content,
        ts: x.ts,
        fichas: Array.isArray(x.fichas) ? x.fichas.length : 0,
      };
    }),
  });
  return conv ? conv.mensajes : null;
}

export interface Bandeja {
  conversaciones: Conversacion[];
  loading: boolean;
  error: string | null;
  warning: string | null;
  pendientes: number;
  refresh: () => Promise<void>;
  setIa: (chatId: string, activa: boolean) => Promise<string | null>;
  enviar: (chatId: string, texto: string) => Promise<string | null>;
  handleEvent: (event: RealtimeEvent) => void;
}

export function useBandeja(realtimeStatus: RealtimeStatus): Bandeja {
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const actual = useRef<Conversacion[]>([]);
  useEffect(() => {
    actual.current = conversaciones;
  }, [conversaciones]);
  const timer = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      if (config.useMock) return;
      const data = await fetchBandeja();
      setConversaciones(unir(data.conversaciones, actual.current));
      setWarning(data.warning ?? null);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error && e.message === 'sin_permiso'
          ? 'El panel no tiene permiso para leer los chats. Revisá VITE_PANEL_API_TOKEN.'
          : 'No se pudieron cargar los chats. Revisá que n8n esté prendido.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const refrescarPronto = useCallback(
    (ms = 2500) => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void refresh(), ms);
    },
    [refresh],
  );

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, realtimeStatus === 'open' ? POLL_WS_MS : POLL_MS);
    return () => window.clearInterval(id);
  }, [refresh, realtimeStatus]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const setIa = useCallback(async (chatId: string, activa: boolean) => {
    const antes = actual.current.find((c) => c.chatId === chatId);
    const marcar = (ia: 'activa' | 'pausada', motivo: Conversacion['motivo']) =>
      setConversaciones((prev) => prev.map((c) => (c.chatId === chatId ? { ...c, ia, motivo } : c)));
    marcar(activa ? 'activa' : 'pausada', activa ? 'manual' : 'pausada');
    const r = await cambiarIa(chatId, activa);
    if (!r.ok) {
      if (antes) marcar(antes.ia, antes.motivo);
      return MENSAJE_ERROR_ACCION[r.error];
    }
    return null;
  }, []);

  const enviar = useCallback(async (chatId: string, texto: string) => {
    const ts = new Date().toISOString();
    setConversaciones((prev) => agregarMensaje(prev, chatId, { autor: 'asesor', texto, ts, pendiente: true }));
    const r = await enviarMensaje(chatId, texto);
    if (!r.ok) {
      setConversaciones((prev) =>
        prev.map((c) =>
          c.chatId === chatId ? { ...c, mensajes: c.mensajes.filter((m) => !(m.pendiente && m.ts === ts)) } : c,
        ),
      );
      return MENSAJE_ERROR_ACCION[r.error];
    }
    setConversaciones((prev) =>
      prev.map((c) =>
        c.chatId === chatId
          ? {
              ...c,
              ia: 'pausada',
              motivo: 'pausada',
              mensajes: c.mensajes.map((m) => (m.pendiente && m.ts === ts ? { ...m, enviado: true } : m)),
            }
          : c,
      ),
    );
    refrescarPronto(4000);
    return null;
  }, [refrescarPronto]);

  const handleEvent = useCallback(
    (event: RealtimeEvent) => {
      const p = asRecord(event.payload);
      const chatId = String(p.chatId ?? p.chat_id ?? '').trim();
      if (!chatId) return;
      if (event.type === 'chat.message') {
        if (p.source === 'bandeja') return; // lo mandamos nosotros: ya está en pantalla
        const ts = typeof event.at === 'string' ? event.at : new Date().toISOString();
        const desdeHistorial = mensajesDeHistorial(p.historial_json ?? p.historialJson);
        setConversaciones((prev) => {
          const existe = prev.find((c) => c.chatId === chatId);
          const pausado = typeof p.botPaused === 'boolean' ? p.botPaused : undefined;
          if (desdeHistorial) {
            const nuevo: Conversacion = {
              chatId,
              leadId: existe?.leadId ?? `${String(p.canal || p.source || 'telegram') === 'whatsapp' ? 'whatsapp' : 'telegram'}:${chatId}`,
              canal: existe?.canal ?? ((String(p.source) === 'whatsapp' ? 'whatsapp' : 'telegram') as CanalOrigen),
              nombre: String(p.nombre || existe?.nombre || ''),
              temperatura: (String(p.temperatura || existe?.temperatura || 'frio') as Temperatura) || 'frio',
              ia: pausado === undefined ? existe?.ia ?? 'activa' : pausado ? 'pausada' : 'activa',
              motivo: pausado ? (existe?.motivo === 'caliente' ? 'caliente' : 'pausada') : existe?.motivo ?? 'normal',
              ultimaActividad: desdeHistorial[desdeHistorial.length - 1]?.ts || ts,
              mensajes: desdeHistorial,
            };
            return ordenar([nuevo, ...prev.filter((c) => c.chatId !== chatId)]);
          }
          let out = prev;
          const cliente = String(p.mensajeCliente ?? '').trim();
          const bot = String(p.respuestaBot ?? '').trim();
          const text = String(p.text ?? '').trim();
          if (cliente) out = agregarMensaje(out, chatId, { autor: 'cliente', texto: cliente, ts, pendiente: true });
          if (bot) out = agregarMensaje(out, chatId, { autor: 'ia', texto: bot, ts, pendiente: true });
          if (!cliente && !bot && text) {
            const side = String(p.side ?? '').toLowerCase();
            const autor = side === 'client' || side === 'cliente' || side === 'user' ? 'cliente' : side === 'asesor' ? 'asesor' : 'ia';
            out = agregarMensaje(out, chatId, { autor, texto: text, ts, pendiente: true });
          }
          return out;
        });
        refrescarPronto();
        return;
      }
      if (event.type === 'lead.updated' && typeof p.botPaused === 'boolean') {
        const pausado = p.botPaused;
        setConversaciones((prev) =>
          prev.map((c) =>
            c.chatId === chatId
              ? { ...c, ia: pausado ? 'pausada' : 'activa', motivo: pausado ? 'pausada' : p.iaModo === 'activa' ? 'manual' : c.motivo }
              : c,
          ),
        );
      }
    },
    [refrescarPronto],
  );

  const pendientes = conversaciones.filter(teToca).length;

  return { conversaciones, loading, error, warning, pendientes, refresh, setIa, enviar, handleEvent };
}
