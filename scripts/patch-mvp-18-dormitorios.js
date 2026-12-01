#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 18: las fichas respetan los dormitorios que pidió el cliente.
 * "Depto de 2 dormitorios hasta 90 mil" mandaba también un "Departamento 2 amb" (1 dormitorio).
 * Reemplaza la librería de fichas desplegada (mvp-12 + zona de la mvp-15) por la versión
 * actual de scripts/snippets/matias-fichas.js.
 *
 * Uso: node scripts/patch-mvp-18-dormitorios.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const MARK = '/* mvp-12: qué fichas mostrar';
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-fichas.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\) \{[\s\S]*$/, '\n');

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    const c = n.parameters?.jsCode;
    if (typeof c !== 'string' || !c.includes(MARK)) continue;
    const iMark = c.indexOf(MARK);
    const iZona = c.indexOf('const MF_ZONA_STOP');
    const ini = iZona >= 0 && iZona < iMark ? iZona : iMark;
    const iVal = c.indexOf('function mfValidarFichas(', iMark);
    const fin = c.indexOf('\n}\n', iVal) + 3;
    if (iVal < 0 || fin < 3) throw new Error(`${n.name}: no encuentro la librería de fichas`);
    const actual = c.slice(ini, fin);
    if (actual.trim() === LIB.trim()) continue;
    n.parameters.jsCode = c.slice(0, ini) + LIB.trimEnd() + '\n' + c.slice(fin);
    ch.push(`${n.name}: librería de fichas al día (dormitorios)`);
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

if (require.main === module) {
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
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-18-dormitorios.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch };
