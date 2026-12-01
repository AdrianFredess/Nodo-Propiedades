#!/usr/bin/env node
'use strict';

/**
 * MVP video · Fase 8: agenda de visitas en el panel.
 *  - CITA-01: formulario nuevo (turnos por día, solo futuros), valida turnos pasados,
 *    avisa al grupo Ventas, emite `agenda.updated` al panel y marca la etapa `visita_agendada`.
 *  - PANEL-08 Agenda (nuevo): GET lista turnos · POST confirmar | cancelar
 *    (al confirmar le escribe al cliente por Telegram).
 *  - PANEL-05: acepta las etapas nuevas del panel.
 *
 * Uso: node scripts/patch-mvp-08-agenda.js            (muestra qué cambiaría)
 *      node scripts/patch-mvp-08-agenda.js --deploy   (aplica; correrlo dos veces no cambia nada)
 *
 * No escribe ids de chat ni tokens: el grupo sale de $env.OWNER_TELEGRAM_CHAT_ID
 * y las credenciales se copian de los workflows en vivo.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD = '8JoSfkcn3pE1f0av';
const SNIP = (n) => fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', n), 'utf8');
const ORIGIN = 'http://localhost:5173';
const STAGES = ['visita_agendada', 'visito', 'negociando', 'ganado', 'perdido'];

function byName(wf, name) {
  return (wf.nodes || []).find((n) => n.name === name);
}

function strip(wf) {
  return {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: { executionOrder: 'v1' },
  };
}

async function findWorkflow(key, name) {
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = (list.json?.data || []).find((w) => w.name === name);
  if (!hit) return null;
  const full = await request('GET', `/api/v1/workflows/${hit.id}`, key);
  return full.json;
}

async function save(key, wf, id) {
  const body = strip(wf);
  if (!id) {
    const post = await request('POST', '/api/v1/workflows', key, body);
    if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
    await request('POST', `/api/v1/workflows/${post.json.id}/activate`, key);
    return post.json.id;
  }
  const live = await request('GET', `/api/v1/workflows/${id}`, key);
  const was = !!live.json.active;
  if (was) await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
  const put = await request('PUT', `/api/v1/workflows/${id}`, key, body);
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  await request('POST', `/api/v1/workflows/${id}/activate`, key);
  return id;
}

function emitNode(id, name, position, typeExpr) {
  return {
    id,
    name,
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position,
    onError: 'continueRegularOutput',
    parameters: {
      method: 'POST',
      url: 'http://127.0.0.1:5678/webhook/panel-realtime-emit',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'X-Panel-Token', value: '={{ $env.PANEL_API_TOKEN }}' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: typeExpr,
      options: { timeout: 3000, response: { response: { neverError: true } } },
    },
  };
}

/* ------------------------------------------------------------------ */
/* CITA-01                                                              */
/* ------------------------------------------------------------------ */
function patchCita(wf, telegramCred) {
  const changes = [];
  const set = (node, field, value) => {
    if (JSON.stringify(node.parameters[field]) !== JSON.stringify(value)) {
      node.parameters[field] = value;
      changes.push(`${node.name}.${field}`);
    }
  };

  set(byName(wf, 'Armar HTML Form'), 'jsCode', SNIP('cita-form-html.js'));
  set(byName(wf, 'HTML Gracias'), 'jsCode', SNIP('cita-gracias-html.js'));

  const validar = byName(wf, 'Validar Slot Libre');
  const PAST_GUARD = '/* mvp-08: no turnos pasados */';
  if (!validar.parameters.jsCode.includes(PAST_GUARD)) {
    validar.parameters.jsCode = validar.parameters.jsCode.replace(
      "if (estado !== 'libre') {",
      `${PAST_GUARD}
const fm = String(slot.fecha || '').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
const hm = String(slot.hora || '').match(/^(\\d{1,2}):(\\d{2})/);
if (fm && new Date(+fm[1], +fm[2] - 1, +fm[3], hm ? +hm[1] : 0, hm ? +hm[2] : 0).getTime() < Date.now()) {
  return [{ json: { ...prep, ok: false, error: 'turno_pasado', fecha: slot.fecha, hora: slot.hora } }];
}
if (estado !== 'libre') {`,
    );
    if (!validar.parameters.jsCode.includes(PAST_GUARD)) throw new Error('Validar Slot Libre cambió: revisar');
    changes.push('Validar Slot Libre.jsCode');
  }

  const marcar = byName(wf, 'Marcar Lead Cita');
  const val = marcar.parameters.columns.value;
  if (val.status !== 'visita_agendada') {
    val.status = 'visita_agendada';
    changes.push('Marcar Lead Cita.status');
  }

  if (!byName(wf, 'Avisar Ventas Visita')) {
    wf.nodes.push({
      id: 'cita-avisar-ventas',
      name: 'Avisar Ventas Visita',
      type: 'n8n-nodes-base.telegram',
      typeVersion: 1.2,
      position: [1540, 160],
      onError: 'continueRegularOutput',
      credentials: { telegramApi: telegramCred },
      parameters: {
        operation: 'sendMessage',
        chatId: '={{ $env.OWNER_TELEGRAM_CHAT_ID }}',
        text:
          "={{ (() => { const v = $('Validar Slot Libre').first().json; const D=['domingo','lunes','martes','miércoles','jueves','viernes','sábado']; const m=String(v.fecha||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/); const dia = m ? D[new Date(+m[1],+m[2]-1,+m[3]).getDay()] + ' ' + (+m[3]) : v.fecha; return '📅 Pidieron una visita\\n' + (v.nombre||'Cliente') + ' · ' + dia + ' a las ' + v.hora + (v.zona_propiedad ? '\\nPropiedad: ' + v.zona_propiedad : '') + (v.telefono ? '\\nTeléfono: ' + v.telefono : '') + '\\n\\nConfirmala desde la Agenda del panel.'; })() }}",
        additionalFields: { appendAttribution: false, disable_web_page_preview: true },
      },
    });
    changes.push('+Avisar Ventas Visita');
  }
  if (!byName(wf, 'Emit Agenda Updated')) {
    wf.nodes.push(
      emitNode(
        'cita-emit-agenda',
        'Emit Agenda Updated',
        [1760, 160],
        "={{ JSON.stringify({ type: 'agenda.updated', payload: { chatId: String($('Validar Slot Libre').first().json.chat_id || ''), slotId: String($('Validar Slot Libre').first().json.slot_id || '') } }) }}",
      ),
    );
    changes.push('+Emit Agenda Updated');
  }

  const email = byName(wf, 'Email Cita Gmail');
  if (email && !email.disabled) {
    email.disabled = true; // el aviso ahora va al grupo Ventas
    changes.push('Email Cita Gmail desactivado');
  }

  const conn = {
    'Webhook Form GET': { main: [[{ node: 'Leer Agenda Libre', type: 'main', index: 0 }]] },
    'Leer Agenda Libre': { main: [[{ node: 'Armar HTML Form', type: 'main', index: 0 }]] },
    'Armar HTML Form': { main: [[{ node: 'Responder HTML Form', type: 'main', index: 0 }]] },
    'Webhook Form POST': { main: [[{ node: 'Parsear Submit', type: 'main', index: 0 }]] },
    'Parsear Submit': { main: [[{ node: 'Leer Agenda Check', type: 'main', index: 0 }]] },
    'Leer Agenda Check': { main: [[{ node: 'Validar Slot Libre', type: 'main', index: 0 }]] },
    'Validar Slot Libre': { main: [[{ node: 'IF Slot OK', type: 'main', index: 0 }]] },
    'IF Slot OK': {
      main: [
        [{ node: 'Reservar Slot a_confirmar', type: 'main', index: 0 }],
        [{ node: 'HTML Gracias', type: 'main', index: 0 }],
      ],
    },
    'Reservar Slot a_confirmar': { main: [[{ node: 'Marcar Lead Cita', type: 'main', index: 0 }]] },
    'Marcar Lead Cita': { main: [[{ node: 'Avisar Ventas Visita', type: 'main', index: 0 }]] },
    'Avisar Ventas Visita': { main: [[{ node: 'Emit Agenda Updated', type: 'main', index: 0 }]] },
    'Emit Agenda Updated': { main: [[{ node: 'Preparar Gracias OK', type: 'main', index: 0 }]] },
    'Preparar Gracias OK': { main: [[{ node: 'HTML Gracias', type: 'main', index: 0 }]] },
    'HTML Gracias': { main: [[{ node: 'Responder HTML Gracias', type: 'main', index: 0 }]] },
  };
  if (!byName(wf, 'Preparar Gracias OK')) {
    // Después de los avisos, el item ya no trae fecha/hora: se reconstruye desde Validar Slot Libre.
    wf.nodes.push({
      id: 'cita-prep-gracias',
      name: 'Preparar Gracias OK',
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [1980, 160],
      parameters: {
        jsCode: "return [{ json: { ...$('Validar Slot Libre').first().json, ok: true, error: '' } }];",
      },
    });
    changes.push('+Preparar Gracias OK');
  }
  if (JSON.stringify(wf.connections) !== JSON.stringify(conn)) {
    wf.connections = conn;
    changes.push('connections');
  }
  return changes;
}

