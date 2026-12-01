#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 19: en el primer mensaje Matías siempre se presenta.
 * Prueba real (1/12): Martín escribe todo de una ("quiero comprar una casa en Chacras,
 * tengo 150 mil…") y Matías arrancaba con "Mirá estas" sin saludar. Ahora:
 * "Hola Martín, soy Matías de Nodo Propiedades. Mirá estas".
 *
 * Uso: node scripts/patch-mvp-19-presentacion.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const AT = 'respuestaBot = pulirSalidaMatias(respuestaBot, { yaSePresento: _yaSePresento, textoUsuario: textoUsuario });\n';
const ADD =
  '/* mvp-19: en el primer mensaje siempre se presenta */\n' +
  'if (!_yaSePresento && respuestaBot && !/soy mat[ií]as|asistente virtual/i.test(respuestaBot) && !/^(hola|buenas|buen d)/i.test(respuestaBot)) {\n' +
  "  const _nom = String(promptData.nombre_usuario || '').trim().split(/\\s+/)[0];\n" +
  "  respuestaBot = 'Hola' + (/^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20}$/.test(_nom) ? ' ' + _nom : '') + ', soy Matías de Nodo Propiedades. ' + respuestaBot;\n" +
  '}\n';

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    if (!/^Parsear Respuesta( Base)?$/.test(n.name) || typeof n.parameters?.jsCode !== 'string') continue;
    const c = n.parameters.jsCode;
    if (c.includes(AT) && !c.includes('mvp-19: en el primer mensaje')) {
      n.parameters.jsCode = c.replace(AT, () => AT + ADD);
      ch.push(`${n.name}: se presenta en el primer mensaje`);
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
  console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-19-presentacion.js --deploy');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
