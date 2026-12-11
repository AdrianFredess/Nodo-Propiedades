'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { armarMail, nmCuando } = require('./notif-mail');

test('cliente caliente', () => {
  const m = armarMail({ tipo: 'cliente_caliente', nombre: 'Martín Sosa', canal: 'telegram', chat_id: '1002', resumen: 'Quiere ver la casa de Chacras', zona: 'Chacras de Coria', presupuesto: 'USD 150.000' });
  assert.strictEqual(m.asunto, 'Martín Sosa quiere avanzar (Chacras de Coria)');
  assert.match(m.texto, /Matías lo atendió por Telegram/);
  assert.match(m.html, /http:\/\/localhost:5173\/app\/leads\/telegram%3A1002/);
});

test('visita pedida y confirmada', () => {
  assert.strictEqual(nmCuando('2026-12-12', '10:00'), 'sábado 12/12 a las 10:00');
  const p = armarMail({ tipo: 'visita_pedida', nombre: 'Lucía', fecha: '2026-12-12', hora: '10:00', propiedad: 'Godoy Cruz' });
  assert.strictEqual(p.asunto, 'Visita pedida: Lucía, sábado 12/12 a las 10:00');
  assert.match(p.html, /Confirmar en la Agenda/);
  const c = armarMail({ tipo: 'visita_confirmada', nombre: 'Lucía Gómez', canal: 'whatsapp', fecha: '2026-12-12', hora: '10:00' });
  assert.match(c.texto, /A Lucía le llegó el aviso/);
});

test('escapa HTML y descarta tipos desconocidos', () => {
  const m = armarMail({ tipo: 'cliente_caliente', nombre: '<b>x</b>', resumen: 'a & b' });
  assert.ok(!m.html.includes('<b>x</b>'));
  assert.match(m.html, /a &amp; b/);
  assert.strictEqual(armarMail({ tipo: 'otro' }), null);
});
