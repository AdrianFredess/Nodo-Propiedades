/**
 * "Siguiente paso" de un cliente, sin IA (idea de NODO OMNICRM 74b D8: que quien toma la
 * charla entienda todo en un segundo). Sale de lo que ya está en la planilla.
 */
import { normalizeEtapa } from './etapas';

export interface SiguientePasoInput {
  status?: string;
  tipoOperacion?: string;
  zona?: string;
  presupuesto?: string;
  temperatura?: string;
  botPaused?: boolean;
  handoff?: boolean;
}

export interface SiguientePaso {
  /** Datos que todavía no contó, en palabras. */
  falta: string[];
  /** Qué hacer ahora, en una frase. Vacío si no hay nada que hacer. */
  paso: string;
  /** true si le toca a una persona (no a Matías). */
  aVos: boolean;
}

function lista(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return items.slice(0, -1).join(', ') + ' y ' + items[items.length - 1];
}

export function siguientePaso(l: SiguientePasoInput): SiguientePaso {
  const falta: string[] = [];
  if (!String(l.tipoOperacion || '').trim()) falta.push('si compra o alquila');
  if (!String(l.zona || '').trim()) falta.push('la zona');
  if (!String(l.presupuesto || '').trim()) falta.push('el presupuesto');

  const etapa = normalizeEtapa(l.status);
  if (etapa === 'ganado' || etapa === 'perdido') return { falta, paso: '', aVos: false };
  if (etapa === 'visita_agendada') return { falta, paso: 'Confirmá la visita en Agenda y llevá la ficha impresa.', aVos: true };
  if (etapa === 'visito') return { falta, paso: 'Preguntale qué le pareció la visita y si quiere ver otra.', aVos: true };
  if (etapa === 'negociando') return { falta, paso: 'Seguí la negociación: la respuesta la tenés que dar vos.', aVos: true };

  const caliente = String(l.temperatura || '').toLowerCase() === 'caliente';
  if (l.botPaused || l.handoff || caliente) {
    return { falta, paso: 'Mandale horarios de visita o llamalo hoy.', aVos: true };
  }
  if (falta.length) {
    return { falta, paso: 'Matías le está preguntando ' + lista(falta) + '.', aVos: false };
  }
  return { falta, paso: 'Matías le mandó opciones. Si no contesta, le escribe solo en unos días.', aVos: false };
}
