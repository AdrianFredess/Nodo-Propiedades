#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 38: al pedir visita → mail al cliente + mensaje al chat + mail al dueño.
 *
 * Antes: el formulario no pedía email; Email Cita Gmail estaba desconectado; nadie avisaba
 * al cliente por WA/TG. Solo avisaba al grupo de ventas.
 *
 * Ahora:
 *  - Formulario pide email (obligatorio)
 *  - Mail al dueño (visita_pedida) vía NOTIF-01
 *  - Mail al cliente (visita_cliente) vía NOTIF-01
 *  - Mensaje al chat (Evolution si whatsapp, Telegram si telegram)
 *
 * Uso: node scripts/patch-mvp-38-cita-avisos-cliente.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const id = () => crypto.randomUUID();
const URL_NOTIF = 'http://127.0.0.1:5678/webhook/notif-mail';

const FORM_HTML = fs.readFileSync(path.join(ROOT, 'scripts/snippets/cita-form-html.js'), 'utf8');
const GRACIAS_HTML = fs.readFileSync(path.join(ROOT, 'scripts/snippets/cita-gracias-html.js'), 'utf8');
const NOTIF_LIB = fs
  .readFileSync(path.join(ROOT, 'scripts/snippets/notif-mail.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '\n');

const PARSEAR = `const root = $input.first().json;
const body = root.body && typeof root.body === 'object' ? root.body : root;
const get = (k) => String(body[k] || '').trim();
const slot_id = get('slot_id');
const email = get('email');
const emailOk = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email);
const row = {
  ok: Boolean(slot_id && get('nombre') && get('telefono') && emailOk),
  slot_id,
  chat_id: get('chat_id'),
  canal: get('canal') || 'telegram',
  nombre: get('nombre'),
  telefono: get('telefono'),
  email,
  zona_propiedad: get('zona_propiedad'),
  comentario: get('comentario'),
  recibido_at: new Date().toISOString(),
  error: !slot_id
    ? 'slot_requerido'
    : !get('nombre') || !get('telefono')
      ? 'faltan_campos'
      : !emailOk
        ? 'email_invalido'
        : '',
};
return [{ json: row }];
`;

const TEXTO_CLIENTE = `={{ (() => {
  const v = $('Validar Slot Libre').first().json;
  const D = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
  const M = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  const m = String(v.fecha||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
  const cuando = m
    ? (D[new Date(+m[1], +m[2]-1, +m[3]).getDay()] + ' ' + (+m[3]) + ' de ' + M[+m[2]-1] + ' a las ' + v.hora)
    : ((v.fecha||'') + ' ' + (v.hora||''));
  const nom = String(v.nombre||'').split(' ')[0] || '';
  return (nom ? ('Listo ' + nom + '. ') : 'Listo. ')
    + 'Pediste la visita para el ' + cuando + '.'
    + (v.email ? ' Te mandamos también un mail a ' + v.email + '.' : '')
    + ' Adrián te confirma por acá en un rato.';
})() }}`;

const V = "$('Validar Slot Libre').first().json";
const PEDIDA = `{ tipo: 'visita_pedida', canal: ${V}.canal || 'telegram', chat_id: String(${V}.chat_id || ''), nombre: ${V}.nombre || '', fecha: ${V}.fecha, hora: ${V}.hora, propiedad: ${V}.zona_propiedad || '', telefono: ${V}.telefono || '', email: ${V}.email || '' }`;
const CLIENTE = `{ tipo: 'visita_cliente', para: String(${V}.email || ''), canal: ${V}.canal || 'telegram', chat_id: String(${V}.chat_id || ''), nombre: ${V}.nombre || '', fecha: ${V}.fecha, hora: ${V}.hora, propiedad: ${V}.zona_propiedad || '' }`;

function aviso(cuerpo) {
  return {
    method: 'POST',
    url: URL_NOTIF,
    sendHeaders: true,
    headerParameters: { parameters: [{ name: 'X-Panel-Token', value: '={{ $env.PANEL_API_TOKEN || "" }}' }] },
    sendBody: true,
    specifyBody: 'json',
    jsonBody: `={{ JSON.stringify(${cuerpo}) }}`,
    options: { timeout: 8000, response: { response: { neverError: true } } },
  };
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

function armarNotifCode(destino) {
  return (
    `const DESTINO = ${JSON.stringify(destino || '')}; // mail-configurar\n` +
    NOTIF_LIB +
    String.raw`
const j = $input.first().json || {};
const tok = String((j.headers || {})['x-panel-token'] || '');
if (!$env.PANEL_API_TOKEN || tok !== $env.PANEL_API_TOKEN) return [];
if (!DESTINO) return [];
const e = j.body || {};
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
const paraCli =
  (e.tipo === 'cuenta_aprobada' || e.tipo === 'visita_cliente' || e.tipo === 'visita_confirmada_cliente') &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e.para || ''));
const para = paraCli ? String(e.para) : DESTINO;
return [{ json: { desde: 'Nodo Propiedades <' + DESTINO + '>', para, asunto: m.asunto, html: m.html, texto: m.texto } }];
`
  );
}

function upsertNode(wf, name, node) {
  const i = wf.nodes.findIndex((n) => n.name === name);
  if (i >= 0) {
    const prev = wf.nodes[i];
    wf.nodes[i] = { ...prev, ...node, id: prev.id, name, position: node.position || prev.position };
  } else {
    wf.nodes.push({ id: id(), ...node, name });
  }
}

function link(wf, from, to, out = 0) {
  wf.connections[from] = wf.connections[from] || { main: [] };
  while (wf.connections[from].main.length <= out) wf.connections[from].main.push([]);
  if (!wf.connections[from].main[out].some((e) => e.node === to)) {
    wf.connections[from].main[out].push({ node: to, type: 'main', index: 0 });
  }
}

function patchCita(wf) {
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  const cambios = [];

  by['Armar HTML Form'].parameters.jsCode = FORM_HTML;
  cambios.push('formulario con email obligatorio');

  by['HTML Gracias'].parameters.jsCode = GRACIAS_HTML;
  cambios.push('gracias menciona mail + chat');

  by['Parsear Submit'].parameters.jsCode = PARSEAR;
  cambios.push('Parsear exige email válido');

  // Agency mail
  upsertNode(wf, 'Email Cita Gmail', {
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 220, by['Reservar Slot a_confirmar'].position[1] - 220],
    onError: 'continueRegularOutput',
    parameters: aviso(PEDIDA),
  });
  cambios.push('Email Cita Gmail → dueño');

  // Client mail
  upsertNode(wf, 'Email Cliente Visita', {
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 220, by['Reservar Slot a_confirmar'].position[1] - 400],
    onError: 'continueRegularOutput',
    parameters: aviso(CLIENTE),
  });
  cambios.push('Email Cliente Visita → cliente');

  // IF WhatsApp
  upsertNode(wf, 'IF Avisar Cliente WA', {
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 220, by['Reservar Slot a_confirmar'].position[1] + 220],
    parameters: {
      conditions: {
        combinator: 'and',
        options: { version: 2, typeValidation: 'loose', caseSensitive: true, leftValue: '' },
        conditions: [
          {
            id: id(),
            leftValue: `={{ String(${V}.canal || '').toLowerCase() === 'whatsapp' || /^549\\d{8,11}$/.test(String(${V}.chat_id || '')) }}`,
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
      },
      options: {},
    },
  });

  upsertNode(wf, 'Evolution Avisar Cliente', {
    type: 'n8n-nodes-base.httpRequest',
    typeVersion: 4.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 460, by['Reservar Slot a_confirmar'].position[1] + 220],
    onError: 'continueRegularOutput',
    parameters: {
      method: 'POST',
      url: "={{ ($env.EVOLUTION_API_URL || 'http://host.docker.internal:8080') + '/message/sendText/' + ($env.EVOLUTION_INSTANCE || 'nodo-propiedades') }}",
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'apikey', value: '={{ $env.EVOLUTION_API_KEY }}' }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody:
        "={{ JSON.stringify({ number: String($('Validar Slot Libre').first().json.chat_id || $('Validar Slot Libre').first().json.telefono || '').replace(/\\D/g, ''), text: (() => { const v = $('Validar Slot Libre').first().json; const D = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado']; const M = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']; const m = String(v.fecha||'').match(/^(\\d{4})-(\\d{2})-(\\d{2})$/); const cuando = m ? (D[new Date(+m[1], +m[2]-1, +m[3]).getDay()] + ' ' + (+m[3]) + ' de ' + M[+m[2]-1] + ' a las ' + v.hora) : ((v.fecha||'') + ' ' + (v.hora||'')); const nom = String(v.nombre||'').split(' ')[0] || ''; return (nom ? ('Listo ' + nom + '. ') : 'Listo. ') + 'Pediste la visita para el ' + cuando + '.' + (v.email ? ' Te mandamos también un mail a ' + v.email + '.' : '') + ' Adrián te confirma por acá en un rato.'; })(), delay: 1200 }) }}",
      options: { timeout: 20000, response: { response: { neverError: true } } },
    },
  });
  cambios.push('Evolution Avisar Cliente');

  upsertNode(wf, 'IF Avisar Cliente TG', {
    type: 'n8n-nodes-base.if',
    typeVersion: 2.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 220, by['Reservar Slot a_confirmar'].position[1] + 420],
    parameters: {
      conditions: {
        combinator: 'and',
        options: { version: 2, typeValidation: 'loose', caseSensitive: true, leftValue: '' },
        conditions: [
          {
            id: id(),
            leftValue: `={{ String(${V}.canal || '').toLowerCase() !== 'whatsapp' && String(${V}.chat_id || '') !== '' }}`,
            rightValue: true,
            operator: { type: 'boolean', operation: 'true', singleValue: true },
          },
        ],
      },
      options: {},
    },
  });

  const tgCred = (by['Avisar Ventas Visita'] || {}).credentials;
  upsertNode(wf, 'Telegram Avisar Cliente', {
    type: 'n8n-nodes-base.telegram',
    typeVersion: 1.2,
    position: [by['Reservar Slot a_confirmar'].position[0] + 460, by['Reservar Slot a_confirmar'].position[1] + 420],
    onError: 'continueRegularOutput',
    credentials: tgCred,
    parameters: {
      operation: 'sendMessage',
      chatId: `={{ ${V}.chat_id }}`,
      text: TEXTO_CLIENTE,
      additionalFields: { appendAttribution: false, disable_web_page_preview: true },
    },
  });
  cambios.push('Telegram Avisar Cliente');

  // Wire: Reservar fans out
  const reservarOut = wf.connections['Reservar Slot a_confirmar']?.main?.[0] || [];
  const keep = reservarOut.filter((e) => e.node === 'Marcar Lead Cita');
  wf.connections['Reservar Slot a_confirmar'] = {
    main: [
      [
        ...keep,
        { node: 'Email Cita Gmail', type: 'main', index: 0 },
        { node: 'Email Cliente Visita', type: 'main', index: 0 },
        { node: 'IF Avisar Cliente WA', type: 'main', index: 0 },
        { node: 'IF Avisar Cliente TG', type: 'main', index: 0 },
      ],
    ],
  };
  if (!keep.length) link(wf, 'Reservar Slot a_confirmar', 'Marcar Lead Cita');

  wf.connections['IF Avisar Cliente WA'] = {
    main: [[{ node: 'Evolution Avisar Cliente', type: 'main', index: 0 }], []],
  };
  wf.connections['IF Avisar Cliente TG'] = {
    main: [[{ node: 'Telegram Avisar Cliente', type: 'main', index: 0 }], []],
  };

  // Save email into comentario prefix if empty sheet col — append lightly
  const res = wf.nodes.find((n) => n.name === 'Reservar Slot a_confirmar');
  if (res?.parameters?.columns?.value) {
    res.parameters.columns.value.comentario =
      "={{ [$json.email ? ('email: ' + $json.email) : '', $json.comentario].filter(Boolean).join(' · ') }}";
    // also store canal in comentario is messy; skip canal col
    cambios.push('comentario guarda email');
  }

  return cambios;
}

