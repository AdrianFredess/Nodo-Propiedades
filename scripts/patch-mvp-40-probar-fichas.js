#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 40: Probar muestra saludo + fichas (como en WhatsApp/Telegram).
 *
 * El panel solo recibía respuesta_bot (texto corto) y nunca las fichas; en TG/WA
 * las manda Preparar Fotos. Acá armamos texto + fichas en el JSON del webhook.
 *
 * Uso: node scripts/patch-mvp-40-probar-fichas.js [--deploy]
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WF_ID = 'ajLuK7DNMqnJdogw';
const DISK = path.join(ROOT, 'workflows/Bot Prueba Panel.json');
const id = () => crypto.randomUUID();

function extractPropMedia(wf) {
  const n = (wf.nodes || []).find((x) => x.name === 'Preparar Fotos Propiedad');
  const code = String(n?.parameters?.jsCode || '');
  const i = code.indexOf('const PROP_MEDIA = ');
  if (i < 0) throw new Error('no hallé PROP_MEDIA en Preparar Fotos');
  const start = code.indexOf('{', i);
  let depth = 0;
  let end = -1;
  for (let p = start; p < code.length; p++) {
    const c = code[p];
    if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        end = p;
        break;
      }
    }
  }
  if (end < 0) throw new Error('PROP_MEDIA mal cerrado');
  return code.slice(start, end + 1);
}

function armarCode(propMediaLiteral) {
  return `/* mvp-40: respuesta del panel = texto + fichas */
const PROP_MEDIA = ${propMediaLiteral};
const base = $('Parsear Respuesta Base').first().json || {};
let temp = '';
let deriv = 'A';
let motivo = '';
try {
  const p = $('Parsear Respuesta').first().json || {};
  temp = String(p.temperatura || '');
  deriv = String(p.derivacion_categoria || 'A');
  motivo = String(p.derivacion_motivo || '');
} catch (e) {}

let ids = [];
try {
  ids = JSON.parse(base.propiedades_mostrar || '[]');
} catch (e) {
  ids = [];
}
if (!Array.isArray(ids)) ids = [];

const usd = (n) =>
  'USD ' + String(Math.round(Number(n) || 0)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, '.');

const fichas = [];
for (const raw of ids.slice(0, 3)) {
  const pid = String(raw || '').trim().toUpperCase();
  const f = PROP_MEDIA[pid];
  if (!f) continue;
  const precio = f.precioUsd ? usd(f.precioUsd) : String(f.precio || '').trim();
  fichas.push({
    id: pid,
    titulo: String(f.titulo || f.caption || pid),
    precio,
    operacion: String(f.operacion || 'Venta'),
    descripcion: String(f.descripcion || '').trim(),
    foto: Array.isArray(f.fotos) && f.fotos[0] ? String(f.fotos[0]) : '',
    link: String(f.linkFicha || ''),
  });
}

const saludo = String(base.respuesta_bot || '').trim();
const cierre = String(base.mensaje_cierre || '').trim();
let extras = [];
try {
  extras = JSON.parse(base.mensajes_extra || '[]');
} catch (e) {
  extras = [];
}
if (!Array.isArray(extras)) extras = [];
const extrasTxt = extras
  .map((x) => String(x || '').trim())
  .filter(Boolean)
  .join('\\n\\n');
// Si no hay fichas, dejamos el texto completo (+ burbujas de detalle); si hay, el panel las muestra aparte.
const respuesta = [saludo, extrasTxt, fichas.length ? '' : cierre]
  .filter(Boolean)
  .join('\\n\\n');

return [
  {
    json: {
      ok: true,
      respuesta,
      // Cierre comercial solo con listado (2+). En detalle de una sobra.
      cierre: fichas.length >= 2 ? cierre : '',
      fichas,
      propiedades_mostrar: ids.slice(0, 3),
      temperatura: temp,
      derivacion: deriv,
      motivo,
      chat_id: String(base.chat_id || ''),
    },
  },
];
`;
}

function settingsKeep(wf) {
  const settings = { executionOrder: 'v1' };
  for (const k of [
    'saveDataErrorExecution',
    'saveDataSuccessExecution',
    'saveManualExecutions',
    'saveExecutionProgress',
    'callerPolicy',
    'availableInMCP',
  ]) {
    if (wf.settings?.[k] !== undefined) settings[k] = wf.settings[k];
  }
  return settings;
}

function patch(wf) {
  const cambios = [];
  const propMedia = extractPropMedia(wf);
  const by = Object.fromEntries((wf.nodes || []).map((n) => [n.name, n]));
  const debe = by['IF Debe Responder TG'];
  const resp = by['Responder Panel Prueba'];
  if (!debe || !resp) throw new Error('faltan IF Debe / Responder Panel Prueba');

  let armar = by['Armar Respuesta Panel'];
  if (!armar) {
    armar = {
      id: id(),
      name: 'Armar Respuesta Panel',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [debe.position[0] + 220, debe.position[1]],
      parameters: { jsCode: armarCode(propMedia) },
    };
    wf.nodes.push(armar);
    cambios.push('añadió Armar Respuesta Panel');
  } else {
    armar.parameters.jsCode = armarCode(propMedia);
    cambios.push('actualizó Armar Respuesta Panel');
  }

  resp.parameters = {
    respondWith: 'json',
    responseBody: '={{ JSON.stringify($json) }}',
    options: {},
  };
  cambios.push('Responder usa JSON armado');

  wf.connections['IF Debe Responder TG'] = {
    main: [[{ node: 'Armar Respuesta Panel', type: 'main', index: 0 }], []],
  };
  wf.connections['Armar Respuesta Panel'] = {
    main: [[{ node: 'Responder Panel Prueba', type: 'main', index: 0 }]],
  };
  cambios.push('IF Debe → Armar → Responder');

  const wh = by['Webhook Panel Prueba'];
  if (wh?.parameters) {
    wh.parameters.options = wh.parameters.options || {};
    wh.parameters.options.allowedOrigins = 'http://localhost:5173, http://127.0.0.1:5173';
  }

  return cambios;
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-40-probar-fichas ===');
  if (fs.existsSync(DISK)) {
    const local = JSON.parse(fs.readFileSync(DISK, 'utf8'));
    const c = patch(local);
    fs.writeFileSync(DISK, JSON.stringify(local, null, 2) + '\n');
    console.log('disk:', c.join(' · '));
  }
  if (!DEPLOY) {
    console.log('Modo prueba. Para aplicar: node scripts/patch-mvp-40-probar-fichas.js --deploy');
    return;
  }
  const key = apiKey();
  const live = (await request('GET', `/api/v1/workflows/${WF_ID}`, key)).json;
  const cambios = patch(live);
  await request('POST', `/api/v1/workflows/${WF_ID}/deactivate`, key);
  try {
    const put = await request('PUT', `/api/v1/workflows/${WF_ID}`, key, {
      name: live.name,
      nodes: live.nodes,
      connections: live.connections,
      settings: settingsKeep(live),
      staticData: live.staticData ?? undefined,
    });
    if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  } finally {
    const a = await request('POST', `/api/v1/workflows/${WF_ID}/activate`, key);
    if (a.status >= 400) console.error('¡OJO! no se reactivó Bot Prueba');
  }
  for (const c of cambios) console.log('·', c);
  console.log('deploy OK');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
