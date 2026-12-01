import { describe, expect, it } from 'vitest';
import { buildLeadResumenLine, formatPresupuesto } from './leadResumen';

describe('formatPresupuesto', () => {
  it('lee miles con punto', () => {
    expect(formatPresupuesto('USD 150.000')).toBe('USD 150.000');
    expect(formatPresupuesto('150000')).toBe('USD 150.000');
  });
  it('lee "mil" y "k"', () => {
    expect(formatPresupuesto('150 mil')).toBe('USD 150.000');
    expect(formatPresupuesto('90k')).toBe('USD 90.000');
  });
  it('no pasa pesos a dólares', () => {
    expect(formatPresupuesto('ARS 650.000/mes')).toBe('ARS 650.000/mes');
    expect(formatPresupuesto('$ 400.000')).toBe('$ 400.000');
  });
  it('texto sin número queda igual', () => {
    expect(formatPresupuesto('a definir')).toBe('a definir');
  });
});

describe('buildLeadResumenLine', () => {
  it('arma la frase de Martín', () => {
    expect(
      buildLeadResumenLine({ operacion: 'compra', tipo: 'casa', zona: 'Chacras de Coria', presupuesto: 'USD 150.000' }),
    ).toBe('Quiere comprar casa en Chacras de Coria. Hasta USD 150.000.');
  });
  it('sin datos', () => {
    expect(buildLeadResumenLine({})).toBe('Todavía no contó qué busca.');
  });
});
