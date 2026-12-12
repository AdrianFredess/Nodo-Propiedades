#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 35: orden de respuesta + no duplicar.
 *
 * 1) SplitInBatches v3: [0 DONE]=fotos · [1 LOOP]=texto (TG / WA / Prueba).
 * 2) Idempotencia WA: usa wa_msg_id de Evolution (key.id) además de update_id.
 * 3) Normalizar Evolution: expone wa_msg_id.
 *
 * Uso: node scripts/patch-mvp-35-orden-wa-tg.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const LIVE = [
  { id: '8JoSfkcn3pE1f0av', file: 'workflows/Bot Telegram Inmobiliaria.json' },
  { id: 'jXXuEXEwtAKvwHHx', file: null }, // WA solo live (clon del TG)
  { id: 'ajLuK7DNMqnJdogw', file: 'workflows/Bot Prueba Panel.json' },
];

const IDEM = `const item = $input.first().json || {};
const updateId = Number(item.update_id || 0);
const msgKey = String(item.wa_msg_id || item.update_id || '').trim();
const sd = $getWorkflowStaticData('global');
if (!Array.isArray(sd.seenUpdateIds)) sd.seenUpdateIds = [];
if (!Array.isArray(sd.seenMsgKeys)) sd.seenMsgKeys = [];
const ya =
  (updateId && sd.seenUpdateIds.indexOf(updateId) >= 0) ||
  (msgKey && sd.seenMsgKeys.indexOf(msgKey) >= 0);
if (ya) return [];
if (updateId) {
  sd.seenUpdateIds.push(updateId);
  if (sd.seenUpdateIds.length > 200) sd.seenUpdateIds = sd.seenUpdateIds.slice(-200);
}
if (msgKey) {
  sd.seenMsgKeys.push(msgKey);
  if (sd.seenMsgKeys.length > 200) sd.seenMsgKeys = sd.seenMsgKeys.slice(-200);
}
return [{ json: item }];
`;

function patchLoop(wf) {
  const loop = wf.connections['Loop Partes Respuesta'];
  if (!loop?.main) return false;
  const out0 = (loop.main[0] || []).map((e) => e.node);
  const out1 = (loop.main[1] || []).map((e) => e.node);
  const ok =
    out0.includes('Preparar Fotos Propiedad') && out1.includes('Wait Parte Respuesta');
  if (ok) return false;
  loop.main = [
    [{ node: 'Preparar Fotos Propiedad', type: 'main', index: 0 }],
    [{ node: 'Wait Parte Respuesta', type: 'main', index: 0 }],
  ];
  return true;
}

function patchIdem(wf) {
  const n = (wf.nodes || []).find((x) => x.name === 'Idempotencia update_id');
  if (!n?.parameters) return false;
  if (String(n.parameters.jsCode || '').includes('seenMsgKeys')) return false;
  n.parameters.jsCode = IDEM;
  return true;
}

function patchNormalizar(wf) {
  const n = (wf.nodes || []).find((x) => x.name === 'Normalizar Evolution');
  if (!n?.parameters?.jsCode) return false;
  let code = String(n.parameters.jsCode);
  if (code.includes('wa_msg_id')) return false;
  // insertar wa_msg_id en el json de salida
  if (!code.includes('const msgId')) {
    code = code.replace(
      'let h = 0;\nfor (const c of String(key.id || Date.now())) h = (h * 31 + c.charCodeAt(0)) >>> 0;\nconst updateId = ts * 1000 + (h % 1000);',
      "const msgId = String(key.id || '').trim();\nlet h = 0;\nfor (const c of (msgId || String(Date.now()))) h = (h * 31 + c.charCodeAt(0)) >>> 0;\nconst updateId = ts * 1000 + (h % 1000);",
    );
  }
  if (!code.includes('wa_msg_id:')) {
    code = code.replace(
      'update_id: updateId,',
      'update_id: updateId,\n      wa_msg_id: msgId || String(updateId),',
    );
  }
  if (code === n.parameters.jsCode) return false;
  n.parameters.jsCode = code;
  return true;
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

function patchAll(wf) {
  const a = patchLoop(wf);
  const b = patchIdem(wf);
  const c = patchNormalizar(wf);
  return { a, b, c, any: a || b || c };
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-35-orden-wa-tg ===');
  for (const { file } of LIVE) {
    if (!file) continue;
    const full = path.join(ROOT, file);
    if (!fs.existsSync(full)) continue;
    const wf = JSON.parse(fs.readFileSync(full, 'utf8'));
    const r = patchAll(wf);
    if (r.any) fs.writeFileSync(full, JSON.stringify(wf, null, 2) + '\n');
    console.log(`${path.basename(file)}: loop=${r.a} idem=${r.b} norm=${r.c}`);
  }
  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-35-orden-wa-tg.js --deploy');
    return;
  }
  const key = apiKey();
  for (const { id } of LIVE) {
    const live = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const r = patchAll(live);
    if (!r.any) {
      console.log(`${live.name}: ya OK`);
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
      if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
    } finally {
      const a = await request('POST', `/api/v1/workflows/${id}/activate`, key);
      if (a.status >= 400) console.error('¡OJO! no se reactivó', live.name);
    }
    console.log(`${live.name}: deploy OK (loop=${r.a} idem=${r.b} norm=${r.c})`);
  }
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
