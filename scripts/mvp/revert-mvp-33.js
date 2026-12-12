#!/usr/bin/env node
'use strict';

/** Revierte el patch mvp-33 (presentación forzada con Hola) en n8n vivo. */
const { loadEnv, apiKey, request } = require('../lib/n8n-http-helper');

const OLD =
  '/* mvp-19: en el primer mensaje siempre se presenta */\n' +
  'if (!_yaSePresento && respuestaBot && !/soy mat[ií]as|asistente virtual/i.test(respuestaBot) && !/^(hola|buenas|buen d)/i.test(respuestaBot)) {\n' +
  "  const _nom = String(promptData.nombre_usuario || '').trim().split(/\\s+/)[0];\n" +
  "  respuestaBot = 'Hola' + (/^[A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20}$/.test(_nom) ? ' ' + _nom : '') + ', soy Matías de Nodo Propiedades. ' + respuestaBot;\n" +
  '}\n';

const FLEX =
  /\/\* mvp-33: presentacion aunque arranque con hola \*\/[\s\S]*?\n\}\n/;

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
  const key = apiKey();
  for (const id of ['8JoSfkcn3pE1f0av', 'ajLuK7DNMqnJdogw']) {
    const w = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    let n = 0;
    for (const node of w.nodes || []) {
      if (!/^Parsear Respuesta( Base)?$/.test(node.name || '')) continue;
      const c = node.parameters?.jsCode;
      if (typeof c !== 'string' || !c.includes('mvp-33: presentacion')) continue;
      if (!FLEX.test(c)) {
        console.log(w.name, node.name, 'bloque mvp-33 no matchea');
        continue;
      }
      node.parameters.jsCode = c.replace(FLEX, OLD);
      n += 1;
    }
    if (!n) {
      console.log(w.name + ': nada que revertir');
      continue;
    }
    await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
    try {
      const put = await request('PUT', `/api/v1/workflows/${id}`, key, {
        name: w.name,
        nodes: w.nodes,
        connections: w.connections,
        settings: settingsKeep(w),
        staticData: w.staticData ?? undefined,
      });
      if (put.status >= 400) throw new Error(put.raw.slice(0, 200));
    } finally {
      await request('POST', `/api/v1/workflows/${id}/activate`, key);
    }
    console.log(w.name + ': revertido mvp-33 (' + n + ' nodos)');
  }
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
