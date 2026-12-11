#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 27: link público para aprobar cuentas del panel.
 *
 * El mail de "Pedido de cuenta" trae "Aprobar" y "Rechazar". Para que funcionen desde el
 * celular, el link va por ngrok a n8n ("PANEL-09 Aprobar Cuenta", GET /webhook/panel-cuenta),
 * que se lo pasa al ws-bridge (/auth/aprobar) y devuelve su página. El token es de un solo
 * uso, vence a las 48 h y en el bridge solo se guarda su hash.
 *
 * Uso: node scripts/patch-mvp-27-aprobar-cuenta.js [--deploy]   (idempotente)
 */
const crypto = require('crypto');
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const NOMBRE = 'PANEL-09 Aprobar Cuenta';

function construir(tpl) {
  const id = () => crypto.randomUUID();
  return {
    name: NOMBRE,
    nodes: [
      {
        id: id(),
        name: 'Webhook Aprobar',
        type: tpl.webhook.type,
        typeVersion: tpl.webhook.typeVersion,
        position: [0, 0],
        webhookId: id(),
        parameters: { httpMethod: 'GET', path: 'panel-cuenta', responseMode: 'responseNode', options: {} },
      },
      {
        id: id(),
        name: 'Bridge Aprobar',
        type: tpl.http.type,
        typeVersion: tpl.http.typeVersion,
        position: [240, 0],
        onError: 'continueRegularOutput',
        parameters: {
          method: 'GET',
          url:
            "={{ ($env.WS_BRIDGE_HTTP || 'http://host.docker.internal:3099') + '/auth/aprobar?token=' + encodeURIComponent($json.query.token || '') + '&accion=' + ($json.query.accion === 'rechazar' ? 'rechazar' : 'aprobar') + ($json.query.confirmar === '1' ? '&confirmar=1' : '') }}",
          options: { timeout: 15000, response: { response: { neverError: true, responseFormat: 'text' } } },
        },
      },
      {
        id: id(),
        name: 'Responder Página',
        type: tpl.respond.type,
        typeVersion: tpl.respond.typeVersion,
        position: [480, 0],
        parameters: {
          respondWith: 'text',
          responseBody:
            "={{ $json.data || '<!doctype html><meta charset=utf-8><p style=\"font-family:sans-serif\">No se pudo abrir el panel en este momento. Revisá que la PC del sistema esté prendida y volvé a tocar el link.</p>' }}",
          options: { responseHeaders: { entries: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }, { name: 'Cache-Control', value: 'no-store' }] } },
        },
      },
    ],
    connections: {
      'Webhook Aprobar': { main: [[{ node: 'Bridge Aprobar', type: 'main', index: 0 }]] },
      'Bridge Aprobar': { main: [[{ node: 'Responder Página', type: 'main', index: 0 }]] },
    },
    settings: { executionOrder: 'v1' },
  };
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  if (list.some((w) => w.name === NOMBRE)) return console.log(`${NOMBRE}: ya existe`);
  const ref = list.find((w) => w.name === 'CITA-01 Formulario Visita');
  const cita = (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json;
  const tpl = {
    webhook: cita.nodes.find((n) => n.type.endsWith('.webhook')),
    http: cita.nodes.find((n) => n.type.endsWith('.httpRequest')),
    respond: cita.nodes.find((n) => n.type.endsWith('.respondToWebhook')),
  };
  console.log(`${NOMBRE}: se crea (GET /webhook/panel-cuenta)`);
  if (!DEPLOY) return console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-27-aprobar-cuenta.js --deploy');
  const post = await request('POST', '/api/v1/workflows', key, construir(tpl));
  if (post.status >= 400) throw new Error(post.raw.slice(0, 400));
  const act = await request('POST', `/api/v1/workflows/${post.json.id}/activate`, key);
  if (act.status >= 400) throw new Error('Creado pero apagado: ' + act.raw.slice(0, 200));
  console.log('Listo.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
