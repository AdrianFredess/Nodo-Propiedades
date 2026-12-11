'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('./cita-recordatorio');

// Lunes 7/12/2026 18:00 en Mendoza = 21:00 UTC
const AHORA = Date.UTC(2026, 11, 7, 21, 0);
const fila = (o) => ({ slot_id: 'S1', fecha: '2026-12-08', hora: '16:00', estado: 'confirmado', chat_id: '1947576481', nombre: 'Martín Sosa', zona_propiedad: 'Chacras de Coria', ...o });

test('visita de mañana confirmada: recuerda una vez', () => {
  const r = R.elegirRecordatorios([fila()], AHORA, {}, 24);
  assert.strictEqual(r.length, 1);
  assert.strictEqual(r[0].texto, 'Hola Martín! Te recuerdo la visita de mañana a las 16:00 en Chacras de Coria. Si te surge algo, avisame por acá y la pasamos para otro día.');
  assert.deepStrictEqual(R.elegirRecordatorios([fila()], AHORA, { [r[0].clave]: AHORA }, 24), []);
});

test('hoy', () => {
  const r = R.elegirRecordatorios([fila({ fecha: '2026-12-07', hora: '19:30' })], AHORA, {}, 24);
  assert.match(r[0].texto, /de hoy a las 19:30/);
});

test('no recuerda: sin confirmar, ya pasó, muy lejos, WhatsApp', () => {
  assert.deepStrictEqual(R.elegirRecordatorios([fila({ estado: 'a_confirmar' })], AHORA, {}, 24), []);
  assert.deepStrictEqual(R.elegirRecordatorios([fila({ fecha: '2026-12-07', hora: '10:00' })], AHORA, {}, 24), []);
  assert.deepStrictEqual(R.elegirRecordatorios([fila({ fecha: '2026-12-10' })], AHORA, {}, 24), []);
});

test('con ventana más larga dice el día', () => {
  const r = R.elegirRecordatorios([fila({ fecha: '2026-12-10' })], AHORA, {}, 96);
  assert.match(r[0].texto, /del jueves 10 a las 16:00/);
});

test('WhatsApp: también recuerda, por el canal correcto', () => {
  const r = R.elegirRecordatorios([fila({ chat_id: '5492614000000' })], AHORA, {}, 24);
  assert.strictEqual(r[0].canal, 'whatsapp');
  assert.strictEqual(R.elegirRecordatorios([fila()], AHORA, {}, 24)[0].canal, 'telegram');
  assert.strictEqual(R.rvCanal('telegram', '5492614000000'), '');
  assert.strictEqual(R.rvCanal('', 'abc'), '');
});