/* ------------------------------------------------------------------ */
/* PANEL-08                                                             */
/* ------------------------------------------------------------------ */
function buildPanel08(cita, telegramCred) {
  const leer = byName(cita, 'Leer Agenda Libre');
  const sheetsCred = leer.credentials;
  const documentId = leer.parameters.documentId;
  const sheetName = leer.parameters.sheetName;
  const marcar = byName(cita, 'Marcar Lead Cita');
  const cors = {
    responseHeaders: {
      entries: [
        { name: 'Access-Control-Allow-Origin', value: `={{ $env.PANEL_ORIGIN || '${ORIGIN}' }}` },
        { name: 'Access-Control-Allow-Headers', value: 'Content-Type, X-Panel-Token' },
      ],
    },
  };
  const respond = (id, name, pos, bodyExpr, code) => ({
    id,
    name,
    type: 'n8n-nodes-base.respondToWebhook',
    typeVersion: 1.1,
    position: pos,
    parameters: {
      respondWith: 'json',
      responseBody: bodyExpr,
      options: code ? { ...cors, responseCode: code } : cors,
    },
  });
  const ifNode = (id, name, pos, left) => ({
    id,
    name,
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position: pos,
    parameters: {
      conditions: {
        combinator: 'and',
        options: { version: 2, typeValidation: 'loose', caseSensitive: true, leftValue: '' },
        conditions: [
          {
            id: id + '-c',
            leftValue: left,
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
      },
      options: {},
    },
  });

  return {
    name: 'PANEL-08 Agenda',
    nodes: [
      {
        id: 'p08-get',
        name: 'Webhook Agenda GET',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2,
        position: [0, 200],
        webhookId: 'panel-agenda-get',
        parameters: { httpMethod: 'GET', path: 'panel-agenda', responseMode: 'responseNode', options: { allowedOrigins: ORIGIN } },
      },
      {
        id: 'p08-post',
        name: 'Webhook Agenda POST',
        type: 'n8n-nodes-base.webhook',
        typeVersion: 2,
        position: [0, 400],
        webhookId: 'panel-agenda-post',
        parameters: { httpMethod: 'POST', path: 'panel-agenda', responseMode: 'responseNode', options: { allowedOrigins: ORIGIN } },
      },
      {
        id: 'p08-auth',
        name: 'Check Panel Auth',
        type: 'n8n-nodes-base.code',
        typeVersion: 2,
        position: [220, 300],
        parameters: { jsCode: SNIP('panel-auth.js') },
      },
      ifNode('p08-auth-if', 'IF Panel Auth OK', [440, 300], '={{ $json._authOk }}'),
      respond('p08-401', 'Responder Auth Fail', [660, 480], "={{ JSON.stringify({ ok: false, error: 'unauthorized' }) }}", 401),
      {
        id: 'p08-read',
        name: 'Leer Agenda',
        type: 'n8n-nodes-base.googleSheets',
        typeVersion: 4.7,
        position: [660, 300],
        alwaysOutputData: true,
        onError: 'continueRegularOutput',
        credentials: sheetsCred,
        parameters: { documentId, sheetName, options: {} },
      },
      {
        id: 'p08-proc',
        name: 'Procesar Agenda',
        type: 'n8n-nodes-base.code',
        typeVersion: 2,
        position: [880, 300],
        parameters: { jsCode: SNIP('panel-agenda-procesar.js') },
      },
      ifNode('p08-is-upd', 'IF Es Cambio', [1100, 300], "={{ $json.mode === 'update' }}"),
      respond('p08-list', 'Responder Lista', [1320, 480], '={{ JSON.stringify({ ok: $json.ok, visitas: $json.visitas || [], error: $json.error }) }}'),
      {
        id: 'p08-upd',
        name: 'Actualizar Turno',
        type: 'n8n-nodes-base.googleSheets',
        typeVersion: 4.7,
        position: [1320, 200],
        onError: 'continueRegularOutput',
        credentials: sheetsCred,
        parameters: {
          operation: 'appendOrUpdate',
          documentId,
          sheetName,
          columns: {
            mappingMode: 'defineBelow',
            matchingColumns: ['slot_id'],
            schema: [],
            value: {
              slot_id: "={{ $('Procesar Agenda').first().json.update.slot_id }}",
              estado: "={{ $('Procesar Agenda').first().json.update.estado }}",
              chat_id: "={{ $('Procesar Agenda').first().json.update.chat_id }}",
              nombre: "={{ $('Procesar Agenda').first().json.update.nombre }}",
              telefono: "={{ $('Procesar Agenda').first().json.update.telefono }}",
              zona_propiedad: "={{ $('Procesar Agenda').first().json.update.zona_propiedad }}",
              comentario: "={{ $('Procesar Agenda').first().json.update.comentario }}",
            },
          },
          options: {},
        },
      },
      ifNode('p08-avisar-if', 'IF Avisar Cliente', [1540, 200], "={{ $('Procesar Agenda').first().json.avisar_cliente === true }}"),
      {
        id: 'p08-tg',
        name: 'Telegram Confirmar Cliente',
        type: 'n8n-nodes-base.telegram',
        typeVersion: 1.2,
        position: [1760, 100],
        onError: 'continueRegularOutput',
        credentials: { telegramApi: telegramCred },
        parameters: {
          operation: 'sendMessage',
          chatId: "={{ $('Procesar Agenda').first().json.chat_id }}",
          text: "={{ $('Procesar Agenda').first().json.texto_cliente }}",
          additionalFields: { appendAttribution: false, disable_web_page_preview: true },
        },
      },
      {
        id: 'p08-lead',
        name: 'Marcar Lead Visita',
        type: 'n8n-nodes-base.googleSheets',
        typeVersion: 4.7,
        position: [1980, 100],
        onError: 'continueRegularOutput',
        credentials: marcar.credentials,
        parameters: {
          operation: 'appendOrUpdate',
          documentId: marcar.parameters.documentId,
          sheetName: marcar.parameters.sheetName,
          columns: {
            mappingMode: 'defineBelow',
            matchingColumns: ['chat_id'],
            schema: [],
            value: {
              chat_id: "={{ $('Procesar Agenda').first().json.chat_id }}",
              status: 'visita_agendada',
              estado_seguimiento: 'respondido',
            },
          },
          options: {},
        },
      },
      emitNode(
        'p08-emit',
        'Emit Agenda Updated',
        [2200, 200],
        "={{ JSON.stringify({ type: 'agenda.updated', payload: { slotId: String($('Procesar Agenda').first().json.update?.slot_id || ''), chatId: String($('Procesar Agenda').first().json.chat_id || '') } }) }}",
      ),
      respond('p08-ok', 'Responder Cambio', [2420, 200], "={{ JSON.stringify({ ok: $('Procesar Agenda').first().json.ok, action: $('Procesar Agenda').first().json.action, error: $('Procesar Agenda').first().json.error }) }}"),
    ],
    connections: {
      'Webhook Agenda GET': { main: [[{ node: 'Check Panel Auth', type: 'main', index: 0 }]] },
      'Webhook Agenda POST': { main: [[{ node: 'Check Panel Auth', type: 'main', index: 0 }]] },
      'Check Panel Auth': { main: [[{ node: 'IF Panel Auth OK', type: 'main', index: 0 }]] },
      'IF Panel Auth OK': {
        main: [
          [{ node: 'Leer Agenda', type: 'main', index: 0 }],
          [{ node: 'Responder Auth Fail', type: 'main', index: 0 }],
        ],
      },
      'Leer Agenda': { main: [[{ node: 'Procesar Agenda', type: 'main', index: 0 }]] },
      'Procesar Agenda': { main: [[{ node: 'IF Es Cambio', type: 'main', index: 0 }]] },
      'IF Es Cambio': {
        main: [
          [{ node: 'Actualizar Turno', type: 'main', index: 0 }],
          [{ node: 'Responder Lista', type: 'main', index: 0 }],
        ],
      },
      'Actualizar Turno': { main: [[{ node: 'IF Avisar Cliente', type: 'main', index: 0 }]] },
      'IF Avisar Cliente': {
        main: [
          [{ node: 'Telegram Confirmar Cliente', type: 'main', index: 0 }],
          [{ node: 'Emit Agenda Updated', type: 'main', index: 0 }],
        ],
      },
      'Telegram Confirmar Cliente': { main: [[{ node: 'Marcar Lead Visita', type: 'main', index: 0 }]] },
      'Marcar Lead Visita': { main: [[{ node: 'Emit Agenda Updated', type: 'main', index: 0 }]] },
      'Emit Agenda Updated': { main: [[{ node: 'Responder Cambio', type: 'main', index: 0 }]] },
    },
    settings: { executionOrder: 'v1' },
  };
}

/* ------------------------------------------------------------------ */
/* PANEL-05                                                             */
/* ------------------------------------------------------------------ */
function patchPanel05(wf) {
  const prep = byName(wf, 'Preparar Accion');
  const code = prep.parameters.jsCode;
  const target = `const ALLOWED_STATUS = new Set(['abierto','calificado','cerrado','cerrado_sin_respuesta',${STAGES.map((s) => `'${s}'`).join(',')}]);`;
  if (code.includes(target)) return [];
  const next = code.replace(/const ALLOWED_STATUS = new Set\(\[[^\]]*\]\);/, target);
  if (next === code) throw new Error('PANEL-05 Preparar Accion cambió: revisar ALLOWED_STATUS');
  prep.parameters.jsCode = next;
  return ['Preparar Accion.ALLOWED_STATUS'];
}

(async () => {
  loadEnv();
  const key = apiKey();
  const bot = (await request('GET', `/api/v1/workflows/${PROD}`, key)).json;
  const alerta = byName(bot, 'Telegram Alerta Owner');
  const telegramCred = alerta?.credentials?.telegramApi;
  if (!telegramCred?.id || String(telegramCred.id).startsWith('__')) {
    throw new Error('No encontré la credencial de Telegram en el bot en vivo');
  }

  const cita = await findWorkflow(key, 'CITA-01 Formulario Visita');
  if (!cita) throw new Error('No existe CITA-01 Formulario Visita');
  const citaChanges = patchCita(cita, telegramCred);

  const p08 = buildPanel08(cita, telegramCred);
  const p08Live = await findWorkflow(key, p08.name);
  const p08Same =
    p08Live &&
    JSON.stringify(strip(p08Live).nodes.map((n) => [n.name, n.parameters])) ===
      JSON.stringify(p08.nodes.map((n) => [n.name, n.parameters])) &&
    JSON.stringify(p08Live.connections) === JSON.stringify(p08.connections);

  const p05 = await findWorkflow(key, 'PANEL-05 Acciones Lead');
  const p05Changes = patchPanel05(p05);

  console.log('CITA-01:', citaChanges.length ? citaChanges.join(', ') : 'sin cambios');
  console.log('PANEL-08:', p08Live ? (p08Same ? 'sin cambios' : 'actualizar') : 'crear');
  console.log('PANEL-05:', p05Changes.length ? p05Changes.join(', ') : 'sin cambios');

  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-08-agenda.js --deploy');
    return;
  }
  if (citaChanges.length) await save(key, cita, cita.id);
  if (!p08Same) await save(key, p08, p08Live?.id);
  if (p05Changes.length) await save(key, p05, p05.id);

  // Copia en el repo, sin ids de credenciales ni de chats.
  const sanitize = (wf) => {
    const c = JSON.parse(JSON.stringify(strip(wf)));
    for (const n of c.nodes) {
      if (n.credentials?.telegramApi) n.credentials.telegramApi = { id: '__SET_TELEGRAM_CREDENTIAL_ID__', name: n.credentials.telegramApi.name };
    }
    return c;
  };
  fs.writeFileSync(path.join(ROOT, 'workflows', 'PANEL-08 Agenda.json'), JSON.stringify(sanitize(p08), null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, 'workflows', 'CITA-01 Formulario Visita.json'), JSON.stringify(sanitize(cita), null, 2) + '\n');
  console.log('Listo. Copias en workflows/PANEL-08 Agenda.json y workflows/CITA-01 Formulario Visita.json');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
