#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 11: que las fichas SIEMPRE lleguen después de "te paso estas…".
 *
 * Causa (1/12): con el clasificador v1.1 la respuesta sale primero y el clasificador
 * corre después. Pero "Preparar Fotos Propiedad", "IF Tiene Cierre" y "Telegram Mensaje
 * Cierre" leían $('Parsear Respuesta') (el clasificador), que en ese momento todavía no
 * se ejecutó → error → no salían las fichas ni el cierre.
 *
 * Arreglos:
 *  1. Esos 3 nodos leen $('Parsear Respuesta Base') (lo que se mandó de verdad).
 *  2. "Mostrar escribiendo parte" queda como rama lateral (antes le pasaba a
 *     "Telegram Responder" la respuesta de Telegram, sin chat_id ni texto).
 *  3. "Telegram Responder" no corta el flujo si falla una parte: fotos y cierre siguen.
 *  4. Tokens: la respuesta usa max_tokens 600 (uso real medido: 130–270) y la cola
 *     estima 4.700 tokens por mensaje en lugar de 6.200 → menos espera entre mensajes.
 *
 * Uso: node scripts/patch-mvp-11-envio.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const LEER_BASE = ['Preparar Fotos Propiedad', 'IF Tiene Cierre', 'Telegram Mensaje Cierre'];
const EST_OLD = 'const DEFAULT_EST = 6200;';
const EST_NEW =
  'const DEFAULT_EST = 4700; // mvp-11: respuesta 600 + clasificador 1200 + prompts medidos\n' +
  'if ($getWorkflowStaticData(\'global\').groqTokenCtrl && Number($getWorkflowStaticData(\'global\').groqTokenCtrl.estTokens) === 6200) {\n' +
  '  $getWorkflowStaticData(\'global\').groqTokenCtrl.estTokens = DEFAULT_EST;\n' +
  '}';

// Memoria interna por chat: solo si el cliente sigue en la planilla o es reciente
// (reintento de la misma charla). Si no, demo:reset no "olvidaba" la charla vieja.
const RECIENTE = '(Date.now() - new Date(String((x[x.length - 1] || {}).ts || 0)).getTime() < 10 * 60 * 1000)';
const CACHE_OLD = 'if (Array.isArray(cachedHist) && cachedHist.length > historialJson.length) {';
const CACHE_NEW =
  'if (Array.isArray(cachedHist) && cachedHist.length > historialJson.length && (rowExists || ((x) => ' + RECIENTE + ')(cachedHist))) { // mvp-11';
const LIVE_OLD = 'if (Array.isArray(liveHist) && liveHist.length >= historialJson.length) {';
const LIVE_NEW =
  'if (Array.isArray(liveHist) && liveHist.length >= historialJson.length && (promptData.row_exists || ((x) => ' + RECIENTE + ')(liveHist))) { // mvp-11';

function patch(wf, isProd) {
  const ch = [];
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));

  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    if (c.includes(CACHE_OLD)) {
      c = c.replace(CACHE_OLD, () => CACHE_NEW);
      ch.push(`${n.name}: memoria vieja no pisa la planilla`);
    }
    if (c.includes(LIVE_OLD)) {
      c = c.replace(LIVE_OLD, () => LIVE_NEW);
      ch.push(`${n.name}: memoria vieja no pisa la planilla`);
    }
    n.parameters.jsCode = c;
  }

  for (const name of LEER_BASE) {
    const n = by[name];
    if (!n) continue;
    const before = JSON.stringify(n.parameters);
    const after = before.split("$('Parsear Respuesta')").join("$('Parsear Respuesta Base')");
    if (after !== before) {
      n.parameters = JSON.parse(after);
      ch.push(`${name} lee la respuesta enviada`);
    }
  }

  const groq = by['HTTP Groq'];
  if (groq && typeof groq.parameters.jsonBody === 'string' && groq.parameters.jsonBody.includes('max_tokens: 1200')) {
    groq.parameters.jsonBody = groq.parameters.jsonBody.replace('max_tokens: 1200', 'max_tokens: 600');
    ch.push('HTTP Groq max_tokens 600');
  }

  const cola = by['Cola Tokens Groq'];
  if (cola && cola.parameters.jsCode.includes(EST_OLD)) {
    cola.parameters.jsCode = cola.parameters.jsCode.replace(EST_OLD, () => EST_NEW);
    ch.push('cola: 4.700 tokens por mensaje');
  }

  if (isProd) {
    const T = 'Mostrar escribiendo parte';
    const R = 'Telegram Responder';
    const W = 'Wait Parte Respuesta';
    if (wf.connections[T]) {
      delete wf.connections[T];
      ch.push(`${T} sin salida`);
    }
    const wOut = wf.connections[W]?.main?.[0];
    if (wOut && !wOut.some((e) => e.node === R)) {
      wOut.push({ node: R, type: 'main', index: 0 });
      ch.push(`${W} → ${R}`);
    }
    if (by[T] && by[R]) {
      const want = [by[R].position[0], by[R].position[1] - 180];
      if (by[T].position[0] !== want[0] || by[T].position[1] !== want[1]) {
        by[T].position = want;
        ch.push(`${T} arriba de ${R}`);
      }
    }
    if (by[R] && by[R].onError !== 'continueRegularOutput') {
      by[R].onError = 'continueRegularOutput';
      ch.push(`${R} no corta el flujo si falla`);
    }
  }
  return ch;
}

async function load(key, idOrName) {
  if (/^[A-Za-z0-9]{16}$/.test(idOrName)) return (await request('GET', `/api/v1/workflows/${idOrName}`, key)).json;
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = list.json.data.find((w) => w.name === idOrName);
  if (!hit) throw new Error('No existe ' + idOrName);
  return (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
}

async function save(key, wf) {
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  const put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  const act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
}

if (require.main === module) {
  (async () => {
    loadEnv();
    const key = apiKey();
    for (const target of [PROD_ID, 'Bot Prueba Panel']) {
      const wf = await load(key, target);
      const ch = patch(wf, wf.id === PROD_ID);
      for (const n of wf.nodes) {
        if (typeof n.parameters?.jsCode !== 'string') continue;
        try {
          new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
        } catch (e) {
          throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
        }
      }
      console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
      if (DEPLOY && ch.length) await save(key, wf);
    }
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-11-envio.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch };
