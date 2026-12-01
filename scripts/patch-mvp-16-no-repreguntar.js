#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 16: no volver a preguntar lo que el cliente ya dijo.
 * Prueba real (1/12): "busco casa para comprar en Chacras de Coria" → "¿En qué zona o rango
 * de presupuesto estás pensando…?". Una regla corta más en el prompt (≈30 tokens).
 *
 * Uso: node scripts/patch-mvp-16-no-repreguntar.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const AT = "  '- Respondé primero lo que preguntó. Si falta un dato, hacé UNA sola pregunta, la más útil.\\n' +\n";
const ADD =
  "  '- Nunca preguntes algo que el cliente ya dijo (zona, tipo, compra o alquiler, presupuesto). Preguntá solo lo que falta.\\n' +\n";

function patch(wf) {
  const ch = [];
  const n = wf.nodes.find((x) => x.name === 'Construir Prompt');
  if (n && n.parameters.jsCode.includes(AT) && !n.parameters.jsCode.includes(ADD)) {
    n.parameters.jsCode = n.parameters.jsCode.replace(AT, () => AT + ADD);
    ch.push('Construir Prompt: no repreguntar');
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
  const settings = { executionOrder: 'v1' };
  for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution']) if (wf.settings?.[k]) settings[k] = wf.settings[k];
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  } finally {
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
}

(async () => {
  loadEnv();
  const key = apiKey();
  for (const target of [PROD_ID, 'Bot Prueba Panel']) {
    const wf = await load(key, target);
    const ch = patch(wf);
    console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
    if (DEPLOY && ch.length) await save(key, wf);
  }
  console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-16-no-repreguntar.js --deploy');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
