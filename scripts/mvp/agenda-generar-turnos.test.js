'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { turnosDesde } = require('./agenda-generar-turnos');

test('sin domingos, 4 turnos de semana y 2 los sábados', () => {
  // lunes 7 de diciembre de 2026
  const t = turnosDesde(new Date(2026, 11, 7), 7);
  const dias = new Set(t.map((x) => x.fecha));
  assert.ok(!dias.has('2026-12-13'), 'domingo no');
  assert.strictEqual(t.filter((x) => x.fecha === '2026-12-07').length, 4);
  assert.strictEqual(t.filter((x) => x.fecha === '2026-12-12').length, 2);
  assert.strictEqual(t.length, 5 * 4 + 2);
  assert.strictEqual(t[0].slot_id, 'S-2026-12-07-1000');
});
