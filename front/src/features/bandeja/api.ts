import { config, panelHeaders } from '../../shared/api/client';
import { mapConversacion, ordenar, type Conversacion } from './model';

export interface BandejaPayload {
  conversaciones: Conversacion[];
  warning?: string;
}

export async function fetchBandeja(): Promise<BandejaPayload> {
  const r = await fetch(config.bandejaUrl, { headers: panelHeaders() });
  if (!r.ok) throw new Error(r.status === 401 ? 'sin_permiso' : `http_${r.status}`);
  const data = (await r.json()) as { conversaciones?: unknown[]; warning?: string };
  const conversaciones = (data.conversaciones ?? []).flatMap((c) => {
    const m = mapConversacion(c);
    return m ? [m] : [];
  });
  return { conversaciones: ordenar(conversaciones), warning: data.warning };
}

export type ErrorAccion = 'no_salio' | 'chat_no_encontrado' | 'sin_conexion' | 'error';

export const MENSAJE_ERROR_ACCION: Record<ErrorAccion, string> = {
  no_salio: 'El mensaje no salió. Revisá que el canal esté conectado y probá de nuevo.',
  chat_no_encontrado: 'No encontramos este chat en la planilla. Actualizá la bandeja.',
  sin_conexion: 'Sin conexión con el sistema. Revisá que n8n esté prendido.',
  error: 'No se pudo hacer. Probá de nuevo en un rato.',
};

type Resultado = { ok: true; ia: 'activa' | 'pausada'; ts: string } | { ok: false; error: ErrorAccion };

async function accion(body: Record<string, unknown>): Promise<Resultado> {
  let r: Response;
  try {
    r = await fetch(config.bandejaAccionUrl, {
      method: 'POST',
      headers: panelHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: 'sin_conexion' };
  }
  const data = (await r.json().catch(() => ({}))) as { ok?: boolean; ia?: string; ts?: string; error?: string };
  if (r.ok && data.ok) return { ok: true, ia: data.ia === 'pausada' ? 'pausada' : 'activa', ts: data.ts || new Date().toISOString() };
  const conocido: ErrorAccion[] = ['no_salio', 'chat_no_encontrado'];
  return { ok: false, error: conocido.includes(data.error as ErrorAccion) ? (data.error as ErrorAccion) : 'error' };
}

export function cambiarIa(chatId: string, activa: boolean) {
  return accion({ accion: 'ia', chat_id: chatId, activa });
}

export function enviarMensaje(chatId: string, texto: string) {
  return accion({ accion: 'enviar', chat_id: chatId, texto });
}
