import { describe, expect, it } from 'vitest';
import type { Lead } from '../../shared/types/lead';
import { armarActividad } from './actividad';

const base: Lead = {
  id: 'telegram:1', chatId: '1', nombre: 'Martín', zona: '', presupuesto: '', canalOrigen: 'telegram',
  temperatura: 'caliente', leadCompleto: true, estadoSeguimiento: 'ninguno', status: 'abierto',
  tipoOperacion: '', ultimaActualizacion: '', lastMessage: '', historial: [],
};

describe('armarActividad', () => {
  it('arma inicio, temperatura, fichas y visita sin duplicar', () => {
    const lead: Lead = {
      ...base,
      historial: [
        { id: 'a', fecha: '2026-12-01T10:00:00Z', mensajeCliente: 'hola', respuestaBot: 'Hola!', temperatura: 'frio' },
        { id: 'b', fecha: '2026-12-01T10:01:00Z', mensajeCliente: 'casa', respuestaBot: 'Te paso MZA-031 y MZA-032', temperatura: 'caliente' },
        { id: 'c', fecha: '2026-12-01T10:02:00Z', mensajeCliente: 'ok', respuestaBot: 'MZA-031 de nuevo. Elegí el horario acá: https://x/webhook/cita-form', temperatura: 'caliente' },
      ],
    };
    const a = armarActividad(lead, [
      { slotId: 's', fecha: '2026-12-03', hora: '16:00', estado: 'a_confirmar', chatId: '1', nombre: 'Martín', telefono: '', propiedad: '', comentario: '', canal: '' },
    ]);
    const textos = a.map((x) => x.texto);
    expect(textos).toContain('Primera consulta por Telegram');
    expect(textos).toContain('Matías lo marcó como Caliente');
    expect(textos.filter((t) => t.startsWith('Recibió'))).toEqual(['Recibió las fichas MZA-031, MZA-032']);
    expect(textos).toContain('Le ofrecieron elegir horario de visita');
    expect(textos.some((t) => t.startsWith('Pidió visita para el'))).toBe(true);
    expect(a[0].texto.startsWith('Pidió visita')).toBe(true);
  });
  it('sin historial no inventa nada', () => {
    expect(armarActividad(base)).toEqual([]);
  });
});
