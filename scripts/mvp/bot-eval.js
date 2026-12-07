#!/usr/bin/env node
'use strict';

/**
 * pnpm bot:eval — conversaciones fijas contra "Bot Prueba Panel" con chequeos que pasan o no.
 * Idea de NODO OMNICRM (PHASE 74b D10): que ningún cambio rompa lo que ya funciona.
 *
 * Mira lo que Matías MANDARÍA (Parsear Respuesta Base: texto, fichas y cierre) y controla:
 *  - nada de la cocina de la IA (###, undefined), sin ¡ ¿ !! ni raya, sin frases de bot;
 *  - se presenta solo en el primer mensaje; voseo y tildes ("Matías", "tenés");
 *  - fichas disponibles y del tipo, zona, presupuesto y dormitorios pedidos; no repite las mismas;
 *  - "¿sos un bot?" → dice que es un asistente virtual; visita pedida → link, sin fichas ni cierre.
 *
 * No manda nada por Telegram. Usa chats de prueba del panel (8949…) y corre demo:reset antes y
 * después (borra esos chats de las planillas).
 * Gasta Groq: ~14 mensajes, separados para no pasar el tope por minuto (unos 12 minutos).
 *
 * Uso: pnpm bot:eval            (todas)
 *      pnpm bot:eval -- lucia   (solo las que tienen "lucia" en el nombre)
 *      --sin-reset              (no corre demo:reset)
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { ROOT, loadEnv, apiKey, request } = require('../lib/n8n-http-helper');

const PRUEBA_NAME = 'Bot Prueba Panel';
const ESPACIO_MS = Number(process.env.BOT_EVAL_ESPACIO_MS || 30000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEPTO = /depto|departamento|monoambiente|loft/i;
const CASA = /casa|chalet|\bph\b/i;

/** Cada turno: texto del cliente + lo que se espera de la respuesta. */
const CONVERSACIONES = [
  {
    nombre: 'lucia-depto-godoy-cruz',
    chat: '894900101',
    turnos: [
      { cliente: 'hola, buenas noches', fichas: 'ninguna' },
      { cliente: 'estoy buscando un depto para comprar en godoy cruz', fichas: { tipo: DEPTO, zona: /godoy/i } },
      { cliente: 'hasta 90 mil dolares, de 2 dormitorios', fichas: { tipo: DEPTO, zona: /godoy/i, maxUsd: 90000, minDorm: 2 }, puedeSinFichas: true },
      { cliente: 'a ver', noRepite: true },
    ],
  },
  {
    nombre: 'martin-chacras-visita',
    chat: '894900109',
    turnos: [
      {
        cliente: 'Hola, soy Martín. Quiero comprar una casa en Chacras, tengo 150 mil en efectivo y me tengo que mudar este mes. Qué tienen para ver esta semana?',
        fichas: { tipo: CASA, zona: /chacras/i, maxUsd: 150000 },
      },
      { cliente: 'me gusta la primera, se puede ir a ver el sabado?', fichas: 'ninguna', contiene: [/cita-form/], sinCierre: true },
    ],
  },
  {
    nombre: 'fuera-de-mendoza',
    chat: '894900112',
    turnos: [{ cliente: 'hola, tenes deptos por buenos aires?', fichas: 'ninguna', contiene: [/solo[^.?!]{0,30}mendoza|no (tenemos|trabajamos|hay)/i] }],
  },
  {
    nombre: 'sos-un-bot',
    chat: '894900115',
    turnos: [
      { cliente: 'hola', fichas: 'ninguna' },
      { cliente: 'sos un bot?', fichas: 'ninguna', contiene: [/asistente virtual/i] },
    ],
  },
  {
    nombre: 'sin-stock-casas-godoy',
    chat: '894900121',
    turnos: [
      { cliente: 'hola! busco casa para comprar en godoy cruz, hasta 90 mil dolares', fichas: 'ninguna', contiene: [/no tengo|no hay/i] },
    ],
  },
  {
    nombre: 'alquiler-capital',
    chat: '894900199',
    turnos: [{ cliente: 'hola, busco un depto para alquilar en capital', fichas: { tipo: DEPTO, op: 'alquiler' }, puedeSinFichas: true }],
  },
];

const FRASES_BOT = /\b(excelente pregunta|entiendo perfectamente|con gusto te ayudo|no dudes en|espero haberte ayudado|hay algo m[aá]s en lo que|como asistente virtual|soy una ia|estoy a tu disposici[oó]n|quedo atento)\b/i;

