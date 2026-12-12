#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 43: al confirmar la visita en la Agenda, mail al cliente (además del WhatsApp/Telegram).
 *
 *  - NOTIF-01: plantilla nueva visita_confirmada_cliente (scripts/snippets/notif-mail.js) y va al
 *    email del cliente, no al dueño.
 *  - PANEL-08: nodo "Mail Cliente Confirmada". El email sale del comentario del turno
 *    ("email: x@y.com · …", lo guarda CITA-01 desde mvp-38). Sin email no manda nada.
 *
 * Uso: node scripts/patch-mvp-43-mail-confirmada-cliente.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { bloques, sincronizar } = require('./sync-snippets-n8n');

const DEPLOY = process.argv.includes('--deploy');
const NODO = 'Mail Cliente Confirmada';

const PARA_CLI_OLD = "(e.tipo === 'cuenta_aprobada' || e.tipo === 'visita_cliente')";
const PARA_CLI_NEW = "(e.tipo === 'cuenta_aprobada' || e.tipo === 'visita_cliente' || e.tipo === 'visita_confirmada_cliente')";

const A = "$('Procesar Agenda').first().json";
const CUERPO =
  `{ tipo: ${A}.action === 'confirmar' && /email:\\s*\\S+@\\S+/.test(String(${A}.update.comentario || '')) ? 'visita_confirmada_cliente' : 'ninguno', ` +
  `para: (String(${A}.update.comentario || '').match(/email:\\s*([^\\s·]+@[^\\s·]+)/) || [])[1] || '', ` +
  `canal: ${A}.update.canal || '', chat_id: String(${A}.chat_id || ''), nombre: ${A}.update.nombre || '', ` +
  `fecha: ${A}.update.fecha, hora: ${A}.update.hora, propiedad: ${A}.update.zona_propiedad || '' }`;

function patchNotif(wf) {
  const n = wf.nodes.find((x) => x.name === 'Armar Mail');
  if (!n) throw new Error('NOTIF-01 sin Armar Mail');
  const libs = bloques(fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', 'notif-mail.js'), 'utf8').replace(/\r\n/g, '\n'));
  const r = sincronizar(n.parameters.jsCode.replace(/\r\n/g, '\n'), libs);
  let c = r.code;
  const ch = [...r.cambios];
  if (c.includes(PARA_CLI_OLD)) {
    c = c.replace(PARA_CLI_OLD, PARA_CLI_NEW);
    ch.push('confirmada → mail al cliente');
  }
  n.parameters.jsCode = c;
  return ch;
}

function patchAgenda(wf) {
  const ch = [];
  const ref = wf.nodes.find((x) => x.name === 'Mail Visita Confirmada');
  if (!ref) throw new Error('PANEL-08 sin Mail Visita Confirmada');
  const params = JSON.parse(JSON.stringify(ref.parameters));
  params.jsonBody = `={{ JSON.stringify(${CUERPO}) }}`;
  const prev = wf.nodes.find((x) => x.name === NODO);
  if (prev) {
    if (prev.parameters.jsonBody !== params.jsonBody) {
      prev.parameters = params;
      ch.push(NODO + ' actualizado');
    }
  } else {
    wf.nodes.push({
      id: crypto.randomUUID(),
      name: NODO,
      type: ref.type,
      typeVersion: ref.typeVersion,
      position: [ref.position[0], ref.position[1] + 200],
      onError: 'continueRegularOutput',
      parameters: params,
    });
    ch.push(NODO + ' nuevo');
  }
  const out = wf.connections['Actualizar Turno'].main[0];
  if (!out.some((e) => e.node === NODO)) {
    out.push({ node: NODO, type: 'main', index: 0 });
    ch.push('conectado a Actualizar Turno');
  }
  return ch;
}

async function guardar(key, wf) {
  const settings = { executionOrder: 'v1' };
  for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution', 'saveManualExecutions', 'callerPolicy']) {
    if (wf.settings?.[k] !== undefined) settings[k] = wf.settings[k];
  }
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings });
  } finally {
    let a = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (a.status >= 400) a = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (a.status >= 400) throw new Error('No se reactivó ' + wf.name);
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
}

(async () => {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data || [];
  const get = async (re) => {
    const ref = list.find((w) => re.test(w.name));
    if (!ref) throw new Error('No existe ' + re);
    return (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json;
  };
  for (const [wf, fn] of [
    [await get(/^NOTIF-01/), patchNotif],
    [await get(/^PANEL-08/), patchAgenda],
  ]) {
    const ch = fn(wf);
    console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
    if (DEPLOY && ch.length) await guardar(key, wf);
  }
  console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-43-mail-confirmada-cliente.js --deploy');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
