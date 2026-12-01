/** Etapas comerciales del cliente (columna `status` de Leads_Bot). */
export type Etapa =
  | 'abierto'
  | 'visita_agendada'
  | 'visito'
  | 'negociando'
  | 'ganado'
  | 'perdido';

export const ETAPAS: { id: Etapa; label: string }[] = [
  { id: 'abierto', label: 'En conversación' },
  { id: 'visita_agendada', label: 'Visita agendada' },
  { id: 'visito', label: 'Visitó' },
  { id: 'negociando', label: 'Negociando' },
  { id: 'ganado', label: 'Cerró' },
  { id: 'perdido', label: 'Perdido' },
];

export function normalizeEtapa(status: string | undefined): Etapa {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'cerrado' || s === 'cerrado_sin_respuesta') return 'perdido';
  const hit = ETAPAS.find((e) => e.id === s);
  return hit ? hit.id : 'abierto';
}

export function etapaLabel(status: string | undefined): string {
  const e = normalizeEtapa(status);
  return ETAPAS.find((x) => x.id === e)?.label ?? 'En conversación';
}

/** Con una persona a cargo, Matías deja de mandar recordatorios automáticos. */
export function seguimientoParaEtapa(e: Etapa): 'respondido' | 'cerrado' | undefined {
  if (e === 'ganado' || e === 'perdido') return 'cerrado';
  if (e === 'abierto') return undefined;
  return 'respondido';
}
