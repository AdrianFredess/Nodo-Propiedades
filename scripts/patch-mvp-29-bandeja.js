#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 29: "PANEL-10 Bandeja" — los chats en el panel, como la bandeja de NODO OMNICRM.
 *
 *   GET  /webhook/panel-bandeja         → lista de chats (memoria del bot, Hoja 1) con quién
 *                                         escribió cada mensaje (cliente, IA o asesor) y si la IA
 *                                         está activa.
 *   POST /webhook/panel-bandeja-accion  → { accion:'ia', chat_id, activa } prende o pausa la IA;
 *                                         { accion:'enviar', chat_id, texto } le escribe al cliente
 *                                         por su canal (Telegram o WhatsApp/Evolution), lo guarda
 *                                         en la memoria del bot como del asesor y pausa la IA.
 * Los dos piden el token del panel (X-Panel-Token). La lógica está en scripts/snippets/bandeja.js.
 * Necesita patch-28 (los bots respetan la pausa manual y 'activa').
 *
 * Uso: node scripts/patch-mvp-29-bandeja.js [--deploy]   (idempotente: si existe, lo actualiza)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { IDS } = require('./patch-mvp-f1-planillas');

const DEPLOY = process.argv.includes('--deploy');
const NOMBRE = 'PANEL-10 Bandeja';
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'bandeja.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '\n');

const CODE = {
  armar:
    LIB +
    String.raw`
const items = $input.all().map((i) => i.json || {});
const fallo = items.find((r) => r.error);
const out = armarBandeja(items);
return [{ json: {
  generatedAt: new Date().toISOString(),
  conversaciones: out.conversaciones,
  ...(fallo ? { warning: 'No se pudo leer la planilla de Google. Si venció el permiso, reconectalo en n8n.' } : {}),
} }];`,
  validar:
    LIB +
    String.raw`
const root = $input.first().json || {};
const body = root.body && typeof root.body === 'object' ? root.body : {};
return [{ json: validarAccion(body) }];`,
  preparar:
    LIB +
    String.raw`
const pedido = $('Validar Accion').first().json;
const rows = $input.all().map((i) => i.json || {});
const row = rows.find((r) => String(r.chat_id || '').trim() === pedido.chat_id);
return [{ json: prepararAccion(pedido, row, Date.now()) }];`,
  resultado:
    LIB +
    String.raw`
const p = $('Preparar Accion').first().json;
if (p.accion !== 'enviar') return [{ json: p }];
const raw = $input.first().json || {};
const ok = envioOk(p.canal, raw);
return [{ json: ok ? p : { ...p, ok: false, error: 'no_salio', detalle: String((raw.error && (raw.error.message || raw.error)) || raw.message || '').slice(0, 200) } }];`,
  eventos: String.raw`
const p = $('Resultado Envio').first().json;
const ev = [{ type: 'lead.updated', payload: { chatId: p.chat_id, leadId: p.canal + ':' + p.chat_id, botPaused: p.bot_paused === 'si', iaModo: p.bot_paused, source: 'bandeja' } }];
if (p.accion === 'enviar') ev.unshift({ type: 'chat.message', payload: { chatId: p.chat_id, leadId: p.canal + ':' + p.chat_id, text: p.texto, side: 'asesor', ts: p.ts, source: 'bandeja' } });
return ev.map((json) => ({ json }));`,
};

const RESP_OK =
  "={{ JSON.stringify({ ok: true, accion: $('Resultado Envio').first().json.accion, chat_id: $('Resultado Envio').first().json.chat_id, ia: $('Resultado Envio').first().json.bot_paused === 'si' ? 'pausada' : 'activa', ts: $('Resultado Envio').first().json.ts }) }}";

