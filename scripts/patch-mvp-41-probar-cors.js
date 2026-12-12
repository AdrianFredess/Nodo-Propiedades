#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 41: CORS de "Probar" para 127.0.0.1 y localhost.
 *
 * n8n, con varios orígenes en allowedOrigins, devolvía siempre el primero
 * (localhost). Si abrís el panel en 127.0.0.1 el browser bloquea el fetch
 * → "El sistema no respondió".
 *
 * Uso: node scripts/patch-mvp-41-probar-cors.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WF_ID = 'ajLuK7DNMqnJdogw';
const DISK = path.join(ROOT, 'workflows/Bot Prueba Panel.json');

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
  const wh = (wf.nodes || []).find((n) => n.name === 'Webhook Panel Prueba');
  if (!wh) throw new Error('falta Webhook Panel Prueba');
  wh.parameters = wh.parameters || {};
  wh.parameters.options = wh.parameters.options || {};
  // * = refleja el Origin del request (localhost o 127.0.0.1)
  wh.parameters.options.allowedOrigins = '*';
  return ['allowedOrigins=*'];
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-41-probar-cors ===');
  if (fs.existsSync(DISK)) {
    const local = JSON.parse(fs.readFileSync(DISK, 'utf8'));
    patch(local);
    fs.writeFileSync(DISK, JSON.stringify(local, null, 2) + '\n');
    console.log('disk OK');
  }
  if (!DEPLOY) {
    console.log('Modo prueba. Para aplicar: node scripts/patch-mvp-41-probar-cors.js --deploy');
    return;
  }
  const key = apiKey();
  const live = (await request('GET', `/api/v1/workflows/${WF_ID}`, key)).json;
  for (const c of patch(live)) console.log('·', c);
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
    if (a.status >= 400) console.error('¡OJO! no se reactivó');
  }
  console.log('deploy OK');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
