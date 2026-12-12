#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 44: WhatsApp contesta más rápido (menos tiempo muerto).
 *  - Esperar Ráfaga: 5 s → 2 s (sigue juntando mensajes seguidos del cliente).
 *  - Pausas entre burbujas/fotos (mvp-37): 0,9/1,4/1,1 s → 0,4/0,8/0,6 s.
 *
 * Uso: node scripts/patch-mvp-44-wa-rapido.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const WA = 'jXXuEXEwtAKvwHHx';

const CAMBIOS = [
  ['Esperar Ráfaga', 'amount', "'').trim()) ? 5 : 0.05 }}", "'').trim()) ? 2 : 0.05 }}"],
  ['Armar Envío WA', 'jsCode', "j.delay = i === 0 ? 900 : j.tipo === 'imagen' ? 1400 : 1100;", "j.delay = i === 0 ? 400 : j.tipo === 'imagen' ? 800 : 600;"],
  ['Wait Envío WA', 'amount', 'Math.max(0.6, Number($json.delay || 1500) / 1000)', 'Math.max(0.3, Number($json.delay || 600) / 1000)'],
];

(async () => {
  loadEnv();
  const key = apiKey();
  const wf = (await request('GET', `/api/v1/workflows/${WA}`, key)).json;
  const ch = [];
  for (const [nodo, campo, viejo, nuevo] of CAMBIOS) {
    const n = wf.nodes.find((x) => x.name === nodo);
    if (!n || typeof n.parameters[campo] !== 'string') throw new Error('No encuentro ' + nodo);
    if (n.parameters[campo].includes(viejo)) {
      n.parameters[campo] = n.parameters[campo].replace(viejo, nuevo);
      ch.push(nodo);
    } else if (!n.parameters[campo].includes(nuevo)) {
      throw new Error(nodo + ': no está ni la versión vieja ni la nueva');
    }
  }
  console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
  if (DEPLOY && ch.length) {
    const settings = { executionOrder: 'v1' };
    for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution']) if (wf.settings?.[k]) settings[k] = wf.settings[k];
    await request('POST', `/api/v1/workflows/${WA}/deactivate`, key);
    let put;
    try {
      put = await request('PUT', `/api/v1/workflows/${WA}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings });
    } finally {
      let a = await request('POST', `/api/v1/workflows/${WA}/activate`, key);
      if (a.status >= 400) a = await request('POST', `/api/v1/workflows/${WA}/activate`, key);
      if (a.status >= 400) throw new Error('No se reactivó WA-01');
    }
    if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  }
  console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-44-wa-rapido.js --deploy');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
