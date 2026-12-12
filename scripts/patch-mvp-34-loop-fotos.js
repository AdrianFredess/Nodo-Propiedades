#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 34: orden correcto texto → fichas (SplitInBatches v3).
 *
 * En n8n SplitInBatches / Loop Over Items v3:
 *   salida 0 = DONE (cuando terminó el loop)
 *   salida 1 = LOOP (cada burbuja; hay que volver al nodo)
 *
 * Cableado correcto:
 *   [0 DONE] → Preparar Fotos Propiedad (una sola vez, al final)
 *   [1 LOOP] → Wait Parte Respuesta → … → Telegram Responder → Loop
 *
 * Uso: node scripts/patch-mvp-34-loop-fotos.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const FILES = [
  'workflows/Bot Telegram Inmobiliaria.json',
  // Bot Prueba no manda fotos por Telegram; igual alineamos si tiene el loop
];
const LIVE_IDS = ['8JoSfkcn3pE1f0av'];

function patchLoop(wf) {
  const loop = wf.connections['Loop Partes Respuesta'];
  if (!loop?.main) return false;
  const out0 = (loop.main[0] || []).map((e) => e.node);
  const out1 = (loop.main[1] || []).map((e) => e.node);
  // v3: [0]=DONE→fotos · [1]=LOOP→texto
  const ok =
    out0.includes('Preparar Fotos Propiedad') && out1.includes('Wait Parte Respuesta');
  if (ok) return false;
  loop.main = [
    [{ node: 'Preparar Fotos Propiedad', type: 'main', index: 0 }],
    [{ node: 'Wait Parte Respuesta', type: 'main', index: 0 }],
  ];
  return true;
}

function settingsKeep(wf) {
  const settings = { executionOrder: 'v1' };
  for (const k of [
    'saveDataErrorExecution',
    'saveDataSuccessExecution',
    'saveManualExecutions',
    'saveExecutionProgress',
  ]) {
    if (wf.settings?.[k] !== undefined) settings[k] = wf.settings[k];
  }
  return settings;
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-34-loop-fotos ===');
  for (const rel of FILES) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) continue;
    const wf = JSON.parse(fs.readFileSync(full, 'utf8'));
    const ch = patchLoop(wf);
    if (ch) fs.writeFileSync(full, JSON.stringify(wf, null, 2) + '\n');
    console.log(`${path.basename(rel)}: ${ch ? 'loop corregido' : 'ya OK'}`);
  }
  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-34-loop-fotos.js --deploy');
    return;
  }
  const key = apiKey();
  for (const id of LIVE_IDS) {
    const live = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const ch = patchLoop(live);
    if (!ch) {
      console.log(`${live.name}: ya OK en vivo`);
      continue;
    }
    await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
    try {
      const put = await request('PUT', `/api/v1/workflows/${id}`, key, {
        name: live.name,
        nodes: live.nodes,
        connections: live.connections,
        settings: settingsKeep(live),
        staticData: live.staticData ?? undefined,
      });
      if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
    } finally {
      const a = await request('POST', `/api/v1/workflows/${id}/activate`, key);
      if (a.status >= 400) console.error('¡OJO! no se reactivó', live.name);
    }
    console.log(`${live.name}: deploy OK (fichas al final del loop)`);
  }
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
