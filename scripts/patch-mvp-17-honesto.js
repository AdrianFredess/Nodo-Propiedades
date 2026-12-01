#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 17: si le preguntan "¿sos un bot?", Matías nunca lo esquiva.
 *
 * Prueba real (1/12): "sos un bot?" → la IA contestó "Soy Matías, el asesor." (da a entender
 * que es una persona) y el pulido dejó "El asesor." suelto. Ahora la respuesta es fija y
 * honesta, y ofrece pasar con el vendedor de la configuración:
 *   "Soy un asistente virtual de Nodo Propiedades. Te ayudo con la búsqueda, y si
 *    preferís hablar con una persona, Adrián te atiende. Seguimos?"
 * Además el pulido saca "Soy Matías, el asesor" entero cuando ya se presentó.
 *
 * Uso: node scripts/patch-mvp-17-honesto.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { VEND } = require('./patch-mvp-14-visita');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';

const AT = '/* mvp-13: marcadores mal escritos por la IA */';
const HONESTO =
  '/* mvp-17: si pregunta si es un bot, respuesta honesta */\n' +
  'if (/\\b(sos|eres|es|sera|será)\\s+(un|una)?\\s*(bot|robot|ia|inteligencia artificial|m[aá]quina|programa|persona real|humano)\\b|\\bhablo con (un |una )?(bot|robot|m[aá]quina|humano|persona)\\b|\\bsos real\\b/i.test(String(textoUsuario || \'\'))) {\n' +
  "  respuestaBot = 'Soy un asistente virtual de Nodo Propiedades. Te ayudo con la búsqueda, y si preferís hablar con una persona, ' + " +
  VEND +
  " + ' te atiende. Seguimos?';\n" +
  '  propiedadesMostrar = [];\n' +
  "  mensajeCierre = '';\n" +
  '  mensajesExtra = [];\n' +
  '}\n';

// v2: "cuando quieras…" lo borraba la limpieza de frases de plantilla.
const HONESTO_V1 = "Te ayudo con la búsqueda y, cuando quieras, te paso con ";
const AYUDA_OLD = "const AYUDA = /\\s*(en qu[eé]";
const AYUDA_NEW = "const AYUDA = /\\s*¿?(en qu[eé]";
const PRES_OLD = "soy mat[ií]as( de nodo propiedades)?[.!,]?/i, '');";
const PRES_NEW = "soy mat[ií]as(,? (el |tu )?asesor)?( de nodo propiedades)?[.!,]?/i, '');";

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    if (/^Parsear Respuesta( Base)?$/.test(n.name) && c.includes(AT) && !c.includes('mvp-17: si pregunta')) {
      c = c.replace(AT, () => HONESTO + AT);
      ch.push(`${n.name}: respuesta honesta a "sos un bot?"`);
    }
    if (c.includes('mvp-17: si pregunta') && c.includes(HONESTO_V1)) {
      const i = c.indexOf('/* mvp-17: si pregunta');
      const j = c.indexOf('}\n', i) + 2;
      c = c.slice(0, i) + HONESTO + c.slice(j);
      ch.push(`${n.name}: respuesta honesta v2`);
    }
    if (c.includes(AYUDA_OLD)) {
      c = c.split(AYUDA_OLD).join(AYUDA_NEW);
      ch.push(`${n.name}: "¿En qué puedo ayudarte?" antes de la pregunta`);
    }
    if (c.includes(PRES_OLD)) {
      c = c.split(PRES_OLD).join(PRES_NEW);
      ch.push(`${n.name}: saca "Soy Matías, el asesor"`);
    }
    n.parameters.jsCode = c;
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
      const ch = patch(wf);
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
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-17-honesto.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch, HONESTO };
