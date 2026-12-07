#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 21: recordatorio automático de visitas (idea de NODO OMNICRM 71f-1,
 * "un día antes del turno → recordar").
 *
 * Crea "CITA-02 Recordatorio Visita": cada 15 minutos lee Agenda_Visitas y, a cada
 * visita CONFIRMADA por Telegram que empieza en las próximas 24 h, le manda una vez:
 *   "Hola Martín! Te recuerdo la visita de mañana a las 16:00 en Chacras de Coria.
 *    Si te surge algo, avisame por acá y la pasamos para otro día."
 * Lo ya recordado queda en los datos del workflow (no cambia la planilla).
 *
 * Para el video: `pnpm cita:recordar` lo corre en el momento (webhook con el token del panel).
 * Copia la credencial de Sheets y la de Telegram de PANEL-08 Agenda.
 *
 * Uso: node scripts/patch-mvp-21-recordatorio.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const NOMBRE = 'CITA-02 Recordatorio Visita';
const VENTANA_H = 24;
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'cita-recordatorio.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\)[\s\S]*$/, '\n');

const CHECK_TOKEN = [
  '/* El webhook de prueba pide el token del panel; el reloj no. */',
  'const j = $input.first().json || {};',
  "const tok = String((j.headers && (j.headers['x-panel-token'] || '')) || (j.query && j.query.token) || '');",
  "if (!$env.PANEL_API_TOKEN || tok !== $env.PANEL_API_TOKEN) return [];",
  'return [{ json: { desde: "webhook" } }];',
].join('\n');

const ELEGIR =
  LIB +
  '\nconst sd = $getWorkflowStaticData(\'global\');\n' +
  'if (!sd.recordados || typeof sd.recordados !== \'object\') sd.recordados = {};\n' +
  'const ahora = Date.now();\n' +
  'for (const k of Object.keys(sd.recordados)) if (ahora - sd.recordados[k] > 30 * 86400000) delete sd.recordados[k];\n' +
  "const rows = $input.all().map((i) => i.json).filter((r) => r && !r.error);\n" +
  `const elegidos = elegirRecordatorios(rows, ahora, sd.recordados, ${VENTANA_H});\n` +
  'for (const e of elegidos) sd.recordados[e.clave] = ahora;\n' +
  'return elegidos.map((e) => ({ json: e }));\n';

function construir(base) {
  const by = Object.fromEntries(base.nodes.map((n) => [n.name, n]));
  const leer = by['Leer Agenda'];
  const tg = by['Telegram Confirmar Cliente'];
  const code = by['Procesar Agenda'];
  const hook = by['Webhook Agenda GET'];
  if (!leer || !tg || !code || !hook) throw new Error('PANEL-08 no tiene los nodos esperados');
  const id = () => crypto.randomUUID();
  const nodes = [
    {
      id: id(),
      name: 'Cada 15 minutos',
      type: 'n8n-nodes-base.scheduleTrigger',
      typeVersion: 1.2,
      position: [0, 0],
      parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } },
    },
    {
      id: id(),
      name: 'Probar Recordatorio',
      type: hook.type,
      typeVersion: hook.typeVersion,
      position: [0, 220],
      webhookId: id(),
      parameters: { httpMethod: 'GET', path: 'cita-recordatorio-probar', responseMode: 'onReceived', options: {} },
    },
    { id: id(), name: 'Check Token', type: code.type, typeVersion: code.typeVersion, position: [220, 220], parameters: { jsCode: CHECK_TOKEN } },
    {
      id: id(),
      name: 'Leer Agenda',
      type: leer.type,
      typeVersion: leer.typeVersion,
      position: [440, 0],
      parameters: JSON.parse(JSON.stringify(leer.parameters)),
      credentials: leer.credentials,
    },
    { id: id(), name: 'Elegir Recordatorios', type: code.type, typeVersion: code.typeVersion, position: [660, 0], parameters: { jsCode: ELEGIR } },
    {
      id: id(),
      name: 'Telegram Recordar Visita',
      type: tg.type,
      typeVersion: tg.typeVersion,
      position: [880, 0],
      onError: 'continueRegularOutput',
      parameters: {
        operation: 'sendMessage',
        chatId: '={{ $json.chat_id }}',
        text: '={{ $json.texto }}',
        additionalFields: { appendAttribution: false, disable_web_page_preview: true },
      },
      credentials: tg.credentials,
    },
  ];
  const link = (a, b) => ({ [a]: { main: [[{ node: b, type: 'main', index: 0 }]] } });
  const connections = {
    ...link('Cada 15 minutos', 'Leer Agenda'),
    ...link('Probar Recordatorio', 'Check Token'),
    ...link('Check Token', 'Leer Agenda'),
    ...link('Leer Agenda', 'Elegir Recordatorios'),
    ...link('Elegir Recordatorios', 'Telegram Recordar Visita'),
  };
  return { name: NOMBRE, nodes, connections, settings: { executionOrder: 'v1' } };
}

(async () => {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const existe = list.find((w) => w.name === NOMBRE);
  const base = list.find((w) => w.name === 'PANEL-08 Agenda');
  if (!base) throw new Error('No existe PANEL-08 Agenda');
  const wf = construir((await request('GET', `/api/v1/workflows/${base.id}`, key)).json);
  new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + ELEGIR + '\n}');
  if (existe) {
    const actual = (await request('GET', `/api/v1/workflows/${existe.id}`, key)).json;
    const mismo = actual.nodes.find((n) => n.name === 'Elegir Recordatorios')?.parameters?.jsCode === ELEGIR;
    console.log(`${NOMBRE}: ${mismo ? 'sin cambios' : 'hay que actualizar'}${actual.active ? '' : ' (apagado)'}`);
    if (!DEPLOY || mismo) return console.log(DEPLOY ? 'Listo.' : '\nModo prueba.');
    for (const n of wf.nodes) {
      const viejo = actual.nodes.find((x) => x.name === n.name);
      if (viejo) {
        n.id = viejo.id;
        if (viejo.webhookId) n.webhookId = viejo.webhookId;
      }
    }
    await request('POST', `/api/v1/workflows/${existe.id}/deactivate`, key);
    const put = await request('PUT', `/api/v1/workflows/${existe.id}`, key, wf);
    const act = await request('POST', `/api/v1/workflows/${existe.id}/activate`, key);
    if (put.status >= 400 || act.status >= 400) throw new Error((put.raw || act.raw).slice(0, 300));
    return console.log('Actualizado y prendido. Listo.');
  }
  console.log(`${NOMBRE}: se crea (cada 15 min + webhook cita-recordatorio-probar)`);
  if (!DEPLOY) return console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-21-recordatorio.js --deploy');
  const post = await request('POST', '/api/v1/workflows', key, wf);
  if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
  const act = await request('POST', `/api/v1/workflows/${post.json.id}/activate`, key);
  if (act.status >= 400) throw new Error('Creado pero no se pudo prender: ' + act.raw.slice(0, 200));
  console.log(`Creado y prendido (${post.json.id}). Listo.`);
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
