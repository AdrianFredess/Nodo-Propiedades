'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('./matias-fichas');

const STOCK = [
  { id: 'MZA-004', tipo: 'PH 3 amb', zona: 'Godoy Cruz', precio: '98500 USD', estado: 'disponible' },
  { id: 'MZA-006', tipo: 'Local comercial', zona: 'Godoy Cruz', precio: '45000 USD', estado: 'disponible' },
  { id: 'MZA-014', tipo: 'Galpon 240m2', zona: 'Godoy Cruz', precio: '79000 USD', estado: 'disponible' },
  { id: 'MZA-017', tipo: 'Cochera cubierta', zona: 'Capital Mendoza', precio: '22000 USD', estado: 'disponible' },
  { id: 'MZA-020', tipo: 'Departamento 1 amb', zona: 'Godoy Cruz', precio: '25000 USD', estado: 'reservado' },
  { id: 'MZA-021', tipo: 'Departamento 2 amb', zona: 'Godoy Cruz', precio: '76000 USD', estado: 'disponible' },
  { id: 'MZA-030', tipo: 'Casa 4 amb', zona: 'Godoy Cruz', precio: '128000 USD', estado: 'disponible' },
  { id: 'MZA-033', tipo: 'Departamento 2 dorm.', zona: 'Godoy Cruz', precio: '84000', estado: 'disponible' },
  { id: 'MZA-034', tipo: 'Departamento 2 dorm.', zona: 'Godoy Cruz', precio: '89500', estado: 'disponible' },
  { id: 'MZA-001', tipo: 'Departamento 2 amb', zona: 'Capital Mendoza', precio: '87000 USD', estado: 'disponible' },
  { id: 'MZA-040', tipo: 'Departamento 2 amb', zona: 'Godoy Cruz', precio: 'ARS 650.000/mes', estado: 'disponible' },
];

test('tipo pedido', () => {
  assert.strictEqual(F.mfTipoPedido(['estoy buscando un depto para comprar en godoy cruz']), 'depto');
  assert.strictEqual(F.mfTipoPedido(['busco casa', 'mejor un departamento con cochera']), 'depto');
  assert.strictEqual(F.mfTipoPedido(['busco casa', 'hasta 90 mil']), 'casa');
  assert.strictEqual(F.mfTipoPedido(['necesito una cochera en el centro']), 'cochera');
  assert.strictEqual(F.mfTipoPedido(['hola']), '');
  assert.strictEqual(F.mfTipoPedido(['contame mas sobre la que tiene cochera']), '');
  assert.strictEqual(
    F.mfTipoPedido(['Hola, busco un depto para comprar en Godoy Cruz', 'contame mas sobre la que tiene cochera']),
    'depto',
  );
});

test('depto para comprar en Godoy Cruz: nada de cocheras, locales ni reservados', () => {
  const c = F.mfCriterios({ textos: ['estoy buscando un depto para comprar en godoy cruz'], zona: 'godoy cruz', operacion: 'compra' });
  assert.deepStrictEqual(F.mfElegirFichas(STOCK, c).ids, ['MZA-021', 'MZA-033', 'MZA-034']);
});

test('con presupuesto: lo más cercano por debajo', () => {
  const c = F.mfCriterios({ textos: ['depto en godoy cruz', 'hasta 90 mil dolares'], zona: 'Godoy Cruz', operacion: 'compra', presupuesto: 90000 });
  assert.deepStrictEqual(F.mfElegirFichas(STOCK, c).ids, ['MZA-034', 'MZA-033', 'MZA-021']);
});

test('sin tipo: solo viviendas', () => {
  const c = F.mfCriterios({ textos: ['mandame opciones'], zona: 'godoy cruz', operacion: 'compra' });
  assert.deepStrictEqual(F.mfElegirFichas(STOCK, c).ids, ['MZA-021', 'MZA-033', 'MZA-034', 'MZA-004', 'MZA-030']);
});

test('alquiler', () => {
  const c = F.mfCriterios({ textos: ['busco depto para alquilar'], zona: 'godoy cruz', operacion: 'alquiler' });
  assert.deepStrictEqual(F.mfElegirFichas(STOCK, c).ids, ['MZA-040']);
});

test('sin stock: texto honesto y oferta', () => {
  const c1 = F.mfCriterios({ textos: ['busco casa'], zona: 'godoy cruz', operacion: 'compra', presupuesto: '90 mil' });
  const r1 = F.mfElegirFichas(STOCK, c1);
  assert.deepStrictEqual(r1.ids, []);
  assert.strictEqual(r1.sinStockTexto, 'Ahora mismo no tengo casas a la venta en Godoy Cruz hasta USD 90.000. Tengo algunas un poco por encima de ese número, querés que te las pase?');
  const c2 = F.mfCriterios({ textos: ['busco depto'], zona: 'Luján de Cuyo', operacion: 'compra' });
  assert.match(F.mfElegirFichas(STOCK, c2).sinStockTexto, /otras zonas/);
  const c3 = F.mfCriterios({ textos: ['busco un terreno'], zona: '', operacion: '' });
  assert.strictEqual(F.mfElegirFichas(STOCK, c3).sinStockTexto, 'Ahora mismo no tengo terrenos. Si querés te aviso apenas entre algo así.');
});

test('validar las de la IA', () => {
  const validas = ['MZA-021', 'MZA-033', 'MZA-034'];
  assert.deepStrictEqual(F.mfValidarFichas(['MZA-017', 'MZA-020', 'MZA-006'], validas, 'depto en godoy cruz'), ['MZA-021', 'MZA-033', 'MZA-034']);
  assert.deepStrictEqual(F.mfValidarFichas(['MZA-034', 'MZA-017'], validas, ''), ['MZA-034', 'MZA-021']);
  assert.deepStrictEqual(F.mfValidarFichas(['MZA-030'], validas, 'contame de la MZA-030'), ['MZA-030']);
  assert.deepStrictEqual(F.mfValidarFichas(['MZA-017'], [], ''), []);
});

test('zona nombrada, buscada en el stock', () => {
  const st = [{ zona: 'Chacras de Coria' }, { zona: 'Las Heras' }, { zona: 'Lujan de Cuyo' }, { zona: 'Godoy Cruz' }, { zona: 'Capital Mendoza' }];
  assert.strictEqual(F.mfZonaEnTextos(st, ['buenas! busco casa para comprar en chacras de coria', 'tengo hasta 150 mil']), 'Chacras de Coria');
  assert.strictEqual(F.mfZonaEnTextos(st, ['busco en chacras', 'mejor algo en las heras']), 'Las Heras');
  assert.strictEqual(F.mfZonaEnTextos(st, ['algo en luján?']), 'Lujan de Cuyo');
  assert.strictEqual(F.mfZonaEnTextos(st, ['hola, vivo en mendoza']), '');
});

test('dormitorios', () => {
  assert.strictEqual(F.mfDormPedido(['busco depto', 'de 2 dormitorios hasta 90 mil']), 2);
  assert.strictEqual(F.mfDormPedido(['algo de tres habitaciones']), 3);
  assert.strictEqual(F.mfDormPedido(['depto en godoy cruz']), 0);
  assert.strictEqual(F.mfDormFila({ tipo: 'Departamento 2 dorm.' }), 2);
  assert.strictEqual(F.mfDormFila({ tipo: 'Departamento 2 amb' }), 1);
  assert.strictEqual(F.mfDormFila({ tipo: 'Galpon 240m2' }), -1);
  const c = F.mfCriterios({ textos: ['depto de 2 dormitorios en godoy cruz para comprar, hasta 90 mil'], zona: 'Godoy Cruz', operacion: 'compra', presupuesto: 90000 });
  assert.deepStrictEqual(F.mfElegirFichas(STOCK, c).ids, ['MZA-034', 'MZA-033']);
});

test('sin stock: la zona como figura en el stock', () => {
  const c = F.mfCriterios({ textos: ['busco depto para alquilar'], zona: 'capital', operacion: 'alquiler' });
  assert.match(F.mfElegirFichas(STOCK, c).sinStockTexto, /en Capital Mendoza\./);
  const c2 = F.mfCriterios({ textos: ['busco depto'], zona: 'lujan de cuyo', operacion: 'compra' });
  assert.match(F.mfElegirFichas(STOCK, c2).sinStockTexto, /en Lujan de Cuyo\./);
});
