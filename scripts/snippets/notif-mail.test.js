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
  const cli = armarMail({
    tipo: 'visita_cliente',
    nombre: 'Fredes',
    fecha: '2026-12-16',
    hora: '16:00',
    propiedad: 'Depto Godoy Cruz',
    para: 'fredes@mail.com',
  });
  assert.match(cli.asunto, /Pedimos tu visita/);
  assert.match(cli.texto, /recibimos tu pedido/);
  assert.doesNotMatch(cli.html, /localhost/);
  const conf = armarMail({ tipo: 'visita_confirmada_cliente', nombre: 'Fredes Pérez', fecha: '2026-12-16', hora: '16:00', propiedad: 'Depto Godoy Cruz' });
  assert.match(conf.asunto, /Tu visita está confirmada — miércoles 16\/12 a las 16:00/);
  assert.match(conf.texto, /Fredes, tu visita está confirmada/);
  assert.doesNotMatch(conf.html, /localhost|<a /);
});

test('escapa HTML y descarta tipos desconocidos', () => {
  const m = armarMail({ tipo: 'cliente_caliente', nombre: '<b>x</b>', resumen: 'a & b' });
  assert.ok(!m.html.includes('<b>x</b>'));
  assert.match(m.html, /a &amp; b/);
  assert.strictEqual(armarMail({ tipo: 'otro' }), null);
});

test('pedido y aprobación de cuenta', () => {
  const p = armarMail({ tipo: 'cuenta_pedida', cuenta_email: 'lucia@inmo.com', cuenta_nombre: 'Lucía', link_aprobar: 'https://x.dev/webhook/panel-cuenta?token=t&accion=aprobar', link_rechazar: 'https://x.dev/webhook/panel-cuenta?token=t&accion=rechazar' });
  assert.strictEqual(p.asunto, 'Pedido de cuenta: lucia@inmo.com');
  assert.match(p.html, /Aprobar cuenta/);
  assert.match(p.html, /accion=rechazar/);
  assert.match(p.texto, /Rechazar: https:\/\/x\.dev/);
  const a = armarMail({ tipo: 'cuenta_aprobada', para: 'lucia@inmo.com' });
  assert.match(a.html, /\/ingresar/);
});