function construir(t) {
  const id = () => crypto.randomUUID();
  const clone = (n, name, position, extra = {}) => ({
    ...JSON.parse(JSON.stringify(n)),
    id: id(),
    name,
    position,
    ...extra,
  });
  const code = (name, position, jsCode) => ({
    id: id(),
    name,
    type: 'n8n-nodes-base.code',
    typeVersion: t.codeVersion,
    position,
    parameters: { jsCode },
  });
  const iff = (name, position, left, op = { type: 'boolean', operation: 'true', singleValue: true }, right = '') => ({
    id: id(),
    name,
    type: 'n8n-nodes-base.if',
    typeVersion: t.ifVersion,
    position,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        combinator: 'and',
        conditions: [{ id: id(), leftValue: left, rightValue: right, operator: op }],
      },
      options: {},
    },
  });
  const hoja1Leer = (name, position, filtro) => ({
    id: id(),
    name,
    type: t.sheets.type,
    typeVersion: t.sheets.typeVersion,
    position,
    credentials: t.sheets.credentials,
    alwaysOutputData: true,
    onError: 'continueRegularOutput',
    parameters: {
      resource: 'sheet',
      operation: 'read',
      documentId: { __rl: true, mode: 'id', value: IDS.historial },
      sheetName: { __rl: true, mode: 'name', value: 'Hoja 1' },
      ...(filtro ? { filtersUI: { values: [{ lookupColumn: 'chat_id', lookupValue: filtro }] } } : {}),
      options: { dataLocationOnSheet: { values: { rangeDefinition: 'specifyRangeA1', range: 'A:ZZ' } } },
    },
  });
  const sheetsGuardar = (name, position, doc, sheet, operation, value) => ({
    id: id(),
    name,
    type: t.sheets.type,
    typeVersion: t.sheets.typeVersion,
    position,
    credentials: t.sheets.credentials,
    onError: 'continueRegularOutput',
    alwaysOutputData: true,
    parameters: {
      operation,
      documentId: { __rl: true, mode: 'id', value: doc },
      sheetName: { __rl: true, mode: 'name', value: sheet },
      columns: { mappingMode: 'defineBelow', matchingColumns: ['chat_id'], schema: [], value },
      options: {},
    },
  });
  const R = "$('Resultado Envio').first().json";

  const nodes = [
    // ---- GET: lista de chats
    clone(t.webhook, 'Webhook Bandeja', [0, 0], {
      webhookId: id(),
      parameters: { ...t.webhook.parameters, httpMethod: 'GET', path: 'panel-bandeja' },
    }),
    clone(t.auth, 'Auth Bandeja', [220, 0]),
    clone(t.authIf, 'IF Auth Bandeja', [440, 0]),
    hoja1Leer('Leer Chats', [660, -80]),
    code('Armar Bandeja', [880, -80], CODE.armar),
    clone(t.respOk, 'Responder Bandeja', [1100, -80], {
      parameters: { ...t.respOk.parameters, respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}' },
    }),
    clone(t.respAuth, 'Responder 401 Bandeja', [660, 120]),

    // ---- POST: IA / enviar
    clone(t.webhook, 'Webhook Accion', [0, 400], {
      webhookId: id(),
      parameters: { ...t.webhook.parameters, httpMethod: 'POST', path: 'panel-bandeja-accion' },
    }),
    clone(t.auth, 'Auth Accion', [220, 400]),
    clone(t.authIf, 'IF Auth Accion', [440, 400]),
    clone(t.respAuth, 'Responder 401 Accion', [660, 560]),
    code('Validar Accion', [660, 400], CODE.validar),
    iff('IF Valida', [880, 400], '={{ $json.ok }}'),
    hoja1Leer('Leer Chat', [1100, 320], '={{ $json.chat_id }}'),
    code('Preparar Accion', [1320, 320], CODE.preparar),
    iff('IF Preparada', [1540, 320], '={{ $json.ok }}'),
    iff('IF Enviar', [1760, 240], '={{ $json.accion }}', { type: 'string', operation: 'equals' }, 'enviar'),
    iff('IF WhatsApp', [1980, 160], '={{ $json.canal }}', { type: 'string', operation: 'equals' }, 'whatsapp'),
    clone(t.evolution, 'Evolution Enviar', [2200, 80], {
      parameters: {
        ...t.evolution.parameters,
        jsonBody:
          "={{ JSON.stringify({ number: String($json.chat_id || '').replace(/\\D/g, ''), text: $json.texto, delay: 600 }) }}",
      },
      onError: 'continueRegularOutput',
    }),
    {
      id: id(),
      name: 'Telegram Enviar',
      type: t.telegram.type,
      typeVersion: t.telegram.typeVersion,
      position: [2200, 240],
      credentials: t.telegram.credentials,
      onError: 'continueRegularOutput',
      parameters: {
        resource: 'message',
        operation: 'sendMessage',
        chatId: '={{ $json.chat_id }}',
        text: '={{ $json.texto }}',
        additionalFields: { appendAttribution: false },
      },
    },
    code('Resultado Envio', [2420, 320], CODE.resultado),
    iff('IF Salio', [2640, 320], '={{ $json.ok }}'),
    sheetsGuardar('Guardar Chat', [2860, 240], IDS.historial, 'Hoja 1', 'appendOrUpdate', {
      chat_id: `={{ ${R}.chat_id }}`,
      bot_paused: `={{ ${R}.bot_paused }}`,
      historial_json: `={{ ${R}.historial_json || undefined }}`,
      ultima_actualizacion: `={{ ${R}.accion === 'enviar' ? ${R}.ts : undefined }}`,
    }),
    sheetsGuardar('Guardar Cliente', [3080, 240], IDS.crm, 'Leads_Bot', 'update', {
      chat_id: `={{ ${R}.chat_id }}`,
      bot_paused: `={{ ${R}.bot_paused }}`,
      handoff: `={{ ${R}.bot_paused === 'si' ? 'si' : undefined }}`,
    }),
    code('Armar Eventos', [3300, 240], CODE.eventos),
    clone(t.emit, 'Emitir Panel', [3520, 240], {
      parameters: { ...t.emit.parameters, jsonBody: '={{ JSON.stringify($json) }}' },
    }),
    clone(t.respOk, 'Responder OK', [3740, 240], {
      parameters: { ...t.respOk.parameters, respondWith: 'json', responseBody: RESP_OK },
    }),
    clone(t.respErr, 'Responder Error', [2860, 520], {
      parameters: {
        ...t.respErr.parameters,
        respondWith: 'json',
        responseBody: "={{ JSON.stringify({ ok: false, error: $json.error || 'error', detalle: $json.detalle || undefined }) }}",
        options: {
          ...t.respErr.parameters.options,
          responseCode: "={{ $json.error === 'no_salio' ? 502 : $json.error === 'chat_no_encontrado' ? 404 : 400 }}",
        },
      },
    }),
  ];
  // Que "Emitir Panel" mande un evento por item y "Responder OK" responda una sola vez.
  const emit = nodes.find((n) => n.name === 'Emitir Panel');
  emit.executeOnce = false;
  nodes.find((n) => n.name === 'Responder OK').executeOnce = true;

  const go = (...b) => ({ main: b.map((x) => (x ? [].concat(x).map((node) => ({ node, type: 'main', index: 0 })) : [])) });
  const connections = {
    'Webhook Bandeja': go('Auth Bandeja'),
    'Auth Bandeja': go('IF Auth Bandeja'),
    'IF Auth Bandeja': go('Leer Chats', 'Responder 401 Bandeja'),
    'Leer Chats': go('Armar Bandeja'),
    'Armar Bandeja': go('Responder Bandeja'),
    'Webhook Accion': go('Auth Accion'),
    'Auth Accion': go('IF Auth Accion'),
    'IF Auth Accion': go('Validar Accion', 'Responder 401 Accion'),
    'Validar Accion': go('IF Valida'),
    'IF Valida': go('Leer Chat', 'Responder Error'),
    'Leer Chat': go('Preparar Accion'),
    'Preparar Accion': go('IF Preparada'),
    'IF Preparada': go('IF Enviar', 'Responder Error'),
    'IF Enviar': go('IF WhatsApp', 'Resultado Envio'),
    'IF WhatsApp': go('Evolution Enviar', 'Telegram Enviar'),
    'Evolution Enviar': go('Resultado Envio'),
    'Telegram Enviar': go('Resultado Envio'),
    'Resultado Envio': go('IF Salio'),
    'IF Salio': go('Guardar Chat', 'Responder Error'),
    'Guardar Chat': go('Guardar Cliente'),
    'Guardar Cliente': go('Armar Eventos'),
    'Armar Eventos': go('Emitir Panel'),
    'Emitir Panel': go('Responder OK'),
  };
  return { name: NOMBRE, nodes, connections, settings: { executionOrder: 'v1' } };
}

