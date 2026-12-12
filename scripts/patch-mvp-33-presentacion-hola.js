#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 33: presentación también cuando la IA arranca con "Hola…".
 *
 * El patch-19 no inyectaba "soy Matías" si la respuesta ya empezaba con hola/buenas.
 * En el video Lucía dice "hola, buenas noches" y Matías contestaba sin presentarse.
 *
 * Uso: node scripts/patch-mvp-33-presentacion-hola.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const MARK = '/* mvp-33: presentacion aunque arranque con hola */';
const OLD =
  '/* mvp-19: en el primer mensaje siempre se presenta */\n' +
  'if (!_yaSePresento && respuestaBot && !/soy mat[ií]as|asistente virtual/i.test(respuestaBot) && !/^(hola|buenas|buen d)/i.test(respuestaBot)) {\n' +
  "  const _nom = String(promptData.nombre_usuario || '').trim().split(/\\s+/)[0];\n" +
  "  respuestaBot = 'Hola' + (/^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20}$/.test(_nom) ? ' ' + _nom : '') + ', soy Matías de Nodo Propiedades. ' + respuestaBot;\n" +
  '}\n';

const NEW =
  MARK +
  '\n' +
  'if (!_yaSePresento && respuestaBot && !/soy mat[ií]as|asistente virtual/i.test(respuestaBot)) {\n' +
  "  const _nom = String(promptData.nombre_usuario || '').trim().split(/\\s+/)[0];\n" +
  "  const _sal = /^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20}$/.test(_nom) ? ' ' + _nom : '';\n" +
  "  const _resto = String(respuestaBot).replace(/^(hola|buenas(?: noches| tardes)?|buen d[ií]a)\\b[,!.\\s]*/i, '');\n" +
  "  respuestaBot = 'Hola' + _sal + ', soy Matías de Nodo Propiedades. ' + (_resto || respuestaBot);\n" +
  '}\n';

const FILES = [
  'workflows/Bot Telegram Inmobiliaria.json',
  'workflows/Bot Prueba Panel.json',
];
const LIVE = ['8JoSfkcn3pE1f0av', 'ajLuK7DNMqnJdogw'];

function patchCode(c) {
  if (!c || c.includes(MARK)) return { code: c, changed: false };
  if (c.includes(OLD)) return { code: c.replace(OLD, NEW), changed: true };
  // Bloque mvp-19 con la exclusión de hola/buenas (cualquier whitespace)
  const flex =
    /\/\* mvp-19: en el primer mensaje siempre se presenta \*\/\s*if \(!_yaSePresento && respuestaBot && !\/soy mat\[ií\]as\|asistente virtual\/i\.test\(respuestaBot\) && !\/\^\(hola\|buenas\|buen d\)\/i\.test\(respuestaBot\)\) \{[\s\S]*?\n\}\n/;
  if (flex.test(c)) return { code: c.replace(flex, NEW), changed: true };
  // Sin bloque: insertar después de pulirSalidaMatias
  const at =
    'respuestaBot = pulirSalidaMatias(respuestaBot, { yaSePresento: _yaSePresento, textoUsuario: textoUsuario });\n';
  if (c.includes(at)) return { code: c.replace(at, at + NEW), changed: true };
  return { code: c, changed: false };
}

function patchWf(wf) {
  const changes = [];
  for (const n of wf.nodes || []) {
    if (!/^Parsear Respuesta( Base)?$/.test(n.name || '')) continue;
    if (typeof n.parameters?.jsCode !== 'string') continue;
    const r = patchCode(n.parameters.jsCode);
    if (r.changed) {
      n.parameters.jsCode = r.code;
      changes.push(n.name);
    }
  }
  return changes;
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
  console.log('=== patch-mvp-33-presentacion-hola ===');
  for (const rel of FILES) {
    const full = path.join(ROOT, rel);
    const wf = JSON.parse(fs.readFileSync(full, 'utf8'));
    const ch = patchWf(wf);
    if (ch.length) fs.writeFileSync(full, JSON.stringify(wf, null, 2) + '\n');
    console.log(`${path.basename(rel)}: ${ch.length ? ch.join(', ') : 'sin cambios'}`);
  }
  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-33-presentacion-hola.js --deploy');
    return;
  }
  const key = apiKey();
  for (const id of LIVE) {
    const live = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const ch = patchWf(live);
    if (!ch.length) {
      console.log(`${live.name}: sin cambios en vivo`);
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
      await request('POST', `/api/v1/workflows/${id}/activate`, key);
    }
    console.log(`${live.name}: deploy OK (${ch.join(', ')})`);
  }
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
