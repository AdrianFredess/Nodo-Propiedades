import test from 'node:test';
import assert from 'node:assert';
import { crearRafagas } from './rafaga.js';

test('tres mensajes seguidos: responde solo el último, con los tres textos', () => {
  const r = crearRafagas();
  r.registrar('10', 1, 'hola');
  r.registrar('10', 2, 'busco depto');
  r.registrar('10', 3, 'en godoy cruz');
  assert.deepStrictEqual(r.resolver('10', 1), { ultimo: false, texto: '' });
  assert.deepStrictEqual(r.resolver('10', 2), { ultimo: false, texto: '' });
  assert.deepStrictEqual(r.resolver('10', 3), { ultimo: true, texto: 'hola\nbusco depto\nen godoy cruz', juntados: 3 });
  assert.strictEqual(r.tamanio(), 0);
});

test('un mensaje solo se responde con su texto', () => {
  const r = crearRafagas();
  r.registrar('10', 5, 'hola');
  assert.deepStrictEqual(r.resolver('10', 5), { ultimo: true, texto: 'hola', juntados: 1 });
});

test('chats distintos no se mezclan', () => {
  const r = crearRafagas();
  r.registrar('10', 1, 'hola');
  r.registrar('20', 2, 'buenas');
  assert.strictEqual(r.resolver('10', 1).texto, 'hola');
  assert.strictEqual(r.resolver('20', 2).texto, 'buenas');
});

test('audio o foto (sin texto) no tapa al mensaje de texto', () => {
  const r = crearRafagas();
  r.registrar('10', 1, 'busco casa');
  assert.deepStrictEqual(r.registrar('10', 2, ''), { registrado: false });
  assert.strictEqual(r.resolver('10', 1).ultimo, true);
});

test('si el bridge no sabe nada (se reinició), responde igual', () => {
  const r = crearRafagas();
  assert.deepStrictEqual(r.resolver('10', 9), { ultimo: true, texto: '' });
});

test('lo viejo se olvida', () => {
  let t = 0;
  const r = crearRafagas({ ttlMs: 1000, ahora: () => t });
  r.registrar('10', 1, 'hola');
  t = 5000;
  assert.deepStrictEqual(r.resolver('10', 1), { ultimo: true, texto: '' });
});

test('el mismo update dos veces no se duplica', () => {
  const r = crearRafagas();
  r.registrar('10', 1, 'hola');
  r.registrar('10', 1, 'hola');
  assert.strictEqual(r.resolver('10', 1).texto, 'hola');
});
