import type { CanalOrigen, Temperatura } from '../../shared/types/lead';

/** Quién escribió: el cliente, Matías (la IA) o una persona del equipo desde el panel. */
export type Autor = 'cliente' | 'ia' | 'asesor';

export interface MensajeBandeja {
  id: string;
  autor: Autor;
  texto: string;
  ts: string;
  /** Cuántas fichas de propiedades mandó la IA con ese mensaje. */
  fichas?: number;
  /** Mandado desde acá y todavía no confirmado por la planilla. */
  pendiente?: boolean;
  /** Ya salió (el servidor respondió bien), aunque la planilla todavía no lo traiga. */
  enviado?: boolean;
}

export type EstadoIa = 'activa' | 'pausada';
/** Por qué está así: normal, activada a mano, pausada a mano o por un cliente caliente. */
export type MotivoIa = 'normal' | 'manual' | 'pausada' | 'caliente';

export interface Conversacion {
  chatId: string;
  leadId: string;
  canal: CanalOrigen;
  nombre: string;
  temperatura: Temperatura;
  ia: EstadoIa;
  motivo: MotivoIa;
  ultimaActividad: string;
  mensajes: MensajeBandeja[];
}

export type FiltroBandeja = 'todas' | 'te_toca' | 'con_ia';

/** Cuánto se respeta lo que llegó en vivo frente a una lectura de la planilla que no lo trae. */
const VIVO_MS = 2 * 60_000;

const CANALES: CanalOrigen[] = ['telegram', 'whatsapp', 'messenger'];
const TEMPS: Temperatura[] = ['frio', 'tibio', 'caliente'];
const MOTIVOS: MotivoIa[] = ['normal', 'manual', 'pausada', 'caliente'];

function str(v: unknown): string {
  return v == null ? '' : String(v);
}

export function mapConversacion(raw: unknown): Conversacion | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const chatId = str(r.chatId).trim();
  if (!chatId) return null;
  const canal = CANALES.includes(r.canal as CanalOrigen) ? (r.canal as CanalOrigen) : 'telegram';
  const mensajes: MensajeBandeja[] = Array.isArray(r.mensajes)
    ? r.mensajes.flatMap((m, i): MensajeBandeja[] => {
        if (!m || typeof m !== 'object') return [];
        const x = m as Record<string, unknown>;
        const texto = str(x.texto).trim();
        if (!texto) return [];
        const autor: Autor = x.autor === 'cliente' || x.autor === 'asesor' ? x.autor : 'ia';
        const fichas = Number(x.fichas) > 0 ? Number(x.fichas) : undefined;
        return [{ id: str(x.id) || String(i), autor, texto, ts: str(x.ts), ...(fichas ? { fichas } : {}) }];
      })
    : [];
  return {
    chatId,
    leadId: str(r.leadId) || `${canal}:${chatId}`,
    canal,
    nombre: str(r.nombre).trim(),
    temperatura: TEMPS.includes(r.temperatura as Temperatura) ? (r.temperatura as Temperatura) : 'frio',
    ia: r.ia === 'pausada' ? 'pausada' : 'activa',
    motivo: MOTIVOS.includes(r.motivo as MotivoIa) ? (r.motivo as MotivoIa) : 'normal',
    ultimaActividad: str(r.ultimaActividad),
    mensajes,
  };
}

export function ultimoMensaje(c: Conversacion): MensajeBandeja | undefined {
  return c.mensajes[c.mensajes.length - 1];
}

/** Te toca a vos: la IA no está respondiendo y lo último lo escribió el cliente. */
export function teToca(c: Conversacion): boolean {
  return c.ia === 'pausada' && ultimoMensaje(c)?.autor === 'cliente';
}

