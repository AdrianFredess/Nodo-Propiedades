#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 23: Matías por WhatsApp sin la API de Meta (para el video).
 *
 * Meta bloqueó el acceso a la API de la app ("API access blocked"), así que WhatsApp entra
 * por Evolution API (docker-compose.evolution.yml), que se vincula a un WhatsApp con un QR.
 * No es oficial: sirve para la demo, con pocos mensajes y SOLO a números permitidos
 * (WA_DEMO_PERMITIDOS). A cualquier otro número no le contesta.
 *
 * Crea "WA-01 Bot WhatsApp (Evolution)" copiando "Bot Prueba Panel" (el mismo Matías que
 * Telegram, con las mismas planillas y reglas) y le cambia la entrada y la salida:
 *  - Entrada: webhook de Evolution → "Normalizar Evolution" (solo mensajes de texto de
 *    números permitidos; ignora grupos, estados y lo que manda el propio número).
 *  - Ráfagas: espera 5 s y contesta una vez (los mismos nodos de la fase 20).
 *  - Salida: apenas está la respuesta, "Armar Envío WA" arma texto, fichas (foto + datos) y
 *    cierre, y "Evolution Enviar" los manda en orden, con "escribiendo…" antes de cada uno.
 *  - Planillas y panel: canal "whatsapp" (el cliente aparece como whatsapp:549…).
 *  - Aviso a Ventas por Telegram, como en el bot de Telegram.
 *
 * Uso: node scripts/patch-mvp-23-whatsapp-evolution.js [--deploy]   (idempotente: si ya
 * existe, lo rehace desde Bot Prueba Panel conservando su id y su webhook)
 */
const crypto = require('crypto');
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { patch: patchHumano } = require('./patch-mvp-20-humano');

const DEPLOY = process.argv.includes('--deploy');
const NOMBRE = 'WA-01 Bot WhatsApp (Evolution)';
const RUTA = 'evolution-whatsapp';

const QUITAR = [
  'Webhook Panel Prueba',
  'Check Panel Auth',
  'IF Panel Auth OK',
  'Responder Auth Fail',
  'Normalizar Panel Prueba',
  'Responder Panel Prueba',
  'IF Debe Responder TG',
  'Mostrar escribiendo',
];

const NORMALIZAR = String.raw`/* mvp-23: mensaje de Evolution → el formato de Telegram que espera el resto del flujo. */
const b = ($input.first().json || {}).body || {};
if (String(b.event || '').toLowerCase() !== 'messages.upsert') return [];
const d = b.data || {};
const key = d.key || {};
if (key.fromMe) return [];
const jid = String(key.remoteJid || '');
if (/@g\.us$|@broadcast$|@newsletter$/.test(jid)) return [];
const pn = [jid, key.remoteJidAlt, key.senderPn, d.senderPn]
  .map((x) => String(x || ''))
  .find((x) => /@s\.whatsapp\.net$/.test(x)) || '';
const tel = pn.replace(/@.*/, '').replace(/\D/g, '');
if (!tel) return [];
const permitidos = String($env.WA_DEMO_PERMITIDOS || '')
  .split(/[,;\s]+/)
  .map((x) => x.replace(/\D/g, ''))
  .filter((x) => x.length >= 8);
const permitido = permitidos.some((p) => tel === p || tel.endsWith(p) || p.endsWith(tel));
if (!permitido) return [];
const m = d.message || {};
const text = String(m.conversation || (m.extendedTextMessage || {}).text || (m.imageMessage || {}).caption || '').trim();
// mvp-36: "fredes" → "Fredes"; sin emojis.
const nombreRaw = String(d.pushName || '').replace(/[^\p{L}\p{M}' .-]/gu, ' ').replace(/\s+/g, ' ').trim();
const nombre = (nombreRaw || 'Cliente').replace(/(^|[\s'-])(\p{Ll})/gu, (m, a, c) => a + c.toUpperCase());
const ts = Number(d.messageTimestamp || Math.floor(Date.now() / 1000));
let h = 0;
for (const c of String(key.id || Date.now())) h = (h * 31 + c.charCodeAt(0)) >>> 0;
const updateId = ts * 1000 + (h % 1000);
if (!text) return [{ json: { sin_texto: true, numero: tel } }];
return [
  {
    json: {
      update_id: updateId,
      message: {
        message_id: updateId,
        chat: { id: Number(tel), type: 'private' },
        from: { id: Number(tel), is_bot: false, first_name: nombre },
        text,
        date: ts,
      },
    },
  },
];`;

