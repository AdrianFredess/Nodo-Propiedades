#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 20: ideas de NODO OMNICRM (PHASE 74b) para que Matías responda como una persona.
 *
 *  1. Ráfagas (74b D1): si el cliente manda "hola" / "busco depto" / "en godoy cruz" seguidos,
 *     Matías espera 5 s y contesta UNA vez a todo. Antes contestaba 3 veces y gastaba 3 veces
 *     los tokens. Coordina el ws-bridge (/rafaga/registrar y /rafaga/resolver); si el bridge
 *     no responde, cada mensaje se contesta solo, como antes. Solo en el bot de Telegram.
 *  2. Sabe qué día y hora es (74b D2): "Ahora es lunes 7 de diciembre, 10:30 (hora de Mendoza)"
 *     en el prompt, para entender "mañana" o "el sábado".
 *  3. Escribe como en el celular (74b D4b): humanizarChat (scripts/snippets/matias-pulir.js)
 *     saca ¡ ¿, deja un solo "!", saca raya y punto y coma, y frases de bot sueltas.
 *
 * Uso: node scripts/patch-mvp-20-humano.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const ESPERA_RAFAGA_S = 5;

const PULIR = fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-pulir.js'), 'utf8');
const HUMANIZAR = PULIR.match(/\/\*\*\n \* Que se lea como alguien escribiendo[\s\S]*?\nfunction humanizarChat[\s\S]*?\n\}\n/)[0];
const CORIA = "  t = t.replace(/\\bChacras de Cor[ií]a\\b/gi, 'Chacras de Coria');\n  return t;\n}";
const CORIA_NEW = "  t = t.replace(/\\bChacras de Cor[ií]a\\b/gi, 'Chacras de Coria');\n  t = humanizarChat(t);\n  return t;\n}";

const PROMPT_AT = "  '- Respondé primero lo que preguntó. Si falta un dato, hacé UNA sola pregunta, la más útil.\\n' +\n";
const AHORA =
  "  '- Ahora es ' + (function () { try { return new Date().toLocaleString('es-AR', { timeZone: 'America/Argentina/Mendoza', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (eAhora) { return new Date().toISOString(); } })() + ' (hora de Mendoza). Usalo para entender \"hoy\", \"mañana\" o \"el sábado\".\\n' + // mvp-20\n";

const BRIDGE = '{{ ($env.WS_BRIDGE_HTTP || "http://host.docker.internal:3099") + "/rafaga/';
const IDEM = "$('Idempotencia update_id').first().json";
const TEXTO_EXPR = `String(((${IDEM}.message || {}).text) || '').trim()`;

const JUNTAR = [
  '/* mvp-20: ráfagas. Si después de este mensaje llegó otro del mismo chat, responde ese. */',
  "const orig = $('Idempotencia update_id').first().json;",
  'const r = $input.first().json || {};',
  'const msg = orig.message || {};',
  "const texto = String(msg.text || '').trim();",
  'if (!texto || /^\\/start/.test(texto)) return [{ json: orig }];',
  'if (r.ok === true && r.ultimo === false) return [];',
  'if (r.ok === true && r.texto && r.juntados > 1) {',
  '  return [{ json: { ...orig, message: { ...msg, text: String(r.texto) } } }];',
  '}',
  'return [{ json: orig }];',
].join('\n');