export function filtrar(lista: Conversacion[], filtro: FiltroBandeja, busqueda: string): Conversacion[] {
  const q = busqueda
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  return lista.filter((c) => {
    if (filtro === 'te_toca' && c.ia !== 'pausada') return false;
    if (filtro === 'con_ia' && c.ia !== 'activa') return false;
    if (!q) return true;
    const hay = [c.nombre, c.chatId, ...c.mensajes.slice(-6).map((m) => m.texto)]
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '');
    return hay.includes(q);
  });
}

function tsNum(v: string): number {
  const t = Date.parse(v);
  return Number.isNaN(t) ? 0 : t;
}

export function ordenar(lista: Conversacion[]): Conversacion[] {
  return [...lista].sort((a, b) => tsNum(b.ultimaActividad) - tsNum(a.ultimaActividad));
}

/**
 * Junta lo que trae el servidor con lo que el panel ya mostró y la planilla todavía no tiene
 * (mensajes mandados desde acá o que llegaron en vivo). Un mensaje local se descarta cuando el
 * servidor ya trae uno igual (mismo autor y texto) en los últimos minutos.
 */
export function unir(servidor: Conversacion[], local: Conversacion[], ahora = Date.now()): Conversacion[] {
  const porChat = new Map(local.map((c) => [c.chatId, c]));
  const enServidor = new Set(servidor.map((c) => c.chatId));
  const reciente = (c: Conversacion) => ahora - tsNum(c.ultimaActividad) < VIVO_MS;
  const out = servidor.map((s) => {
    const l = porChat.get(s.chatId);
    if (!l) return s;
    // Lo que llegó en vivo y la planilla todavía no trae (lectura justo antes de que escriba).
    if (reciente(l) && l.mensajes.length > s.mensajes.length && tsNum(l.ultimaActividad) >= tsNum(s.ultimaActividad)) {
      return { ...s, mensajes: l.mensajes, ultimaActividad: l.ultimaActividad, ia: l.ia, motivo: l.motivo };
    }
    // La planilla a veces devuelve la fila a mitad de una escritura: no borrar lo que ya se veía.
    if (!s.mensajes.length && l.mensajes.length) return { ...s, mensajes: l.mensajes, ultimaActividad: l.ultimaActividad };
    const extra = l.mensajes.filter((m) => {
      if (!m.pendiente) return false;
      if (ahora - tsNum(m.ts) > 10 * 60_000) return false;
      return !s.mensajes.some(
        (x) => x.autor === m.autor && x.texto.trim() === m.texto.trim() && Math.abs(tsNum(x.ts) - tsNum(m.ts)) < 5 * 60_000,
      );
    });
    if (!extra.length) return s;
    const mensajes = [...s.mensajes, ...extra];
    const ultima = mensajes[mensajes.length - 1]?.ts || s.ultimaActividad;
    return { ...s, mensajes, ultimaActividad: tsNum(ultima) > tsNum(s.ultimaActividad) ? ultima : s.ultimaActividad };
  });
  // Chats que llegaron en vivo y la planilla todavía no trae.
  for (const l of local) if (!enServidor.has(l.chatId) && reciente(l)) out.push(l);
  return ordenar(out);
}

/** Suma un mensaje en vivo (o mandado desde acá) a su chat. Si el chat no está, no inventa uno. */
export function agregarMensaje(
  lista: Conversacion[],
  chatId: string,
  m: Omit<MensajeBandeja, 'id'> & { id?: string },
): Conversacion[] {
  let tocado = false;
  const out = lista.map((c) => {
    if (c.chatId !== chatId) return c;
    const ultimo = ultimoMensaje(c);
    if (ultimo && ultimo.autor === m.autor && ultimo.texto.trim() === m.texto.trim()) return c;
    tocado = true;
    const id = m.id || `local-${Date.now()}-${c.mensajes.length}`;
    return { ...c, mensajes: [...c.mensajes, { ...m, id }], ultimaActividad: m.ts || c.ultimaActividad };
  });
  return tocado ? ordenar(out) : lista;
}

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return (partes[0][0] + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase();
}