function armarEnvio(propMediaLinea) {
  return (
    '/* mvp-23: lo que Matías le manda por WhatsApp, en orden. */\n' +
    propMediaLinea +
    '\n' +
    String.raw`const b = $('Parsear Respuesta Base').first().json || {};
if (b.skip_reply) return [];
const numero = String(b.chat_id || '').replace(/\D/g, '');
if (!numero) return [];
const espera = (t) => Math.max(1200, Math.min(4000, String(t).length * 35));
const out = [];
const texto = String(b.respuesta_bot || '').trim();
const partes = texto ? texto.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean) : [];
for (const p of partes.length > 3 ? [partes[0], partes[1], partes.slice(2).join('\n\n')] : partes) {
  out.push({ tipo: 'texto', numero, texto: p, delay: espera(p) });
}
let ids = [];
try {
  ids = JSON.parse(b.propiedades_mostrar || '[]');
} catch (e) {
  ids = [];
}
const usd = (n) => 'USD ' + String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
for (const raw of (Array.isArray(ids) ? ids : []).slice(0, 3)) {
  const id = String(raw || '').trim().toUpperCase();
  const f = PROP_MEDIA[id];
  if (!f || !Array.isArray(f.fotos) || !f.fotos.length) continue;
  const precio = f.precioUsd ? usd(f.precioUsd) : String(f.precio || '').trim();
  const lineas = ['*' + (f.titulo || f.caption || id) + '*', [f.operacion || 'Venta', precio].filter(Boolean).join(': ')];
  if (f.descripcion) lineas.push(String(f.descripcion).trim());
  if (f.linkFicha && !/\/\/(localhost|127\.0\.0\.1)/.test(f.linkFicha)) lineas.push('Ficha: ' + f.linkFicha);
  out.push({ tipo: 'imagen', numero, url: f.fotos[0], caption: lineas.join('\n'), delay: 1500 });
}
let extra = b.mensajes_extra;
try { if (typeof extra === 'string') extra = JSON.parse(extra || '[]'); } catch (e) { extra = []; }
if (!Array.isArray(extra)) extra = [];
for (const e of extra) if (String(e || '').trim()) out.push({ tipo: 'texto', numero, texto: String(e).trim(), delay: espera(e) });
const cierre = String(b.mensaje_cierre || '').trim();
if (cierre) out.push({ tipo: 'texto', numero, texto: cierre, delay: espera(cierre) });
return out.map((j) => ({ json: j }));`
  );
}

const EVO_HEADERS = { parameters: [{ name: 'apikey', value: '={{ $env.EVOLUTION_API_KEY }}' }] };
const EVO_BASE = "$env.EVOLUTION_API_URL || 'http://host.docker.internal:8080'";
const EVO_INST = "($env.EVOLUTION_INSTANCE || 'nodo-propiedades')";