async function plantillas(key) {
  const get = async (wid) => (await request('GET', `/api/v1/workflows/${wid}`, key)).json;
  const p5 = await get('2JCWQgcxk5t9tMEt');
  const bot = await get('8JoSfkcn3pE1f0av');
  const by = (wf, name) => {
    const n = wf.nodes.find((x) => x.name === name);
    if (!n) throw new Error(`falta el nodo "${name}" en ${wf.name}`);
    return n;
  };
  const code = by(p5, 'Preparar Accion');
  const ifn = by(p5, 'IF Accion Valida');
  return {
    webhook: by(p5, 'Webhook Acciones Lead'),
    auth: by(p5, 'Check Panel Auth'),
    authIf: by(p5, 'IF Panel Auth OK'),
    respAuth: by(p5, 'Responder Auth Fail'),
    respOk: by(p5, 'Responder OK'),
    respErr: by(p5, 'Responder Error'),
    emit: by(p5, 'Emit Lead Updated'),
    evolution: by(p5, 'Evolution Enviar WhatsApp'),
    telegram: by(bot, 'Telegram Responder'),
    sheets: by(bot, 'Leer Historial'),
    codeVersion: code.typeVersion,
    ifVersion: ifn.typeVersion,
  };
}

async function main() {
  loadEnv();
  const key = apiKey();
  const wf = construir(await plantillas(key));
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const prev = list.find((w) => w.name === NOMBRE);
  console.log(`${NOMBRE}: ${prev ? 'se actualiza' : 'se crea'} (GET /webhook/panel-bandeja, POST /webhook/panel-bandeja-accion), ${wf.nodes.length} nodos`);
  if (!DEPLOY) return console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-29-bandeja.js --deploy');
  let wid = prev && prev.id;
  if (prev) {
    // Mantener los webhookId para que la dirección no cambie entre despliegues.
    const viejo = (await request('GET', `/api/v1/workflows/${wid}`, key)).json;
    for (const n of wf.nodes) {
      const o = viejo.nodes.find((x) => x.name === n.name);
      if (o && o.webhookId) n.webhookId = o.webhookId;
    }
    await request('POST', `/api/v1/workflows/${wid}/deactivate`, key);
    const put = await request('PUT', `/api/v1/workflows/${wid}`, key, wf);
    if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  } else {
    const post = await request('POST', '/api/v1/workflows', key, wf);
    if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
    wid = post.json.id;
  }
  const act = await request('POST', `/api/v1/workflows/${wid}/activate`, key);
  if (act.status >= 400) throw new Error('Guardado pero apagado: ' + act.raw.slice(0, 300));
  console.log(`Listo (${wid}).`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
module.exports = { construir, CODE };
