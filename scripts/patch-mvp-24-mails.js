#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 24: avisos por mail desde tu Gmail.
 *
 * Antes los mails iban por FormSubmit, que rechaza los envíos que salen de un servidor, así
 * que no llegaba ninguno. Ahora hay un solo lugar que manda mails: "NOTIF-01 Mails"
 * (webhook interno /webhook/notif-mail, con el token del panel), que arma el mail con
 * scripts/snippets/notif-mail.js y lo manda por SMTP de Gmail con una contraseña de
 * aplicación (`pnpm mail:configurar`). Avisos:
 *  - cliente_caliente: un cliente está listo (bot de Telegram y de WhatsApp). Uno por cliente
 *    cada 12 h, aunque siga escribiendo.
 *  - visita_pedida: alguien eligió un horario en el formulario (CITA-01).
 *  - visita_confirmada: confirmaste el turno en la Agenda (PANEL-08).
 *  - cuenta_pedida / cuenta_aprobada: alguien pidió entrar al panel (ws-bridge, auth.js).
 *
 * Uso: node scripts/patch-mvp-24-mails.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const NOMBRE = 'NOTIF-01 Mails';
const URL_NOTIF = 'http://127.0.0.1:5678/webhook/notif-mail';
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'notif-mail.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '\n');

/** El destino lo escribe `pnpm mail:configurar`; vacío = no manda. */
const ARMAR = (destino) =>
  `const DESTINO = ${JSON.stringify(destino || '')}; // mail-configurar\n` +
  LIB +
  String.raw`
const j = $input.first().json || {};
const tok = String((j.headers || {})['x-panel-token'] || '');
if (!$env.PANEL_API_TOKEN || tok !== $env.PANEL_API_TOKEN) return [];
if (!DESTINO) return [];
const e = j.body || {};
// Un aviso de "cliente caliente" por cliente cada 12 h (el bot lo marca en cada mensaje).
const sd = $getWorkflowStaticData('global');
if (!sd.enviados || typeof sd.enviados !== 'object') sd.enviados = {};
const ahora = Date.now();
for (const k of Object.keys(sd.enviados)) if (ahora - sd.enviados[k] > 2 * 86400000) delete sd.enviados[k];
if (e.tipo === 'cliente_caliente') {
  const clave = 'caliente|' + String(e.canal || '') + '|' + String(e.chat_id || '');
  if (sd.enviados[clave] && ahora - sd.enviados[clave] < 12 * 3600000) return [];
  sd.enviados[clave] = ahora;
}
const m = armarMail({ ...e, panel_url: $env.PANEL_ORIGIN || 'http://localhost:5173' });
if (!m) return [];
// El aviso de cuenta aprobada va a la persona que la pidió; todo lo demás, al dueño.
const para = e.tipo === 'cuenta_aprobada' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e.para || '')) ? String(e.para) : DESTINO;
return [{ json: { desde: 'Nodo Propiedades <' + DESTINO + '>', para, asunto: m.asunto, html: m.html, texto: m.texto } }];
`;

function crearNotif(tpl) {
  const id = () => crypto.randomUUID();
  return {
    name: NOMBRE,
    nodes: [
      {
        id: id(),
        name: 'Webhook Aviso',
        type: tpl.webhook.type,
        typeVersion: tpl.webhook.typeVersion,
        position: [0, 0],
        webhookId: id(),
        parameters: { httpMethod: 'POST', path: 'notif-mail', responseMode: 'onReceived', options: {} },
      },
      { id: id(), name: 'Armar Mail', type: tpl.code.type, typeVersion: tpl.code.typeVersion, position: [240, 0], parameters: { jsCode: ARMAR('') } },
      {
        id: id(),
        name: 'Enviar Mail',
        type: 'n8n-nodes-base.emailSend',
        typeVersion: 2.1,
        position: [480, 0],
        onError: 'continueRegularOutput',
        parameters: {
          fromEmail: '={{ $json.desde }}',
          toEmail: '={{ $json.para }}',
          subject: '={{ $json.asunto }}',
          emailFormat: 'both',
          text: '={{ $json.texto }}',
          html: '={{ $json.html }}',
          options: { appendAttribution: false },
        },
      },
    ],
    connections: {
      'Webhook Aviso': { main: [[{ node: 'Armar Mail', type: 'main', index: 0 }]] },
      'Armar Mail': { main: [[{ node: 'Enviar Mail', type: 'main', index: 0 }]] },
    },
    settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' },
  };
}