async function guardar(key, wf) {
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  try {
    const put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, {
      name: wf.name,
      nodes: wf.nodes,
      connections: wf.connections,
      settings: settingsKeep(wf),
      staticData: wf.staticData ?? undefined,
    });
    if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  } finally {
    const a = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (a.status >= 400) console.error('¡OJO! no se reactivó', wf.name);
  }
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-38-cita-avisos-cliente ===');

  // unit tests first
  require('child_process').execSync('node --test scripts/snippets/notif-mail.test.js', {
    cwd: ROOT,
    stdio: 'inherit',
  });

  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-38-cita-avisos-cliente.js --deploy');
    return;
  }

  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data || [];
  const get = async (name) => {
    const ref = list.find((w) => w.name === name);
    return ref ? (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json : null;
  };

  const notif = await get('NOTIF-01 Mails');
  if (!notif) throw new Error('falta NOTIF-01 Mails');
  const armar = notif.nodes.find((n) => n.name === 'Armar Mail');
  const destino = (String(armar.parameters.jsCode).match(/^const DESTINO = ("[^"]*");/) || [])[1];
  armar.parameters.jsCode = armarNotifCode(destino ? JSON.parse(destino) : '');
  await guardar(key, notif);
  console.log('NOTIF-01: visita_cliente → mail al cliente');

  const cita = await get('CITA-01 Formulario Visita');
  if (!cita) throw new Error('falta CITA-01');
  const cambios = patchCita(cita);
  await guardar(key, cita);
  for (const c of cambios) console.log('·', c);

  // sync disk workflow lightly: form + gracias snippets already saved
  const disk = path.join(ROOT, 'workflows/CITA-01 Formulario Visita.json');
  if (fs.existsSync(disk)) {
    const local = JSON.parse(fs.readFileSync(disk, 'utf8'));
    patchCita(local);
    fs.writeFileSync(disk, JSON.stringify(local, null, 2) + '\n');
    console.log('disk CITA-01 actualizado');
  }

  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
