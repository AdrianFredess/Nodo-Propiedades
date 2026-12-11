#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 30: el panel se actualiza solo, sin recargar.
 *
 * PANEL-01 guarda la lista de clientes 45 s en caché. Después de un aviso en vivo (el bot ya
 * escribió la planilla), el panel pide `?fresh=1` y PANEL-01 lee la planilla de nuevo. Para no
 * gastar la cuota de Google, como mucho una lectura fresca cada 2 s; el stock sigue en caché.
 *
 * Uso: node scripts/patch-mvp-30-panel-fresco.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const ID = 'TfGR4Uhq2TnSBFLw';
const MARCA = '// mvp-30';
const ANCLA = 'const now = Date.now();';
const AGREGAR = `${ANCLA}
${MARCA}: ?fresh=1 (después de un aviso en vivo) saltea la caché completa, como mucho cada 2 s.
let pedidoPanel = {};
try { pedidoPanel = $('Webhook Leads').first().json.query || {}; } catch (e) {}
const fresco = String(pedidoPanel.fresh || '') === '1' && now - (sd.ultimoFresco || 0) > 2000;
if (fresco) sd.ultimoFresco = now;`;
const COND_VIEJA = 'if (full && full.payload && fullAge < TTL_FULL_MS) {';
const COND_NUEVA = 'if (!fresco && full && full.payload && fullAge < TTL_FULL_MS) {';

function patch(wf) {
  const n = wf.nodes.find((x) => x.name === 'Payload Cache Gate');
  if (!n) throw new Error('No encuentro "Payload Cache Gate" en PANEL-01');
  const c = n.parameters.jsCode;
  if (c.includes(MARCA)) return false;
  if (c.split(ANCLA).length !== 2 || c.split(COND_VIEJA).length !== 2) throw new Error('El código de la caché cambió: revisar a mano');
  n.parameters.jsCode = c.replace(ANCLA, AGREGAR).replace(COND_VIEJA, COND_NUEVA);
  return true;
}

async function main() {
  loadEnv();
  const key = apiKey();
  const wf = (await request('GET', `/api/v1/workflows/${ID}`, key)).json;
  const cambio = patch(wf);
  console.log(`${wf.name}: ${cambio ? 'lectura fresca con ?fresh=1' : 'sin cambios'}`);
  if (!DEPLOY || !cambio) return DEPLOY ? null : console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-30-panel-fresco.js --deploy');
  const settings = {};
  for (const k of ['executionOrder', 'saveDataErrorExecution', 'saveDataSuccessExecution', 'saveManualExecutions', 'saveExecutionProgress']) {
    if (wf.settings && wf.settings[k] !== undefined) settings[k] = wf.settings[k];
  }
  await request('POST', `/api/v1/workflows/${ID}/deactivate`, key);
  try {
    const put = await request('PUT', `/api/v1/workflows/${ID}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings, staticData: wf.staticData || undefined });
    if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
  } finally {
    const act = await request('POST', `/api/v1/workflows/${ID}/activate`, key);
    if (act.status >= 400) console.error('¡OJO! PANEL-01 quedó apagado: ' + act.raw.slice(0, 200));
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
module.exports = { patch };
