/** Resumen de ficha de lead (Fase 7.5) — sin IA. */

function formatUsd(n: number): string {
  return (
    'USD ' +
    new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(n)
  );
}

/**
 * Presupuesto legible. Entiende "USD 150.000", "150 mil", "150k", "150000".
 * Si es en pesos (ARS, $) o no se puede leer, devuelve el texto tal cual:
 * nunca convierte un monto en pesos a dólares.
 */
export function formatPresupuesto(raw: unknown): string {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const lower = text.toLowerCase();
  if (/\bars\b|pesos|\$(?!\s*usd)|\/mes/.test(lower) && !/usd|u\$s|d[oó]lar/.test(lower)) {
    return text;
  }
  const m = lower.match(/(\d[\d.,]*)\s*(mil|k|m\b|millones?)?/);
  if (!m) return text;
  let digits = m[1];
  // "150.000" / "150,000" = miles; "1,5" / "1.5" con sufijo = decimal.
  if (m[2] && /^[\d]+[.,]\d{1,2}$/.test(digits)) {
    digits = digits.replace(',', '.');
  } else {
    digits = digits.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.');
  }
  let n = Number(digits);
  if (!Number.isFinite(n) || n <= 0) return text;
  if (m[2] === 'mil' || m[2] === 'k') n *= 1000;
  else if (m[2] && m[2].startsWith('m')) n *= 1_000_000;
  return formatUsd(n);
}

export function buildLeadResumenLine(input: {
  operacion?: string;
  tipo?: string;
  zona?: string;
  presupuesto?: string | number;
  urgencia?: string;
}): string {
  const operacion = String(input.operacion || '')
    .trim()
    .toLowerCase();
  const tipo = String(input.tipo || '').trim();
  const zona = String(input.zona || '').trim();
  const urgencia = String(input.urgencia || '').trim();
  const presupuesto = formatPresupuesto(input.presupuesto);

  const parts: string[] = [];
  if (operacion || tipo || zona) {
    let verb = 'Quiere';
    if (operacion.includes('alquil')) verb = 'Quiere alquilar';
    else if (operacion.includes('venta') || operacion.includes('compr'))
      verb = 'Quiere comprar';
    const mid = [tipo, zona ? 'en ' + zona : ''].filter(Boolean).join(' ');
    if (mid) parts.push(verb + ' ' + mid + '.');
    else if (verb !== 'Quiere') parts.push(verb + '.');
  }
  if (presupuesto) parts.push('Hasta ' + presupuesto + '.');
  if (urgencia) parts.push(urgencia.endsWith('.') ? urgencia : urgencia + '.');

  if (!parts.length) return 'Todavía no contó qué busca.';
  return parts.join(' ');
}
