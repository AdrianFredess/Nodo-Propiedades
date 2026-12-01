import type { Lead } from '../../shared/types/lead';

const DIA_MS = 24 * 60 * 60 * 1000;
const CINCO_DIAS_MS = 5 * DIA_MS;
const DOS_DIAS_MS = 2 * DIA_MS;

export interface HoyGrupos {
  /** Calientes que esperan a una persona (Matías ya los derivó). */
  calientes: Lead[];
  /** Tibios quietos hace más de 2 días o seguimientos vencidos. */
  seguimientos: Lead[];
  /** Derivados por Matías que todavía no son calientes. */
  derivaciones: Lead[];
}

function ts(lead: Lead): number {
  const t = new Date(lead.ultimaActualizacion).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function cerrado(lead: Lead): boolean {
  const s = String(lead.status || '').toLowerCase();
  return s === 'cerrado' || s === 'perdido' || s === 'ganado' || s === 'cerrado_sin_respuesta';
}

export function armarHoy(leads: Lead[], now: Date): HoyGrupos {
  const calientes: Lead[] = [];
  const seguimientos: Lead[] = [];
  const derivaciones: Lead[] = [];
  const ahora = now.getTime();
  for (const lead of leads) {
    if (cerrado(lead)) continue;
    if (lead.temperatura === 'caliente') {
      calientes.push(lead);
      continue;
    }
    if (lead.handoff || lead.botPaused) {
      derivaciones.push(lead);
      continue;
    }
    const t = ts(lead);
    const quieto = t > 0 && ahora - t;
    const vencido =
      (lead.estadoSeguimiento === 'ninguno' || lead.estadoSeguimiento === 'enviado_1') &&
      typeof quieto === 'number' &&
      quieto > CINCO_DIAS_MS;
    const tibioQuieto =
      lead.temperatura === 'tibio' && typeof quieto === 'number' && quieto > DOS_DIAS_MS;
    if (vencido || tibioQuieto) seguimientos.push(lead);
  }
  const recientes = (a: Lead, b: Lead) => ts(b) - ts(a);
  calientes.sort(recientes);
  derivaciones.sort(recientes);
  seguimientos.sort((a, b) => ts(a) - ts(b));
  return { calientes, seguimientos, derivaciones };
}

export function hoyVacio(grupos: HoyGrupos, visitas: number): boolean {
  return (
    visitas === 0 &&
    grupos.calientes.length === 0 &&
    grupos.seguimientos.length === 0 &&
    grupos.derivaciones.length === 0
  );
}

export interface HoyNumeros {
  consultas24h: number;
  respuestas24h: number;
  fueraDeHorario24h: number;
  calientesAbiertos: number;
}

/** Fuera de horario: antes de las 9, después de las 18 o domingo (hora local). */
export function esFueraDeHorario(d: Date): boolean {
  const h = d.getHours();
  return d.getDay() === 0 || h < 9 || h >= 18;
}

export function contarHoy(leads: Lead[], now: Date): HoyNumeros {
  const desde = now.getTime() - DIA_MS;
  let consultas24h = 0;
  let respuestas24h = 0;
  let fueraDeHorario24h = 0;
  let calientesAbiertos = 0;
  for (const lead of leads) {
    if (lead.temperatura === 'caliente' && !cerrado(lead)) calientesAbiertos += 1;
    let tuvoMensaje = false;
    for (const h of lead.historial) {
      const d = new Date(h.fecha);
      if (Number.isNaN(d.getTime()) || d.getTime() < desde) continue;
      if (h.mensajeCliente.trim()) {
        tuvoMensaje = true;
        if (h.respuestaBot.trim()) {
          respuestas24h += 1;
          if (esFueraDeHorario(d)) fueraDeHorario24h += 1;
        }
      }
    }
    if (tuvoMensaje) consultas24h += 1;
  }
  return { consultas24h, respuestas24h, fueraDeHorario24h, calientesAbiertos };
}

export function saludo(now: Date): string {
  const h = now.getHours();
  if (h < 13) return 'Buen día';
  if (h < 20) return 'Buenas tardes';
  return 'Buenas noches';
}
