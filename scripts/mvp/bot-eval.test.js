'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { chequear, CONVERSACIONES } = require('./bot-eval');

const STOCK = [
  { id: 'MZA-017', tipo: 'Cochera cubierta', zona: 'Capital Mendoza', precio: '22000 USD', estado: 'disponible' },
  { id: 'MZA-020', tipo: 'Departamento 1 amb', zona: 'Godoy Cruz', precio: '25000 USD', estado: 'reservado' },
  { id: 'MZA-021', tipo: 'Departamento 2 amb', zona: 'Godoy Cruz', precio: '76000 USD', estado: 'disponible' },
  { id: 'MZA-034', tipo: 'Departamento 2 dorm.', zona: 'Godoy Cruz', precio: '89500', estado: 'disponible' },
];
const lucia = CONVERSACIONES[0].turnos;

test('el bug del 1/12 (cochera + reservado) falla', () => {
  const r = chequear(lucia[1], { respuesta_bot: 'Mirá estas', propiedades_mostrar: '["MZA-017","MZA-020"]' }, { idx: 1, stock: STOCK, fichasAntes: [] });
  assert.ok(r.fallas.some((x) => /no está disponible/.test(x)));
  assert.ok(r.fallas.some((x) => /Cochera/.test(x)));
});

test('respuesta buena pasa', () => {
  const r = chequear(lucia[2], { respuesta_bot: 'Mirá estas', propiedades_mostrar: '["MZA-034"]', mensaje_cierre: 'Si querés te cuento más de alguna' }, { idx: 2, stock: STOCK, fichasAntes: [] });
  assert.deepStrictEqual(r.fallas, []);
});

test('texto interno, ¿, presentación repetida y dormitorios fallan', () => {
  const r = chequear(lucia[2], { respuesta_bot: 'Buenas, soy Matias. ¿Te sirve? ###MOSTRAR_PROPIEDADES###', propiedades_mostrar: '["MZA-021"]' }, { idx: 2, stock: STOCK, fichasAntes: [] });
  const t = r.fallas.join(' | ');
  for (const re of [/###/, /¡ o ¿/, /ortografía/, /se vuelve a presentar/, /1 dormitorio/]) assert.match(t, re);
});

test('no repetir fichas', () => {
  const r = chequear(lucia[3], { respuesta_bot: 'Mirá estas', propiedades_mostrar: '["MZA-034"]' }, { idx: 3, stock: STOCK, fichasAntes: ['MZA-034'] });
  assert.ok(r.fallas.includes('repite las mismas fichas'));
});

test('visita: link sí, cierre no', () => {
  const t = CONVERSACIONES[1].turnos[1];
  const r = chequear(t, { respuesta_bot: 'Dale, coordinamos', propiedades_mostrar: '[]', mensaje_cierre: 'Si querés te cuento más de alguna' }, { idx: 1, stock: STOCK, fichasAntes: [] });
  assert.ok(r.fallas.some((x) => /cita-form/.test(x)));
  assert.ok(r.fallas.some((x) => /manda cierre/.test(x)));
});
