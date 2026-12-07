#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 22: el panel "Probar" (Bot Prueba Panel) deja de escribir en las planillas
 * de la campaña de la tesis.
 *
 * Se armó en la Fase 5 copiando el workflow de la campaña TESIS-v1.1, y quedó leyendo y
 * escribiendo el historial (17OcN…) y Leads_Completos (1LzSw…) de esa campaña. Cada prueba
 * del panel (y pnpm bot:eval) sumaba filas ahí, y como pnpm demo:reset no mira esas planillas,
 * la memoria de una prueba vieja aparecía en la siguiente.
 *
 * Ahora usa las mismas planillas que el bot real (IDS de patch-mvp-f1-planillas). Los chats
 * de prueba son 894 + 6 dígitos y pnpm demo:reset los borra. Las filas de prueba que ya
 * quedaron en las planillas de la campaña NO se tocan acá: se listan para que Adrián decida.
 *
 * Uso: node scripts/patch-mvp-22-prueba-planillas.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { IDS } = require('./patch-mvp-f1-planillas');

const DEPLOY = process.argv.includes('--deploy');
const CAMPANA = {
  '17OcN_WHHrAchUAfTxLTrjsB-cpz8nB1H2p6eeVvS_XM': IDS.historial,
  '1LzSwmJYnrQ5Rc1SpCpY19rLe86LVDfnv2mM1w1aPBiY': IDS.guardar_lead,
};

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    if (n.type !== 'n8n-nodes-base.googleSheets') continue;
    const doc = n.parameters?.documentId;
    if (doc && CAMPANA[doc.value]) {
      doc.value = CAMPANA[doc.value];
      delete doc.cachedResultUrl;
      delete doc.cachedResultName;
      ch.push(`${n.name} → planilla del bot real`);
    }
  }
  return ch;
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const hit = list.find((w) => w.name === 'Bot Prueba Panel');
  if (!hit) throw new Error('No existe Bot Prueba Panel');
  const wf = (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
  const ch = patch(wf);
  console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
  if (!DEPLOY || !ch.length) return console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-22-prueba-planillas.js --deploy');
  const settings = { executionOrder: 'v1' };
  for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution']) if (wf.settings?.[k]) settings[k] = wf.settings[k];
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings });
  } finally {
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  console.log('Listo.');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
module.exports = { patch };