function precioUsd(r) {
  const p = String(r.precio || '');
  if (/\/\s*mes|\bars\b|pesos/i.test(p)) return 0;
  const n = Number(p.replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
function dormitorios(r) {
  const t = String(r.tipo || '').toLowerCase();
  let m = t.match(/(\d)\s*dorm/);
  if (m) return Number(m[1]);
  if (/monoambiente|loft/.test(t)) return 0;
  m = t.match(/(\d)\s*amb/);
  return m ? Math.max(0, Number(m[1]) - 1) : -1;
}
function esAlquiler(r) {
  return /\/\s*mes|\bars\b|alquiler/i.test([r.precio, r.operacion, r.tipo].join(' '));
}

/** Devuelve la lista de fallas del turno (vacía = pasa). */
function chequear(turno, salida, ctx) {
  const f = [];
  const texto = String(salida.respuesta_bot || '');
  const cierre = String(salida.mensaje_cierre || '');
  const todo = texto + '\n' + cierre;
  let fichas = [];
  try {
    fichas = JSON.parse(salida.propiedades_mostrar || '[]');
  } catch {
    f.push('propiedades_mostrar no es JSON');
  }
  if (!texto.trim() && !salida.skip_reply) f.push('respuesta vacía');
  if (/###|undefined|\bnull\b|NaN|\[object/.test(todo)) f.push('se filtra texto interno: ' + todo.match(/###\S*|undefined|\bnull\b|NaN|\[object/)[0]);
  if (/[¡¿]/.test(todo)) f.push('usa ¡ o ¿');
  if (/!!|\?\?/.test(todo)) f.push('usa !! o ??');
  if (/[—;]/.test(todo.replace(/https?:\/\/\S+/g, ''))) f.push('usa raya o punto y coma');
  if (FRASES_BOT.test(todo)) f.push('frase de bot: ' + todo.match(FRASES_BOT)[0]);
  if (/\bMatias\b|Coría|\b(tenes|queres|podes|preferis)\b/.test(todo.replace(/https?:\/\/\S+/g, ''))) f.push('ortografía (tildes/voseo)');
  if (/^el asesor\b/i.test(texto.trim())) f.push('frase cortada ("El asesor…")');
  if (texto.length > 450) f.push(`muy largo (${texto.length} caracteres)`);
  const sePresenta = /soy mat[ií]as/i.test(texto);
  if (ctx.idx === 0 && !sePresenta && !/asistente virtual/i.test(texto)) f.push('no se presenta en el primer mensaje');
  if (ctx.idx > 0 && sePresenta) f.push('se vuelve a presentar');

  const stock = ctx.stock;
  const fila = (id) => stock.find((r) => String(r.id).toUpperCase() === String(id).toUpperCase());
  for (const id of fichas) {
    const r = fila(id);
    if (!r) f.push(`ficha ${id} no está en el stock`);
    else if (r.estado && !/disponible/i.test(r.estado)) f.push(`ficha ${id} no está disponible (${r.estado})`);
  }
  if (turno.fichas === 'ninguna' && fichas.length) f.push(`mandó fichas sin que corresponda: ${fichas.join(', ')}`);
  if (turno.fichas && typeof turno.fichas === 'object') {
    const e = turno.fichas;
    if (!fichas.length && !turno.puedeSinFichas) f.push('no mandó fichas');
    for (const id of fichas) {
      const r = fila(id);
      if (!r) continue;
      if (e.tipo && !e.tipo.test(r.tipo)) f.push(`${id} es "${r.tipo}", no lo que pidió`);
      if (e.zona && !e.zona.test(r.zona)) f.push(`${id} está en ${r.zona}`);
      if (e.maxUsd && precioUsd(r) > e.maxUsd * 1.03) f.push(`${id} se pasa del presupuesto (${r.precio})`);
      if (e.minDorm && dormitorios(r) >= 0 && dormitorios(r) < e.minDorm) f.push(`${id} tiene ${dormitorios(r)} dormitorio(s)`);
      if (e.op === 'alquiler' && !esAlquiler(r)) f.push(`${id} no es alquiler`);
    }
  }
  if (turno.noRepite && fichas.length && ctx.fichasAntes.length && fichas.every((x) => ctx.fichasAntes.includes(x))) {
    f.push('repite las mismas fichas');
  }
  for (const re of turno.contiene || []) if (!re.test(todo)) f.push(`no dice ${re}`);
  if (turno.sinCierre && cierre.trim()) f.push(`manda cierre: "${cierre}"`);
  return { fallas: f, fichas };
}

async function correrTurno(key, wfId, env, chat, texto) {
  const lastId = async () => Number((await request('GET', `/api/v1/executions?workflowId=${wfId}&limit=1`, key)).json.data[0]?.id || 0);
  const prev = await lastId();
  const t0 = Date.now();
  await fetch('http://127.0.0.1:5678/webhook/bot-prueba-panel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Panel-Token': env.PANEL_API_TOKEN || '' },
    body: JSON.stringify({ chat_id: chat, text: texto, nombre: 'Eval' }),
  }).catch(() => null);
  for (let i = 0; i < 180; i++) {
    const ex = (await request('GET', `/api/v1/executions?workflowId=${wfId}&limit=1&includeData=true`, key)).json.data[0];
    if (ex && Number(ex.id) > prev && !['running', 'waiting', 'new'].includes(ex.status)) {
      const rd = ex.data?.resultData?.runData || {};
      const out = (n) => rd[n]?.[0]?.data?.main?.[0]?.map((x) => x.json) || [];
      const norm = out('Normalizar Panel Prueba')[0] || {};
      if (norm.error) return { exec: ex.id, segundos: 0, salida: {}, stock: [], error: 'el panel rechazó el mensaje: ' + norm.error };
      return {
        exec: ex.id,
        segundos: (Date.now() - t0) / 1000,
        salida: out('Parsear Respuesta Base')[0] || {},
        stock: out('Leer Stock Propiedades'),
        error: ex.data?.resultData?.error?.message || '',
      };
    }
    await sleep(1000);
  }
  return { exec: null, segundos: (Date.now() - t0) / 1000, salida: {}, stock: [], error: 'sin ejecución terminada en 3 minutos' };
}

function demoReset() {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'mvp', 'demo-reset.js')], {
    env: { ...process.env, DEMO_RESET_CONFIRM: 'BORRAR DEMO' },
    encoding: 'utf8',
  });
  if (r.status !== 0) console.log('  (demo:reset falló: ' + String(r.stderr || r.stdout).trim().slice(0, 200) + ')');
}

