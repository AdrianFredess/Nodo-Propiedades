#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 37: WhatsApp manda saludo → fichas → cierre EN ORDEN.
 *
 * Causa: Evolution Enviar disparaba los 5 HTTP casi juntos (batch 400ms) y el
 * `delay` de Evolution corre en paralelo → el cierre (delay corto) llega antes
 * que el saludo (delay largo).
 *
 * Fix: Loop Over Items (v3) + Wait por ítem, después un solo send.
 *   Armar → Loop Envío WA
 *     [1 LOOP] → Wait Envío WA → Evolution Enviar → Loop
 *     [0 DONE] → (fin)
 *
 * Uso: node scripts/patch-mvp-37-wa-envio-ordenado.js [--deploy]
 */
const crypto = require('crypto');
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WF_ID = 'jXXuEXEwtAKvwHHx';
const id = () => crypto.randomUUID();

const JSON_BODY =
  "={{ JSON.stringify($json.tipo === 'imagen' ? { number: $json.numero, mediatype: 'image', mimetype: 'image/jpeg', media: $json.url, caption: $json.caption, delay: 400 } : { number: $json.numero, text: $json.texto, delay: 400 }) }}";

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
  const by = Object.fromEntries((wf.nodes || []).map((n) => [n.name, n]));
  const armar = by['Armar Envío WA'];
  const enviar = by['Evolution Envío'] || by['Evolution Enviar'];
  if (!armar || !enviar) throw new Error('faltan Armar Envío WA / Evolution Enviar');

  let loop = by['Loop Envío WA'];
  let wait = by['Wait Envío WA'];
  const cambios = [];

  if (!loop) {
    loop = {
      id: id(),
      name: 'Loop Envío WA',
      type: 'n8n-nodes-base.splitInBatches',
      typeVersion: 3,
      position: [armar.position[0] + 200, armar.position[1]],
      parameters: { batchSize: 1, options: {} },
    };
    wf.nodes.push(loop);
    cambios.push('añadió Loop Envío WA');
  }

  if (!wait) {
    wait = {
      id: id(),
      name: 'Wait Envío WA',
      type: 'n8n-nodes-base.wait',
      typeVersion: 1.1,
      position: [armar.position[0] + 420, armar.position[1]],
      parameters: {
        resume: 'timeInterval',
        amount: '={{ Math.max(0.6, Number($json.delay || 1500) / 1000) }}',
        unit: 'seconds',
      },
    };
    wf.nodes.push(wait);
    cambios.push('añadió Wait Envío WA');
  } else {
    wait.parameters = {
      resume: 'timeInterval',
      amount: '={{ Math.max(0.6, Number($json.delay || 1500) / 1000) }}',
      unit: 'seconds',
    };
  }

  // Ritmo entre mensajes (ya no es el delay paralelo de Evolution).
  let armarCode = String(armar.parameters.jsCode || '');
  if (!armarCode.includes('/* mvp-37 pacing */')) {
    armarCode = armarCode.replace(
      'return out.map((j) => ({ json: j }));',
      `/* mvp-37 pacing */\nout.forEach((j, i) => {\n  j.delay = i === 0 ? 900 : j.tipo === 'imagen' ? 1400 : 1100;\n});\nreturn out.map((j) => ({ json: j }));`,
    );
    if (!armarCode.includes('/* mvp-37 pacing */')) {
      throw new Error('no pude ajustar pacing en Armar Envío WA');
    }
    armar.parameters.jsCode = armarCode;
    cambios.push('Armar: delays 0.9s / 1.4s ficha / 1.1s cierre');
  }

  // Evolution: delay fijo chico (el ritmo lo marca el Wait).
  enviar.parameters = enviar.parameters || {};
  enviar.parameters.jsonBody = JSON_BODY;
  enviar.parameters.options = {
    ...(enviar.parameters.options || {}),
    timeout: 30000,
    batching: { batch: { batchSize: 1, batchInterval: 50 } },
  };
  enviar.position = [armar.position[0] + 640, armar.position[1]];
  cambios.push('Evolution Enviar: delay fijo 400ms');

  // Conexiones
  wf.connections['Armar Envío WA'] = {
    main: [[{ node: 'Loop Envío WA', type: 'main', index: 0 }]],
  };
  // v3: [0]=DONE (nada) · [1]=LOOP → wait → send → loop
  wf.connections['Loop Envío WA'] = {
    main: [[], [{ node: 'Wait Envío WA', type: 'main', index: 0 }]],
  };
  wf.connections['Wait Envío WA'] = {
    main: [[{ node: 'Evolution Enviar', type: 'main', index: 0 }]],
  };
  wf.connections['Evolution Enviar'] = {
    main: [[{ node: 'Loop Envío WA', type: 'main', index: 0 }]],
  };
  cambios.push('cableado Armar→Loop→Wait→Enviar→Loop');

  return cambios;
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-37-wa-envio-ordenado ===');
  if (!DEPLOY) {
    console.log('Modo prueba. Para aplicar: node scripts/patch-mvp-37-wa-envio-ordenado.js --deploy');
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
    if (a.status >= 400) console.error('¡OJO! no se reactivó WA');
  }
  for (const c of cambios) console.log('·', c);
  console.log('WA deploy OK — saludo → fichas → cierre, en serie.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