/** Parámetros de un nodo HTTP que avisa a NOTIF-01. `cuerpo` es la expresión del JSON. */
function aviso(cuerpo) {
  return {
    method: 'POST',
    url: URL_NOTIF,
    sendHeaders: true,
    headerParameters: { parameters: [{ name: 'X-Panel-Token', value: '={{ $env.PANEL_API_TOKEN || "" }}' }] },
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify(${cuerpo}) }}`,
    options: { timeout: 5000, response: { response: { neverError: true } } },
  };
}

const P = "$('Parsear Respuesta').first().json";
const CALIENTE = (canal) =>
  `{ tipo: 'cliente_caliente', canal: '${canal}', chat_id: String(${P}.chat_id || ''), nombre: ${P}.nombre || '', resumen: String(${P}.aviso_vendedor_texto || ${P}.notif_resumen || ''), zona: ${P}.zona || '', presupuesto: ${P}.presupuesto || '' }`;
const V = "$('Validar Slot Libre').first().json";
const PEDIDA = `{ tipo: 'visita_pedida', canal: ${V}.canal || 'telegram', chat_id: String(${V}.chat_id || ''), nombre: ${V}.nombre || '', fecha: ${V}.fecha, hora: ${V}.hora, propiedad: ${V}.zona_propiedad || '', telefono: ${V}.telefono || '' }`;
const A = "$('Procesar Agenda').first().json";
const CONFIRMADA = `{ tipo: ${A}.action === 'confirmar' ? 'visita_confirmada' : 'ninguno', canal: ${A}.update.canal || 'telegram', chat_id: String(${A}.chat_id || ''), nombre: ${A}.update.nombre || '', fecha: ${A}.update.fecha, hora: ${A}.update.hora, propiedad: ${A}.update.zona_propiedad || '' }`;

function cambiarNodo(wf, nombre, params, ch) {
  const n = wf.nodes.find((x) => x.name === nombre);
  if (!n) return;
  const antes = JSON.stringify([n.parameters, n.disabled, n.onError, n.typeVersion]);
  n.parameters = params;
  delete n.disabled;
  n.onError = 'continueRegularOutput';
  if (n.typeVersion < 4.2) n.typeVersion = 4.2;
  if (JSON.stringify([n.parameters, n.disabled, n.onError, n.typeVersion]) !== antes) ch.push(`${wf.name} · ${nombre} → NOTIF-01`);
}

async function guardar(key, wf, body) {
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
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
  const get = async (name) => {
    const ref = list.find((w) => w.name === name || w.id === name);
    return ref ? (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json : null;
  };

  // 1. NOTIF-01 (si existe, se actualiza la librería y se conservan destino y credencial).
  const cita = await get('CITA-01 Formulario Visita');
  const tpl = { webhook: cita.nodes.find((n) => n.type.endsWith('.webhook')), code: cita.nodes.find((n) => n.type.endsWith('.code')) };
  const notifNuevo = crearNotif(tpl);
  new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + ARMAR('a@b.com') + '\n}');
  const notif = await get(NOMBRE);
  if (!notif) {
    console.log(`${NOMBRE}: se crea`);
    if (DEPLOY) {
      const post = await request('POST', '/api/v1/workflows', key, notifNuevo);
      if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
      const act = await request('POST', `/api/v1/workflows/${post.json.id}/activate`, key);
      if (act.status >= 400) throw new Error('NOTIF-01 creado pero apagado: ' + act.raw.slice(0, 200));
    }
  } else {
    const armar = notif.nodes.find((n) => n.name === 'Armar Mail');
    const destino = (String(armar.parameters.jsCode).match(/^const DESTINO = ("[^"]*");/) || [])[1];
    const nuevo = ARMAR(destino ? JSON.parse(destino) : '');
    if (armar.parameters.jsCode !== nuevo) {
      armar.parameters.jsCode = nuevo;
      console.log(`${NOMBRE}: librería al día`);
      if (DEPLOY) await guardar(key, notif, { name: notif.name, nodes: notif.nodes, connections: notif.connections, settings: notifNuevo.settings });
    } else console.log(`${NOMBRE}: sin cambios`);
  }

  // 2. Quién avisa.
  const cambios = [];
  const destinos = [
    ['Bot Telegram Inmobiliaria', [['Email Lead Caliente', aviso(CALIENTE('telegram'))]]],
    ['WA-01 Bot WhatsApp (Evolution)', [['Email Lead Caliente', aviso(CALIENTE('whatsapp'))]]],
    ['CITA-01 Formulario Visita', [['Email Cita Gmail', aviso(PEDIDA)]]],
  ];
  for (const [nombre, nodos] of destinos) {
    const wf = await get(nombre);
    if (!wf) {
      console.log(`${nombre}: no existe (se salta)`);
      continue;
    }
    const ch = [];
    for (const [nodo, params] of nodos) cambiarNodo(wf, nodo, params, ch);
    console.log(ch.length ? ch.join(' · ') : `${nombre}: sin cambios`);
    cambios.push(...ch);
    if (DEPLOY && ch.length) await guardar(key, wf, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } });
  }

  // 3. PANEL-08: mail cuando confirmás un turno (rama lateral de "Actualizar Turno").
  const agenda = await get('PANEL-08 Agenda');
  if (agenda && !agenda.nodes.some((n) => n.name === 'Mail Visita Confirmada')) {
    const act = agenda.nodes.find((n) => n.name === 'Actualizar Turno');
    const http = agenda.nodes.find((n) => n.type.endsWith('.httpRequest'));
    agenda.nodes.push({
      id: crypto.randomUUID(),
      name: 'Mail Visita Confirmada',
      type: http.type,
      typeVersion: http.typeVersion,
      position: [act.position[0] + 220, act.position[1] + 220],
      onError: 'continueRegularOutput',
      parameters: aviso(CONFIRMADA),
    });
    agenda.connections['Actualizar Turno'].main[0].push({ node: 'Mail Visita Confirmada', type: 'main', index: 0 });
    console.log('PANEL-08 Agenda: mail al confirmar');
    if (DEPLOY) await guardar(key, agenda, { name: agenda.name, nodes: agenda.nodes, connections: agenda.connections, settings: { executionOrder: 'v1' } });
  } else console.log('PANEL-08 Agenda: sin cambios');

  console.log(DEPLOY ? 'Listo. Falta `pnpm mail:configurar` para elegir tu Gmail.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-24-mails.js --deploy');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { ARMAR, crearNotif };