function construir(prueba, httpTpl, codeTpl, ifTpl, webhookTpl) {
  const wf = JSON.parse(JSON.stringify(prueba));
  const id = () => crypto.randomUUID();
  wf.name = NOMBRE;
  const quitar = new Set(QUITAR);
  wf.nodes = wf.nodes.filter((n) => !quitar.has(n.name));
  for (const n of wf.nodes) {
    n.id = id();
    if (n.webhookId) n.webhookId = id();
  }
  for (const k of Object.keys(wf.connections)) {
    if (quitar.has(k)) {
      delete wf.connections[k];
      continue;
    }
    for (const out of wf.connections[k].main || []) {
      if (!out) continue;
      for (let i = out.length - 1; i >= 0; i--) if (quitar.has(out[i].node)) out.splice(i, 1);
    }
  }
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  const idem = by['Idempotencia update_id'];
  const base = by['Parsear Respuesta Base'];
  const groq = by['HTTP Groq'];
  const [x, y] = idem.position;
  const link = (a, b, i = 0) => {
    wf.connections[a] = wf.connections[a] || { main: [] };
    while (wf.connections[a].main.length <= i) wf.connections[a].main.push([]);
    if (!wf.connections[a].main[i].some((e) => e.node === b)) wf.connections[a].main[i].push({ node: b, type: 'main', index: 0 });
  };

  // Entrada
  wf.nodes.push(
    {
      id: id(),
      name: 'Webhook Evolution',
      type: webhookTpl.type,
      typeVersion: webhookTpl.typeVersion,
      position: [x - 660, y],
      webhookId: id(),
      parameters: { httpMethod: 'POST', path: RUTA, responseMode: 'onReceived', options: {} },
    },
    { id: id(), name: 'Normalizar Evolution', type: codeTpl.type, typeVersion: codeTpl.typeVersion, position: [x - 440, y], parameters: { jsCode: NORMALIZAR } },
    {
      id: id(),
      name: 'IF Tiene Texto',
      type: ifTpl.type,
      typeVersion: ifTpl.typeVersion,
      position: [x - 220, y],
      parameters: {
        conditions: {
          combinator: 'and',
          conditions: [{ id: id(), leftValue: '={{ Boolean($json.sin_texto) }}', rightValue: true, operator: { type: 'boolean', operation: 'notEquals' } }],
          options: { version: 2, typeValidation: 'loose' },
        },
      },
    },
    {
      id: id(),
      name: 'Evolution Pedir Texto',
      type: httpTpl.type,
      typeVersion: httpTpl.typeVersion,
      position: [x - 220, y + 220],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: `={{ (${EVO_BASE}) + '/message/sendText/' + ${EVO_INST} }}`,
        sendHeaders: true,
        headerParameters: EVO_HEADERS,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: "={{ JSON.stringify({ number: $json.numero, text: 'Por ahora leo solo mensajes escritos. ¿Me lo mandás por texto?', delay: 1500 }) }}",
        options: { timeout: 15000 },
      },
    },
  );
  link('Webhook Evolution', 'Normalizar Evolution');
  link('Normalizar Evolution', 'IF Tiene Texto');
  link('IF Tiene Texto', 'Idempotencia update_id', 0);
  link('IF Tiene Texto', 'Evolution Pedir Texto', 1);

  // "Escribiendo…" mientras piensa: rama lateral antes de HTTP Groq (como en Telegram).
  const escribiendo = {
    id: id(),
    name: 'Evolution Escribiendo',
    type: httpTpl.type,
    typeVersion: httpTpl.typeVersion,
    position: [groq.position[0], groq.position[1] - 180],
    onError: 'continueRegularOutput',
    parameters: {
      method: 'POST',
      url: `={{ (${EVO_BASE}) + '/chat/sendPresence/' + ${EVO_INST} }}`,
      sendHeaders: true,
      headerParameters: EVO_HEADERS,
      sendBody: true,
      specifyBody: 'json',
      jsonBody: "={{ JSON.stringify({ number: String($('Set Variables').first().json.chat_id || ''), presence: 'composing', delay: 15000 }) }}",
      // No esperar los 15 s: Evolution sigue mostrando "escribiendo…" aunque cortemos.
      options: { timeout: 1200, response: { response: { neverError: true } } },
    },
  };
  wf.nodes.push(escribiendo);
  for (const [src, c] of Object.entries(wf.connections)) {
    for (const out of c.main || []) {
      if (out && out.some((e) => e.node === 'HTTP Groq') && !out.some((e) => e.node === escribiendo.name)) {
        out.unshift({ node: escribiendo.name, type: 'main', index: 0 });
      }
    }
    void src;
  }

  // Salida: apenas está la respuesta (sin esperar al clasificador).
  const pf = by['Preparar Fotos Propiedad'].parameters.jsCode;
  const i = pf.indexOf('const PROP_MEDIA = ');
  const propMedia = pf.slice(i, pf.indexOf('\n', i));
  wf.nodes.push(
    { id: id(), name: 'Armar Envío WA', type: codeTpl.type, typeVersion: codeTpl.typeVersion, position: [base.position[0] + 220, base.position[1] - 260], parameters: { jsCode: armarEnvio(propMedia) } },
    {
      id: id(),
      name: 'Evolution Enviar',
      type: httpTpl.type,
      typeVersion: httpTpl.typeVersion,
      position: [base.position[0] + 440, base.position[1] - 260],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: `={{ (${EVO_BASE}) + ($json.tipo === 'imagen' ? '/message/sendMedia/' : '/message/sendText/') + ${EVO_INST} }}`,
        sendHeaders: true,
        headerParameters: EVO_HEADERS,
        sendBody: true,
        specifyBody: 'json',
        jsonBody:
          "={{ JSON.stringify($json.tipo === 'imagen' ? { number: $json.numero, mediatype: 'image', mimetype: 'image/jpeg', media: $json.url, caption: $json.caption, delay: $json.delay } : { number: $json.numero, text: $json.texto, delay: $json.delay }) }}",
        options: { timeout: 30000, batching: { batch: { batchSize: 1, batchInterval: 400 } } },
      },
    },
  );
  link('Parsear Respuesta Base', 'Armar Envío WA');
  link('Armar Envío WA', 'Evolution Enviar');

  // Planillas y panel: canal whatsapp.
  for (const n of wf.nodes) {
    if (!/googleSheets|httpRequest/.test(n.type) || !n.parameters) continue;
    const antes = JSON.stringify(n.parameters);
    const despues = antes.split('"telegram"').join('"whatsapp"').split("'telegram:'").join("'whatsapp:'").split("'telegram'").join("'whatsapp'");
    if (despues !== antes) n.parameters = JSON.parse(despues);
  }
  // El link del formulario de visita dice de qué canal viene.
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode === 'string' && n.parameters.jsCode.includes("'&canal=telegram'")) {
      n.parameters.jsCode = n.parameters.jsCode.split("'&canal=telegram'").join("'&canal=whatsapp'");
    }
  }
  // Los nodos que leían el disparador del panel ("Normalizar Panel Prueba", que se quita)
  // pasan a leer el de Evolution. Si no, el primer mensaje corta en "Transcribir Audio TG".
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode === 'string' && n.parameters.jsCode.includes("$('Normalizar Panel Prueba')")) {
      n.parameters.jsCode = n.parameters.jsCode.split("$('Normalizar Panel Prueba')").join("$('Normalizar Evolution')");
    }
  }
  // Aviso a Ventas: al grupo (no al chat personal) y diciendo que viene de WhatsApp.
  const alerta = wf.nodes.find((n) => n.name === 'Telegram Alerta Owner');
  if (alerta) {
    alerta.parameters.chatId = '={{ $env.OWNER_TELEGRAM_CHAT_ID }}';
    alerta.parameters.text = String(alerta.parameters.text).replace(/^=\{\{ /, "={{ '📱 WhatsApp\\n' + ");
    delete alerta.disabled;
  }

  // Ráfagas (fase 20): Idempotencia → Registrar → Esperar → Resolver → Juntar → Set Variables.
  patchHumano(wf, true);
  wf.settings = { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' };
  return wf;
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const pruebaRef = list.find((w) => w.name === 'Bot Prueba Panel');
  if (!pruebaRef) throw new Error('No existe Bot Prueba Panel');
  const prueba = (await request('GET', `/api/v1/workflows/${pruebaRef.id}`, key)).json;
  const tpl = (n) => prueba.nodes.find((x) => x.name === n);
  const wf = construir(prueba, tpl('HTTP Leer Config Bot'), tpl('Idempotencia update_id'), tpl('IF Es Start'), tpl('Webhook Panel Prueba'));
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
  }
  const existe = list.find((w) => w.name === NOMBRE);
  console.log(`${NOMBRE}: ${existe ? 'se rehace' : 'se crea'} (${wf.nodes.length} nodos, webhook /webhook/${RUTA})`);
  if (!DEPLOY) return console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-23-whatsapp-evolution.js --deploy');
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: wf.settings };
  let wfId = existe && existe.id;
  if (wfId) {
    const actual = (await request('GET', `/api/v1/workflows/${wfId}`, key)).json;
    const hookViejo = actual.nodes.find((n) => n.name === 'Webhook Evolution');
    if (hookViejo) body.nodes.find((n) => n.name === 'Webhook Evolution').webhookId = hookViejo.webhookId;
    await request('POST', `/api/v1/workflows/${wfId}/deactivate`, key);
    const put = await request('PUT', `/api/v1/workflows/${wfId}`, key, body);
    if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  } else {
    const post = await request('POST', '/api/v1/workflows', key, body);
    if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
    wfId = post.json.id;
  }
  const act = await request('POST', `/api/v1/workflows/${wfId}/activate`, key);
  if (act.status >= 400) throw new Error('No se pudo prender: ' + act.raw.slice(0, 300));
  console.log(`Listo (${wfId}).`);
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { construir, NORMALIZAR, armarEnvio };
