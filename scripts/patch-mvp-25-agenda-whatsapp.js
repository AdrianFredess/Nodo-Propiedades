#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 25: la Agenda también le escribe al cliente de WhatsApp (Evolution, fase 23).
 *
 *  - PANEL-08 Agenda: al confirmar un turno, el cliente de WhatsApp recibe el mismo
 *    "Te confirmo la visita…" que ya recibía el de Telegram.
 *  - CITA-02 Recordatorio Visita: el recordatorio del día anterior sale por el canal de cada
 *    cliente (scripts/snippets/cita-recordatorio.js decide el canal).
 *
 * Uso: node scripts/patch-mvp-25-agenda-whatsapp.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const EVO_HEADERS = { parameters: [{ name: 'apikey', value: '={{ $env.EVOLUTION_API_KEY }}' }] };
const EVO_URL = "={{ ($env.EVOLUTION_API_URL || 'http://host.docker.internal:8080') + '/message/sendText/' + ($env.EVOLUTION_INSTANCE || 'nodo-propiedades') }}";
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'cita-recordatorio.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '\n');

function evoNode(http, name, position, numero, texto) {
  return {
    id: crypto.randomUUID(),
    name,
    type: http.type,
    typeVersion: http.typeVersion,
    position,
    onError: 'continueRegularOutput',
    parameters: {
      method: 'POST',
      url: EVO_URL,
      sendHeaders: true,
      headerParameters: EVO_HEADERS,
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({ number: String(${numero}).replace(/\\D/g, ''), text: ${texto}, delay: 1500 }) }}`,
      options: { timeout: 20000 },
    },
  };
}

function ifNode(tpl, name, position, expr) {
  return {
    id: crypto.randomUUID(),
    name,
    type: tpl.type,
    typeVersion: tpl.typeVersion,
    position,
    parameters: {
      conditions: {
        combinator: 'and',
        options: { version: 2, typeValidation: 'loose', caseSensitive: true, leftValue: '' },
        conditions: [{ id: crypto.randomUUID(), leftValue: `={{ ${expr} }}`, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
      },
      options: {},
    },
  };
}

function patchAgenda(wf) {
  if (wf.nodes.some((n) => n.name === 'Evolution Confirmar Cliente')) return [];
  const act = wf.nodes.find((n) => n.name === 'Actualizar Turno');
  const tplIf = wf.nodes.find((n) => n.name === 'IF Avisar Cliente');
  const http = wf.nodes.find((n) => n.type.endsWith('.httpRequest'));
  const A = "$('Procesar Agenda').first().json";
  const esWa = `${A}.action === 'confirmar' && (String(${A}.update.canal || '').toLowerCase() === 'whatsapp' || (!${A}.update.canal && /^549\\d{8,11}$/.test(String(${A}.chat_id || ''))))`;
  const [x, y] = act.position;
  wf.nodes.push(
    ifNode(tplIf, 'IF Avisar WhatsApp', [x + 220, y + 440], esWa),
    evoNode(http, 'Evolution Confirmar Cliente', [x + 440, y + 440], `${A}.chat_id`, `${A}.texto_cliente`),
  );
  wf.connections['Actualizar Turno'].main[0].push({ node: 'IF Avisar WhatsApp', type: 'main', index: 0 });
  wf.connections['IF Avisar WhatsApp'] = { main: [[{ node: 'Evolution Confirmar Cliente', type: 'main', index: 0 }], []] };
  return ['PANEL-08: confirmación por WhatsApp'];
}

function patchRecordatorio(wf) {
  const ch = [];
  const elegir = wf.nodes.find((n) => n.name === 'Elegir Recordatorios');
  const code = elegir.parameters.jsCode;
  const i = code.indexOf("\nconst sd = $getWorkflowStaticData('global');");
  const nuevo = LIB + code.slice(i);
  if (code !== nuevo) {
    elegir.parameters.jsCode = nuevo;
    ch.push('CITA-02: elige el canal de cada cliente');
  }
  if (!wf.nodes.some((n) => n.name === 'IF Es WhatsApp')) {
    const tg = wf.nodes.find((n) => n.name === 'Telegram Recordar Visita');
    const http = { type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2 };
    const tplIf = { type: 'n8n-nodes-base.if', typeVersion: 2.2 };
    const [x, y] = tg.position;
    tg.position = [x + 220, y];
    wf.nodes.push(ifNode(tplIf, 'IF Es WhatsApp', [x, y], "$json.canal === 'whatsapp'"), evoNode(http, 'Evolution Recordar Visita', [x + 220, y + 200], '$json.chat_id', '$json.texto'));
    wf.connections['Elegir Recordatorios'] = { main: [[{ node: 'IF Es WhatsApp', type: 'main', index: 0 }]] };
    wf.connections['IF Es WhatsApp'] = {
      main: [[{ node: 'Evolution Recordar Visita', type: 'main', index: 0 }], [{ node: 'Telegram Recordar Visita', type: 'main', index: 0 }]],
    };
    ch.push('CITA-02: recordatorio por WhatsApp');
  }
  return ch;
}

async function guardar(key, wf) {
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } });
  } finally {
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error(`${wf.name}: no se pudo reactivar: ` + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(`${wf.name}: ` + put.raw.slice(0, 300));
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  for (const [nombre, fn] of [
    ['PANEL-08 Agenda', patchAgenda],
    ['CITA-02 Recordatorio Visita', patchRecordatorio],
  ]) {
    const ref = list.find((w) => w.name === nombre);
    if (!ref) {
      console.log(`${nombre}: no existe`);
      continue;
    }
    const wf = (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json;
    const ch = fn(wf);
    for (const n of wf.nodes) if (typeof n.parameters?.jsCode === 'string') new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
    console.log(`${nombre}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
    if (DEPLOY && ch.length) await guardar(key, wf);
  }
  console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-25-agenda-whatsapp.js --deploy');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
