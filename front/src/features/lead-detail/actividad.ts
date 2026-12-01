import type { Visita } from '../../shared/api/client';
import { CANAL_LABEL, TEMPERATURA_LABEL } from '../../shared/lib/labels';
import { parseDate } from '../../shared/lib/time';
import type { Lead } from '../../shared/types/lead';

export type ActividadTipo = 'inicio' | 'temperatura' | 'fichas' | 'visita' | 'visita_ok' | 'panel';

export interface Actividad {
  key: string;
  tipo: ActividadTipo;
  texto: string;
  fecha: Date | null;
}

const PROP_RE = /\bMZA-\d{3}\b/gi;

/**
 * Línea de tiempo armada con lo que ya está guardado (historial + agenda).
 * No inventa eventos: si no hay fecha, no se muestra hora.
 */
export function armarActividad(lead: Lead, visitas: Visita[] = []): Actividad[] {
  const out: Actividad[] = [];
  const hist = lead.historial;
  if (hist.length > 0) {
    out.push({
      key: 'inicio',
      tipo: 'inicio',
      texto: `Primera consulta por ${CANAL_LABEL[lead.canalOrigen]}`,
      fecha: parseDate(hist[0].fecha),
    });
  }
  let tempPrev: string | undefined;
  const fichasVistas = new Set<string>();
  let ofrecioVisita = false;
  hist.forEach((h, i) => {
    const fecha = parseDate(h.fecha);
    if (h.temperatura && h.temperatura !== tempPrev) {
      if (tempPrev !== undefined || h.temperatura !== 'frio') {
        out.push({
          key: `t-${i}`,
          tipo: 'temperatura',
          texto: `Matías lo marcó como ${TEMPERATURA_LABEL[h.temperatura]}`,
          fecha,
        });
      }
      tempPrev = h.temperatura;
    }
    const ids = (h.respuestaBot.match(PROP_RE) ?? []).map((x) => x.toUpperCase());
    const nuevas = ids.filter((id) => !fichasVistas.has(id));
    nuevas.forEach((id) => fichasVistas.add(id));
    if (nuevas.length) {
      out.push({
        key: `f-${i}`,
        tipo: 'fichas',
        texto: `Recibió ${nuevas.length === 1 ? 'la ficha' : 'las fichas'} ${nuevas.join(', ')}`,
        fecha,
      });
    }
    if (!ofrecioVisita && /cita-form|eleg[ií] (el )?(d[ií]a|horario)|link para (agendar|elegir)/i.test(h.respuestaBot)) {
      ofrecioVisita = true;
      out.push({ key: `v-${i}`, tipo: 'visita', texto: 'Le ofrecieron elegir horario de visita', fecha });
    }
  });
  for (const v of visitas) {
    if (!lead.chatId || v.chatId !== lead.chatId || v.estado === 'libre') continue;
    const fecha = parseDate(`${v.fecha} ${v.hora || '00:00'}`);
    const cuando = fecha
      ? fecha.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' }) + ` a las ${v.hora}`
      : `${v.fecha} ${v.hora}`;
    out.push({
      key: `a-${v.slotId}`,
      tipo: v.estado === 'confirmado' ? 'visita_ok' : 'visita',
      texto:
        v.estado === 'confirmado'
          ? `Visita confirmada para el ${cuando}`
          : `Pidió visita para el ${cuando}`,
      // El evento se ordena por la fecha de la visita (futura) al final.
      fecha,
    });
  }
  return out.sort((a, b) => (b.fecha?.getTime() ?? 0) - (a.fecha?.getTime() ?? 0));
}
