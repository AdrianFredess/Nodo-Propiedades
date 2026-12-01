#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 9 (correctivo de la 7.3): "Mostrar escribiendo" quedó EN EL MEDIO del camino
 * hacia HTTP Groq. El nodo de Telegram devuelve { ok, result } y HTTP Groq recibía ese item
 * sin `messages` → Groq: "'messages' : property 'messages' is missing" → Matías respondía
 * con el texto de respaldo.
 *
 * Arreglo: "Mostrar escribiendo" pasa a ser una rama lateral (sin salida). Cada nodo que
 * apuntaba a él apunta a él Y a HTTP Groq. Se ubica arriba de HTTP Groq en el canvas para
 * que, con executionOrder v1, corra primero.
 *
 * Bot Prueba Panel, además:
 *  - "Mostrar escribiendo" desactivado (los chats 894… no existen en Telegram);
 *  - "Responder Panel Prueba" corre solo después del clasificador (antes respondía con
 *    `Parsear Respuesta` sin ejecutar y el panel recibía {}).
 *
 * Uso: node scripts/patch-mvp-09-escribiendo.js [--deploy]
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const PRUEBA_NAME = 'Bot Prueba Panel';
const TYPING = 'Mostrar escribiendo';
const GROQ = 'HTTP Groq';

function fixTyping(wf, { disableTyping }) {
  const changes = [];
  const byName = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  const typing = byName[TYPING];
  const groq = byName[GROQ];
  if (!typing || !groq) throw new Error(`${wf.name}: faltan ${TYPING} o ${GROQ}`);

  for (const [src, c] of Object.entries(wf.connections)) {
    if (src === TYPING) continue;
    for (const out of c.main || []) {
      if (!out) continue;
      const hasTyping = out.some((e) => e.node === TYPING);
      const hasGroq = out.some((e) => e.node === GROQ);
      if (hasTyping && !hasGroq) {
        out.push({ node: GROQ, type: 'main', index: 0 });
        changes.push(`${src} → ${GROQ}`);
      }
    }
  }
  if (wf.connections[TYPING]) {
    delete wf.connections[TYPING];
    changes.push(`${TYPING} sin salida`);
  }
  const want = [groq.position[0], groq.position[1] - 180];
  if (typing.position[0] !== want[0] || typing.position[1] !== want[1]) {
    typing.position = want;
    changes.push(`${TYPING} arriba de ${GROQ}`);
  }
  if (disableTyping && !typing.disabled) {
    typing.disabled = true;
    changes.push(`${TYPING} desactivado`);
  }
  return changes;
}

function fixPruebaResponder(wf) {
  const base = wf.connections['Parsear Respuesta Base'];
  if (!base?.main?.[0]) return [];
  const before = base.main[0].length;
  base.main[0] = base.main[0].filter((e) => e.node !== 'IF Debe Responder TG');
  return before !== base.main[0].length ? ['Responder Panel Prueba después del clasificador'] : [];
}

async function load(key, idOrName) {
  if (/^[A-Za-z0-9]{16}$/.test(idOrName)) {
    return (await request('GET', `/api/v1/workflows/${idOrName}`, key)).json;
  }
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = list.json.data.find((w) => w.name === idOrName);
  if (!hit) throw new Error('No existe ' + idOrName);
  return (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
}

async function save(key, wf) {
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  const put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
}

(async () => {
  loadEnv();
  const key = apiKey();
  const prod = await load(key, PROD_ID);
  const prueba = await load(key, PRUEBA_NAME);
  const cProd = fixTyping(prod, { disableTyping: false });
  const cPrueba = [...fixTyping(prueba, { disableTyping: true }), ...fixPruebaResponder(prueba)];
  console.log('Bot Telegram Inmobiliaria:', cProd.length ? cProd.join(' · ') : 'sin cambios');
  console.log('Bot Prueba Panel:', cPrueba.length ? cPrueba.join(' · ') : 'sin cambios');
  if (!DEPLOY) {
    console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-09-escribiendo.js --deploy');
    return;
  }
  if (cProd.length) await save(key, prod);
  if (cPrueba.length) await save(key, prueba);
  console.log('Listo.');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
