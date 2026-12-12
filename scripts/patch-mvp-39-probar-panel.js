#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 39: "Probar a Matías" vuelve a devolver la respuesta al panel.
 *
 * Causa: Parsear Respuesta Base solo iba a Preparar Clasificación; nunca entraba
 * a IF Debe Responder TG → Responder Panel Prueba. El webhook (responseNode)
 * terminaba sin body → el front muestra "El sistema no respondió".
 *
 * Uso: node scripts/patch-mvp-39-probar-panel.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WF_ID = 'ajLuK7DNMqnJdogw';
const DISK = path.join(ROOT, 'workflows/Bot Prueba Panel.json');

const RESP_BODY = `={{ JSON.stringify({
  ok: true,
  respuesta: $('Parsear Respuesta Base').first().json.respuesta_bot || '',
  temperatura: (() => { try { return $('Parsear Respuesta').first().json.temperatura || ''; } catch (e) { return ''; } })(),
  derivacion: (() => { try { return $('Parsear Respuesta').first().json.derivacion_categoria || 'A'; } catch (e) { return 'A'; } })(),
  motivo: (() => { try { return $('Parsear Respuesta').first().json.derivacion_motivo || ''; } catch (e) { return ''; } })(),
  chat_id: (() => { try { return String($('Parsear Respuesta').first().json.chat_id || $('Parsear Respuesta Base').first().json.chat_id || ''); } catch (e) { return String($('Parsear Respuesta Base').first().json.chat_id || ''); } })()
}) }}`;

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
  wf.connections['Parsear Respuesta Base'] = {
    main: [
      [
        { node: 'Preparar Clasificación', type: 'main', index: 0 },
        { node: 'IF Debe Responder TG', type: 'main', index: 0 },
      ],
    ],
  };
  cambios.push('Parsear Base → clasificar + IF Debe Responder TG');

  wf.connections['IF Debe Responder TG'] = {
    main: [[{ node: 'Responder Panel Prueba', type: 'main', index: 0 }], []],
  };

  const resp = wf.nodes.find((n) => n.name === 'Responder Panel Prueba');
  if (resp) {
    resp.parameters = resp.parameters || {};
    resp.parameters.respondWith = 'json';
    resp.parameters.responseBody = RESP_BODY;
    cambios.push('Responder: temp/deriv opcionales');
  }

  const wh = wf.nodes.find((n) => n.name === 'Webhook Panel Prueba');
  if (wh?.parameters) {
    wh.parameters.options = wh.parameters.options || {};
    wh.parameters.options.allowedOrigins = 'http://localhost:5173, http://127.0.0.1:5173';
    cambios.push('CORS localhost + 127.0.0.1');
  }

  return cambios;
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-39-probar-panel ===');
  if (fs.existsSync(DISK)) {
    const local = JSON.parse(fs.readFileSync(DISK, 'utf8'));
    const c = patch(local);
    fs.writeFileSync(DISK, JSON.stringify(local, null, 2) + '\n');
    console.log('disk:', c.join(' · ') || 'sin cambios');
  }
  if (!DEPLOY) {
    console.log('Modo prueba. Para aplicar: node scripts/patch-mvp-39-probar-panel.js --deploy');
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
