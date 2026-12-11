import { describe, expect, it } from 'vitest';
import { agregarMensaje, filtrar, iniciales, mapConversacion, teToca, unir, type Conversacion } from './model';

const base = (over: Partial<Conversacion> = {}): Conversacion => ({
  chatId: '1001',
  leadId: 'telegram:1001',
  canal: 'telegram',
  nombre: 'Lucía Gómez',
  temperatura: 'tibio',
  ia: 'activa',
  motivo: 'normal',
  ultimaActividad: '2026-12-11T10:00:00Z',
  mensajes: [{ id: '0', autor: 'cliente', texto: 'Busco depto en Godoy Cruz', ts: '2026-12-11T10:00:00Z' }],
  ...over,
});

describe('bandeja', () => {
  it('mapea lo que manda n8n y descarta basura', () => {
    const c = mapConversacion({ chatId: '5', canal: 'raro', ia: 'pausada', motivo: 'caliente', temperatura: 'caliente', mensajes: [{ autor: 'asesor', texto: 'Hola' }, { texto: '' }, null] });
    expect(c?.canal).toBe('telegram');
    expect(c?.leadId).toBe('telegram:5');
    expect(c?.mensajes).toHaveLength(1);
    expect(c?.mensajes[0].autor).toBe('asesor');
    expect(mapConversacion({ chatId: '' })).toBeNull();
  });

  it('te toca: IA pausada y lo último es del cliente', () => {
    expect(teToca(base({ ia: 'pausada' }))).toBe(true);
    expect(teToca(base())).toBe(false);
    expect(teToca(base({ ia: 'pausada', mensajes: [{ id: '0', autor: 'asesor', texto: 'ok', ts: '' }] }))).toBe(false);
  });

  it('filtra por estado y busca sin acentos', () => {
    const lista = [base(), base({ chatId: '2', nombre: 'Martín', ia: 'pausada' })];
    expect(filtrar(lista, 'te_toca', '')).toHaveLength(1);
    expect(filtrar(lista, 'con_ia', '')).toHaveLength(1);
    expect(filtrar(lista, 'todas', 'martin')).toHaveLength(1);
    expect(filtrar(lista, 'todas', 'GODOY')).toHaveLength(2);
  });

  it('mantiene lo mandado desde acá hasta que la planilla lo traiga', () => {
    const ahora = Date.parse('2026-12-11T10:02:00Z');
    const local = [base({ mensajes: [...base().mensajes, { id: 'l', autor: 'asesor', texto: 'Te llamo', ts: '2026-12-11T10:01:00Z', pendiente: true }] })];
    const sinConfirmar = unir([base()], local, ahora);
    expect(sinConfirmar[0].mensajes.map((m) => m.texto)).toEqual(['Busco depto en Godoy Cruz', 'Te llamo']);
    const confirmado = unir([base({ mensajes: [...base().mensajes, { id: '1', autor: 'asesor', texto: 'Te llamo', ts: '2026-12-11T10:01:01Z' }] })], local, ahora);
    expect(confirmado[0].mensajes).toHaveLength(2);
    expect(confirmado[0].mensajes[1].pendiente).toBeUndefined();
  });

  it('una lectura vacía de la planilla no borra el chat que se veía', () => {
    expect(unir([base({ mensajes: [] })], [base()])[0].mensajes).toHaveLength(1);
  });

  it('un chat que llegó en vivo no desaparece si la planilla todavía no lo trae', () => {
    const ahora = Date.parse('2026-12-11T10:01:00Z');
    const vivo = base({ chatId: '77', ultimaActividad: '2026-12-11T10:00:30Z' });
    expect(unir([base()], [vivo], ahora).map((c) => c.chatId)).toContain('77');
    expect(unir([base()], [{ ...vivo, ultimaActividad: '2026-12-11T09:00:00Z' }], ahora).map((c) => c.chatId)).not.toContain('77');
  });

  it('si la planilla trae menos mensajes que lo que llegó en vivo, queda lo de vivo', () => {
    const ahora = Date.parse('2026-12-11T10:01:00Z');
    const vivo = base({ ultimaActividad: '2026-12-11T10:00:40Z', mensajes: [...base().mensajes, { id: '1', autor: 'ia', texto: 'Hola', ts: '2026-12-11T10:00:40Z' }] });
    expect(unir([base()], [vivo], ahora)[0].mensajes).toHaveLength(2);
  });

  it('un mensaje local viejo no queda para siempre', () => {
    const local = [base({ mensajes: [{ id: 'l', autor: 'asesor', texto: 'x', ts: '2026-12-11T09:00:00Z', pendiente: true }] })];
    expect(unir([base()], local, Date.parse('2026-12-11T10:00:00Z'))[0].mensajes).toHaveLength(1);
  });

  it('agrega un mensaje en vivo, sin duplicar ni inventar chats', () => {
    const lista = [base({ chatId: '2', ultimaActividad: '2026-12-11T09:00:00Z' }), base()];
    const out = agregarMensaje(lista, '2', { autor: 'cliente', texto: 'Hola?', ts: '2026-12-11T11:00:00Z' });
    expect(out[0].chatId).toBe('2');
    expect(out[0].mensajes.at(-1)?.texto).toBe('Hola?');
    expect(agregarMensaje(out, '2', { autor: 'cliente', texto: 'Hola?', ts: '' })).toBe(out);
    expect(agregarMensaje(out, '999', { autor: 'cliente', texto: 'x', ts: '' })).toBe(out);
  });

  it('iniciales', () => {
    expect(iniciales('Lucía Gómez Paz')).toBe('LP');
    expect(iniciales('')).toBe('?');
  });
});