function rafagaNodes(wf) {
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  const http = by['HTTP Leer Config Bot'];
  const wait = by['Wait Parte Respuesta'];
  const idem = by['Idempotencia update_id'];
  if (!http || !wait || !idem) throw new Error('Faltan nodos base para las ráfagas');
  const [x, y] = idem.position;
  const headers = { parameters: [{ name: 'X-Panel-Token', value: '={{ $env.PANEL_API_TOKEN || "" }}' }] };
  const opts = { timeout: 3000, response: { response: { neverError: true } } };
  return [
    {
      id: crypto.randomUUID(),
      name: 'Ráfaga Registrar',
      type: http.type,
      typeVersion: http.typeVersion,
      position: [x, y + 260],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: '=' + BRIDGE + 'registrar" }}',
        sendHeaders: true,
        headerParameters: headers,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({ chat_id: String(((${IDEM}.message || {}).chat || {}).id || ''), update_id: Number(${IDEM}.update_id || 0), texto: ${TEXTO_EXPR} }) }}`,
        options: opts,
      },
    },
    {
      id: crypto.randomUUID(),
      name: 'Esperar Ráfaga',
      type: wait.type,
      typeVersion: wait.typeVersion,
      position: [x + 220, y + 260],
      webhookId: crypto.randomUUID(),
      parameters: {
        resume: 'timeInterval',
        amount: `={{ ${TEXTO_EXPR} && !/^\\/start/.test(${TEXTO_EXPR}) ? ${ESPERA_RAFAGA_S} : 0.05 }}`,
        unit: 'seconds',
      },
    },
    {
      id: crypto.randomUUID(),
      name: 'Ráfaga Resolver',
      type: http.type,
      typeVersion: http.typeVersion,
      position: [x + 440, y + 260],
      onError: 'continueRegularOutput',
      parameters: {
        method: 'POST',
        url: '=' + BRIDGE + 'resolver" }}',
        sendHeaders: true,
        headerParameters: headers,
        sendBody: true,
        specifyBody: 'json',
        jsonBody: `={{ JSON.stringify({ chat_id: String(((${IDEM}.message || {}).chat || {}).id || ''), update_id: Number(${IDEM}.update_id || 0) }) }}`,
        options: opts,
      },
    },
    {
      id: crypto.randomUUID(),
      name: 'Juntar Ráfaga',
      type: idem.type,
      typeVersion: idem.typeVersion,
      position: [x + 660, y + 260],
      parameters: { jsCode: JUNTAR },
    },
  ];
}

function patch(wf, isProd) {
  const ch = [];
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    if (c.includes('function pulirSalidaMatias(') && !c.includes('function humanizarChat(')) {
      c = c.replace('\nfunction pulirSalidaMatias(', () => '\n' + HUMANIZAR + '\nfunction pulirSalidaMatias(');
      ch.push(`${n.name}: humanizarChat`);
    }
    if (c.includes(CORIA)) {
      c = c.replace(CORIA, () => CORIA_NEW);
      ch.push(`${n.name}: pulido usa humanizarChat`);
    }
    if (n.name === 'Construir Prompt' && c.includes(PROMPT_AT) && !c.includes('mvp-20')) {
      c = c.replace(PROMPT_AT, () => AHORA + PROMPT_AT);
      ch.push(`${n.name}: sabe qué día y hora es`);
    }
    n.parameters.jsCode = c;
  }
  if (isProd && !wf.nodes.some((n) => n.name === 'Juntar Ráfaga')) {
    const nuevos = rafagaNodes(wf);
    wf.nodes.push(...nuevos);
    const destino = wf.connections['Idempotencia update_id']?.main?.[0];
    if (!destino || destino.length !== 1 || destino[0].node !== 'Set Variables') {
      throw new Error('Idempotencia update_id no va directo a Set Variables: revisar a mano');
    }
    const enlace = (a, b) => (wf.connections[a] = { main: [[{ node: b, type: 'main', index: 0 }]] });
    enlace('Idempotencia update_id', 'Ráfaga Registrar');
    enlace('Ráfaga Registrar', 'Esperar Ráfaga');
    enlace('Esperar Ráfaga', 'Ráfaga Resolver');
    enlace('Ráfaga Resolver', 'Juntar Ráfaga');
    enlace('Juntar Ráfaga', 'Set Variables');
    ch.push(`ráfagas: espera ${ESPERA_RAFAGA_S} s y contesta una vez`);
  }
  return ch;
}

async function load(key, idOrName) {
  if (/^[A-Za-z0-9]{16}$/.test(idOrName)) return (await request('GET', `/api/v1/workflows/${idOrName}`, key)).json;
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = list.json.data.find((w) => w.name === idOrName);
  if (!hit) throw new Error('No existe ' + idOrName);
  return (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
}

async function save(key, wf) {
  const settings = { executionOrder: 'v1' };
  for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution']) if (wf.settings?.[k]) settings[k] = wf.settings[k];
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  } finally {
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
}

if (require.main === module) {
  (async () => {
    loadEnv();
    const key = apiKey();
    for (const target of [PROD_ID, 'Bot Prueba Panel']) {
      const wf = await load(key, target);
      const ch = patch(wf, wf.id === PROD_ID);
      for (const n of wf.nodes) {
        if (typeof n.parameters?.jsCode !== 'string') continue;
        try {
          new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
        } catch (e) {
          throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
        }
      }
      console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
      if (DEPLOY && ch.length) await save(key, wf);
    }
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-20-humano.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch, JUNTAR, AHORA, HUMANIZAR };
