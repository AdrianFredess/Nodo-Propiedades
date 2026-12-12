#!/usr/bin/env node
'use strict';

/**
 * Lleva a n8n las funciones de scripts/snippets/matias-*.js cuando cambian.
 *
 * Los patches inyectan las librerías una vez; después, cada función de la librería que ya
 * está en un nodo se reemplaza por la versión del archivo (si cambió). No agrega funciones
 * nuevas: para eso está el patch que corresponda. Bot Telegram Inmobiliaria y Bot Prueba Panel.
 *
 * Uso: node scripts/sync-snippets-n8n.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WORKFLOWS = ['8JoSfkcn3pE1f0av', 'jXXuEXEwtAKvwHHx', 'Bot Prueba Panel'];
const SNIPPETS = ['matias-pulir.js', 'matias-fichas.js', 'humanize-voz.js'];
/** De humanize-voz solo estas: otras (aflojarTildesConversacional) las reescribió un patch en n8n. */
const SOLO = { 'humanize-voz.js': ['armarDetallePropiedadRico', 'resolverIdUltimaPropiedad', 'resolverIdPorAtributo', 'pideDetallePropiedad'] };

/** Declaraciones de primer nivel: `function x(` hasta "\n}\n"; `const X =` hasta el primer ";\n". */
function bloques(src) {
  const out = new Map();
  const re = /^(?:function (\w+)\(|const (\w+) =)/gm;
  let m;
  while ((m = re.exec(src))) {
    const nombre = m[1] || m[2];
    const fin = m[1] ? src.indexOf('\n}\n', m.index) + 3 : src.indexOf(';\n', m.index) + 2;
    if (fin > m.index) out.set(nombre, src.slice(m.index, fin));
  }
  return out;
}

function sincronizar(code, libs) {
  const cambios = [];
  let c = code;
  for (const [nombre, nuevo] of libs) {
    const re = new RegExp('^(?:function ' + nombre + '\\(|const ' + nombre + ' =)', 'm');
    const hit = re.exec(c);
    if (!hit) continue;
    const esFn = hit[0].startsWith('function');
    const fin = esFn ? c.indexOf('\n}\n', hit.index) + 3 : c.indexOf(';\n', hit.index) + 2;
    if (fin <= hit.index) continue;
    if (c.slice(hit.index, fin) === nuevo) continue;
    c = c.slice(0, hit.index) + nuevo + c.slice(fin);
    cambios.push(nombre);
  }
  return { code: c, cambios };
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
    const libs = new Map();
    for (const f of SNIPPETS) {
      for (const [k, v] of bloques(fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', f), 'utf8'))) {
        if (!SOLO[f] || SOLO[f].includes(k)) libs.set(k, v);
      }
    }
    for (const target of WORKFLOWS) {
      const wf = await load(key, target);
      const ch = [];
      for (const n of wf.nodes) {
        if (typeof n.parameters?.jsCode !== 'string') continue;
        const r = sincronizar(n.parameters.jsCode, libs);
        if (!r.cambios.length) continue;
        try {
          new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + r.code + '\n}');
        } catch (e) {
          throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
        }
        n.parameters.jsCode = r.code;
        ch.push(`${n.name}: ${r.cambios.join(', ')}`);
      }
      console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
      if (DEPLOY && ch.length) await save(key, wf);
    }
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/sync-snippets-n8n.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { bloques, sincronizar };