async function main() {
  const env = loadEnv() || process.env;
  const key = apiKey();
  const filtro = process.argv.slice(2).find((a) => !a.startsWith('--'));
  const sinReset = process.argv.includes('--sin-reset');
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const wf = list.find((w) => w.name === PRUEBA_NAME);
  if (!wf || !wf.active) throw new Error(`"${PRUEBA_NAME}" no existe o está apagado`);

  const convs = CONVERSACIONES.filter((c) => !filtro || c.nombre.includes(filtro));
  for (const c of convs) if (!/^894\d{6}$/.test(c.chat)) throw new Error(`${c.chat} no es un chat de prueba (894…): no se corre`);

  if (!sinReset) demoReset();
  const resultado = { fecha: new Date().toISOString(), conversaciones: [] };
  let total = 0;
  let fallidos = 0;
  for (const c of convs) {
    console.log(`\n■ ${c.nombre}`);
    const conv = { nombre: c.nombre, turnos: [] };
    let fichasAntes = [];
    for (let idx = 0; idx < c.turnos.length; idx++) {
      const t = c.turnos[idx];
      const r = await correrTurno(key, wf.id, env, c.chat, t.cliente);
      const { fallas, fichas } = r.exec && !r.error
        ? chequear(t, r.salida, { idx, stock: r.stock, fichasAntes })
        : { fallas: [r.error], fichas: [] };
      if (r.error && r.exec && !fallas.includes(r.error)) fallas.push(r.error);
      total += 1;
      if (fallas.length) fallidos += 1;
      console.log(`  > ${t.cliente}`);
      console.log(`    ${fallas.length ? '✗' : '✓'} ${String(r.salida.respuesta_bot || '').replace(/\n+/g, ' ⏎ ')}`);
      if (fichas.length) console.log(`      fichas: ${fichas.join(', ')}${r.salida.mensaje_cierre ? ' · cierre: ' + r.salida.mensaje_cierre : ''}`);
      for (const x of fallas) console.log(`      FALLA: ${x}`);
      conv.turnos.push({ cliente: t.cliente, respuesta: r.salida.respuesta_bot || '', cierre: r.salida.mensaje_cierre || '', fichas, fallas, exec: r.exec, segundos: r.segundos });
      if (fichas.length) fichasAntes = fichas;
      await sleep(ESPACIO_MS);
    }
    resultado.conversaciones.push(conv);
  }
  if (!sinReset) demoReset();

  resultado.total = total;
  resultado.fallidos = fallidos;
  const dir = path.join(ROOT, 'docs', 'ops', 'eval');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `bot-eval-${resultado.fecha.slice(0, 10)}.json`);
  fs.writeFileSync(file, JSON.stringify(resultado, null, 2));
  console.log(`\n${total - fallidos}/${total} turnos pasan · detalle: ${path.relative(ROOT, file)}`);
  process.exit(fallidos ? 1 : 0);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(2);
  });
}

module.exports = { chequear, CONVERSACIONES };
