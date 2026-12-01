import { describe, expect, it } from 'vitest';
import { etapaLabel, normalizeEtapa, seguimientoParaEtapa } from './etapas';

describe('etapas', () => {
  it('normaliza los status viejos', () => {
    expect(normalizeEtapa('cerrado')).toBe('perdido');
    expect(normalizeEtapa('')).toBe('abierto');
    expect(normalizeEtapa('Visita_Agendada')).toBe('visita_agendada');
  });
  it('etiqueta en castellano', () => {
    expect(etapaLabel('ganado')).toBe('Cerró');
  });
  it('corta recordatorios cuando una persona toma el cliente', () => {
    expect(seguimientoParaEtapa('visito')).toBe('respondido');
    expect(seguimientoParaEtapa('perdido')).toBe('cerrado');
    expect(seguimientoParaEtapa('abierto')).toBeUndefined();
  });
});
