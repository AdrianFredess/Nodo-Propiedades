import { describe, expect, it } from 'vitest';
import { siguientePaso } from './siguientePaso';

describe('siguientePaso', () => {
  it('dice qué le falta contar', () => {
    const r = siguientePaso({ tipoOperacion: 'compra', zona: '', presupuesto: '' });
    expect(r.falta).toEqual(['la zona', 'el presupuesto']);
    expect(r.paso).toBe('Matías le está preguntando la zona y el presupuesto.');
    expect(r.aVos).toBe(false);
  });

  it('caliente o derivado: te toca a vos', () => {
    expect(siguientePaso({ tipoOperacion: 'compra', zona: 'Chacras', presupuesto: '150000', temperatura: 'caliente' })).toMatchObject({
      paso: 'Mandale horarios de visita o llamalo hoy.',
      aVos: true,
    });
  });

  it('por etapa', () => {
    expect(siguientePaso({ status: 'visita_agendada' }).paso).toMatch(/Confirmá la visita/);
    expect(siguientePaso({ status: 'visito' }).paso).toMatch(/qué le pareció/);
    expect(siguientePaso({ status: 'ganado' }).paso).toBe('');
  });

  it('con todo completo y tibio, sigue Matías', () => {
    const r = siguientePaso({ tipoOperacion: 'alquiler', zona: 'Capital', presupuesto: 'ARS 600.000', temperatura: 'tibio' });
    expect(r.falta).toEqual([]);
    expect(r.aVos).toBe(false);
  });
});
