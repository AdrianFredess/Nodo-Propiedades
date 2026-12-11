'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { armarBandeja, validarAccion, prepararAccion, envioOk, bjEstadoIa } = require('./bandeja');

const hist = (arr) => JSON.stringify(arr);

test('arma la lista: autores, canal, orden y sin chats de prueba', () => {
  const { conversaciones } = armarBandeja([
    { chat_id: '1947576481', nombre: 'Lucía', temperatura: 'tibio', historial_json: hist([
      { role: 'user', content: 'Hola, busco depto', ts: '2026-12-11T10:00:00Z' },
      { role: 'assistant', content: 'Buenas, soy Matías', ts: '2026-12-11T10:00:05Z', fichas: ['P1', 'P2'] },
      { role: 'assistant', content: 'Te llamo en 5', ts: '2026-12-11T10:05:00Z', autor: 'asesor' },
    ]) },
    { chat_id: '5492614445566', nombre_usuario: 'Juan', historial_json: hist([{ role: 'user', content: 'Precio?', ts: '2026-12-11T11:00:00Z' }]) },
    { chat_id: '894123456', historial_json: '[]' },
    { chat_id: '999888777', historial_json: '[]' },
    { chat_id: '', historial_json: '[]' },
  ]);
  assert.deepStrictEqual(conversaciones.map((c) => c.chatId), ['5492614445566', '1947576481']);
  const [wa, tg] = conversaciones;
  assert.strictEqual(wa.canal, 'whatsapp');
  assert.strictEqual(wa.nombre, 'Juan');
  assert.strictEqual(tg.leadId, 'telegram:1947576481');
  assert.deepStrictEqual(tg.mensajes.map((m) => m.autor), ['cliente', 'ia', 'asesor']);
  assert.strictEqual(tg.mensajes[1].fichas, 2);
});

test('historial roto no rompe la lista', () => {
  const { conversaciones } = armarBandeja([{ chat_id: '12345678', historial_json: '{roto', ultima_actualizacion: '2026-12-01' }]);
  assert.strictEqual(conversaciones[0].mensajes.length, 0);
  assert.strictEqual(conversaciones[0].ultimaActividad, '2026-12-01');
});

test('estado de la IA', () => {
  assert.deepStrictEqual(bjEstadoIa({ bot_paused: 'si' }), { ia: 'pausada', motivo: 'pausada' });
  assert.deepStrictEqual(bjEstadoIa({ bot_paused: 'no', temperatura: 'caliente' }), { ia: 'pausada', motivo: 'caliente' });
  assert.deepStrictEqual(bjEstadoIa({ bot_paused: 'activa', temperatura: 'caliente' }), { ia: 'activa', motivo: 'manual' });
  assert.deepStrictEqual(bjEstadoIa({ bot_paused: '' }), { ia: 'activa', motivo: 'normal' });
});

test('valida el pedido del panel', () => {
  assert.strictEqual(validarAccion({ accion: 'ia', chat_id: '123456', activa: true }).ok, true);
  assert.strictEqual(validarAccion({ accion: 'ia', chat_id: '123456', activa: 'si' }).error, 'falta_activa');
  assert.strictEqual(validarAccion({ accion: 'enviar', chat_id: 'abc', texto: 'x' }).error, 'chat_invalido');
  assert.strictEqual(validarAccion({ accion: 'enviar', chat_id: '123456', texto: '   ' }).error, 'texto_vacio');
  assert.strictEqual(validarAccion({ accion: 'enviar', chat_id: '123456', texto: 'x'.repeat(4001) }).error, 'texto_largo');
  assert.strictEqual(validarAccion({ accion: 'borrar', chat_id: '123456' }).error, 'accion_invalida');
  assert.strictEqual(validarAccion({ accion: 'enviar', chat_id: '-100123456', texto: 'hola' }).ok, true);
});

test('enviar suma el mensaje como del asesor y pausa la IA', () => {
  const row = { chat_id: '123456', turno: '3', historial_json: hist(Array.from({ length: 48 }, (_, i) => ({ role: 'user', content: 'm' + i }))) };
  const p = prepararAccion({ accion: 'enviar', chat_id: '123456', texto: 'Te llamo' }, row, Date.UTC(2026, 11, 11));
  assert.strictEqual(p.bot_paused, 'si');
  const h = JSON.parse(p.historial_json);
  assert.strictEqual(h.length, 48);
  assert.deepStrictEqual(h[47], { role: 'assistant', content: 'Te llamo', ts: '2026-12-11T00:00:00.000Z', autor: 'asesor' });
  assert.strictEqual(h[0].content, 'm1');
});

test('ia: activa/pausa; chat inexistente no hace nada', () => {
  assert.strictEqual(prepararAccion({ accion: 'ia', chat_id: '123456', activa: true }, { chat_id: '123456' }).bot_paused, 'activa');
  assert.strictEqual(prepararAccion({ accion: 'ia', chat_id: '123456', activa: false }, { chat_id: '123456' }).bot_paused, 'si');
  assert.strictEqual(prepararAccion({ accion: 'ia', chat_id: '123456', activa: true }, { chat_id: '999' }).error, 'chat_no_encontrado');
  assert.strictEqual(prepararAccion({ accion: 'ia', chat_id: '123456', activa: true }, null).error, 'chat_no_encontrado');
});

test('envioOk por canal', () => {
  assert.ok(envioOk('telegram', { message_id: 5 }));
  assert.ok(!envioOk('telegram', { error: 'chat not found' }));
  assert.ok(envioOk('whatsapp', { key: { id: 'A' } }));
  assert.ok(!envioOk('whatsapp', { statusCode: 400, key: { id: 'A' } }));
  assert.ok(!envioOk('whatsapp', {}));
});
