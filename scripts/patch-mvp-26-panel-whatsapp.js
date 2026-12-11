#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 26: "Responder" desde el panel a un cliente de WhatsApp sale por Evolution.
 *
 * PANEL-05 mandaba por la API de Meta (bloqueada) y con el token escrito en el nodo. Ahora
 * "Evolution Enviar WhatsApp" usa EVOLUTION_* del entorno de n8n (pnpm wa:conectar) y el
 * token de Meta deja de estar en el workflow.
 *
 * Uso: node scripts/patch-mvp-26-panel-whatsapp.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const VIEJO = 'Meta Enviar WhatsApp';
const NUEVO = 'Evolution Enviar WhatsApp';

function patch(wf) {
  const ch = [];
  const n = wf.nodes.find((x) => x.name === VIEJO);
  if (n) {
    n.name = NUEVO;
    n.parameters = {
      method: 'POST',
      url: "={{ ($env.EVOLUTION_API_URL || 'http://host.docker.internal:8080') + '/message/sendText/' + ($env.EVOLUTION_INSTANCE || 'nodo-propiedades') }}",
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'apikey', value: '={{ $env.EVOLUTION_API_KEY }}' }] },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: "={{ JSON.stringify({ number: String($json.chat_id || '').replace(/\\D/g, ''), text: $json.text, delay: 800 }) }}",
      options: { timeout: 20000, response: { response: { neverError: true } } },
    };
    for (const c of Object.values(wf.connections)) for (const out of c.main || []) for (const e of out || []) if (e.node === VIEJO) e.node = NUEVO;
    if (wf.connections[VIEJO]) {
      wf.connections[NUEVO] = wf.connections[VIEJO];
      delete wf.connections[VIEJO];
    }
    ch.push('PANEL-05: responder por WhatsApp con Evolution');
  }
  const env = wf.nodes.find((x) => x.name === 'Envelope WA');
  const viejoOk = 'const hasMsg = Array.isArray(raw.messages) && raw.messages.length > 0;';
  if (env && env.parameters.jsCode.includes(viejoOk)) {
    env.parameters.jsCode = env.parameters.jsCode
      .replace(viejoOk, 'const hasMsg = (Array.isArray(raw.messages) && raw.messages.length > 0) || Boolean(raw.key && raw.key.id);')
      .replace("meta: hasMsg ? { message_id: raw.messages[0].id } : undefined,", 'meta: hasMsg ? { message_id: (raw.key && raw.key.id) || raw.messages[0].id } : undefined,')
      .replace("'meta_send_error'", "'whatsapp_send_error'");
    ch.push('PANEL-05: entiende la respuesta de Evolution');
  }
  return ch;
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const ref = list.find((w) => w.name === 'PANEL-05 Acciones Lead');
  const wf = (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json;
  const ch = patch(wf);
  console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
  if (!DEPLOY || !ch.length) return console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-26-panel-whatsapp.js --deploy');
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } });
  } finally {
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
