#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 31: realtime fiable (WebSocket).
 *
 * Problemas:
 * 1) Los bots emitían a 127.0.0.1:3099 desde Docker → no llega al bridge del host.
 * 2) PANEL-04 exigía token aunque PANEL_API_TOKEN estuviera vacío (authOk nunca true).
 * 3) El camino largo Bot → PANEL-04 → bridge falla si el auth no matchea.
 *
 * Fix: emits del bot van directo a host.docker.internal:3099/emit (o $env.WS_BRIDGE_HTTP)
 * (panel-auth sigue cerrado sin token: los webhooks quedan públicos por ngrok).
 *
 * Uso: node scripts/patch-mvp-31-ws-realtime.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const ROOT = path.join(__dirname, '..');
const AUTH = fs.readFileSync(path.join(__dirname, 'snippets', 'panel-auth.js'), 'utf8');

const EMIT_URL =
  '={{ ($env.WS_BRIDGE_HTTP || "http://host.docker.internal:3099") + "/emit" }}';

const EMIT_FILES = [
  'workflows/Bot Telegram Inmobiliaria.json',
  'workflows/Bot Prueba Panel.json',
  'workflows/SIMPLE-02 WhatsApp Bot.json',
  'workflows/PANEL-04 Realtime Emit.json',
];

const AUTH_FILES = [
  ...EMIT_FILES,
  'workflows/PANEL-01 API Leads.json',
  'workflows/PANEL-02 Envio Masivo Telegram.json',
  'workflows/PANEL-03 Stock Update.json',
  'workflows/PANEL-05 Acciones Lead.json',
  'workflows/PANEL-06 Panel Assistant.json',
  'workflows/PANEL-07 Entrevista Config.json',
  'workflows/PANEL-08 Agenda.json',
];

function patchEmitNode(node) {
  if (!node || node.type !== 'n8n-nodes-base.httpRequest') return false;
  const name = String(node.name || '');
  const isEmit =
    /^Emit (Panel Realtime|Lead Updated|Advisor Action)/.test(name) ||
    name === 'Forward WS Bridge';
  if (!isEmit) return false;
  let changed = false;
  const p = node.parameters || (node.parameters = {});
  const url = String(p.url || '');
  if (url !== EMIT_URL) {
    p.url = EMIT_URL;
    changed = true;
  }
  // Token del bridge (opcional). Si WS_BRIDGE_TOKEN está vacío, el bridge no exige auth.
  const headerVal = '={{ $env.WS_BRIDGE_TOKEN || $env.PANEL_API_TOKEN || "" }}';
  const headers = p.headerParameters?.parameters;
  const hasBridgeHdr =
    Array.isArray(headers) &&
    headers.some((h) => String(h.name) === 'X-Bridge-Token' && String(h.value).includes('WS_BRIDGE_TOKEN'));
  if (!hasBridgeHdr) {
    p.sendHeaders = true;
    p.headerParameters = {
      parameters: [
        { name: 'X-Bridge-Token', value: headerVal },
        { name: 'Content-Type', value: 'application/json' },
      ],
    };
    changed = true;
  }
  return changed;
}

function patchWorkflowFile(rel, { emit, auth }) {
  const full = path.join(ROOT, rel);
  const wf = JSON.parse(fs.readFileSync(full, 'utf8'));
  const changes = [];
  for (const node of wf.nodes || []) {
    if (auth && node.name === 'Check Panel Auth' && typeof node.parameters?.jsCode === 'string') {
      if (node.parameters.jsCode !== AUTH) {
        node.parameters.jsCode = AUTH;
        changes.push('panel-auth: sin token no abre');
      }
    }
    if (emit && patchEmitNode(node)) {
      changes.push(`emit → bridge: ${node.name}`);
    }
  }
  if (changes.length) {
    fs.writeFileSync(full, JSON.stringify(wf, null, 2) + '\n', 'utf8');
  }
  return { name: wf.name, id: wf.id, rel, changes };
}

async function deployWorkflow(wfDisk) {
  const key = apiKey();
  let id = wfDisk.id;
  if (!id) {
    const list = (await request('GET', '/api/v1/workflows', key)).json;
    const hit = (list.data || list).find((w) => w.name === wfDisk.name);
    if (!hit) throw new Error(`No encuentro workflow vivo: ${wfDisk.name}`);
    id = hit.id;
  }
  const live = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
  // Aplicar mismos patches sobre el vivo
  const changes = [];
  for (const node of live.nodes || []) {
    if (node.name === 'Check Panel Auth' && typeof node.parameters?.jsCode === 'string') {
      if (node.parameters.jsCode !== AUTH) {
        node.parameters.jsCode = AUTH;
        changes.push('panel-auth');
      }
    }
    if (patchEmitNode(node)) changes.push(node.name);
  }
  if (!changes.length) {
    console.log(`${live.name}: sin cambios en vivo`);
    return;
  }
  const settings = {};
  for (const k of [
    'executionOrder',
    'saveDataErrorExecution',
    'saveDataSuccessExecution',
    'saveManualExecutions',
    'saveExecutionProgress',
  ]) {
    if (live.settings && live.settings[k] !== undefined) settings[k] = live.settings[k];
  }
  await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
  try {
    await request('PUT', `/api/v1/workflows/${id}`, key, {
      name: live.name,
      nodes: live.nodes,
      connections: live.connections,
      settings,
      staticData: live.staticData ?? undefined,
    });
  } finally {
    await request('POST', `/api/v1/workflows/${id}/activate`, key);
  }
  console.log(`${live.name}: deploy OK (${changes.join(', ')})`);
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-31-ws-realtime ===');
  const seen = new Set();
  const results = [];
  for (const rel of AUTH_FILES) {
    if (seen.has(rel)) continue;
    seen.add(rel);
    results.push(
      patchWorkflowFile(rel, {
        auth: true,
        emit: EMIT_FILES.includes(rel),
      }),
    );
  }
  for (const r of results) {
    console.log(`${r.name}:`);
    console.log(r.changes.length ? '  ' + r.changes.join('\n  ') : '  sin cambios');
  }
  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar en n8n: node scripts/patch-mvp-31-ws-realtime.js --deploy');
    return;
  }
  // Siempre sincroniza a n8n los workflows de emit/auth (aunque el JSON en disco
  // ya estuviera al día de una corrida previa).
  for (const rel of AUTH_FILES) {
    const wf = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    await deployWorkflow(wf);
  }
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
