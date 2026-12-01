#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 13: nada de la "cocina" de la IA le llega al cliente.
 *
 * Encontrado en la prueba por Telegram real (1/12):
 *  1. La IA escribió "###MOSTRAR_PROPIEDADES### MZA-021, MZA-033 ###FIN_MOSTRAR_PROPIEDADES###"
 *     (sin corchetes y con otro cierre). El parser no lo reconoció y el texto crudo fue a
 *     Telegram, que lo rechazó (Markdown). Ahora: se rescatan los ids de cualquier variante
 *     del marcador, se borra todo "###…###" y la pregunta que quedaba pasa al cierre.
 *  2. Telegram en modo HTML con el texto escapado: un "_" o "*" ya no corta el mensaje.
 *  3. "a ver" después de una respuesta sin fichas volvía a mandar las mismas: ahora mira
 *     la última respuesta que tuvo fichas. Y si el cliente dio un dato nuevo (presupuesto,
 *     zona…) y las fichas no cambian, se lo dice ("las que te pasé entran justo en eso").
 *  4. Sin negritas de Markdown (**así**).
 *
 * Uso: node scripts/patch-mvp-13-marcadores.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';

const RESCATE_AT = '/* mvp-12: solo fichas que encajan con lo que pidió */';
const RESCATE =
  '/* mvp-13: marcadores mal escritos por la IA */\n' +
  'if (/###/.test(String(respuestaBot || \'\'))) {\n' +
  '  const _raw = String(respuestaBot);\n' +
  '  const _blk = _raw.match(/###\\s*MOSTRAR_PROPIEDADES\\s*###([\\s\\S]*?)(###\\s*FIN[A-Z_]*\\s*###|$)/i);\n' +
  '  const _sinFichas = !Array.isArray(propiedadesMostrar) || !propiedadesMostrar.length;\n' +
  '  const _ids = _blk ? Array.from(new Set(_blk[1].toUpperCase().match(/MZA-\\d+/g) || [])).slice(0, 3) : [];\n' +
  '  respuestaBot = _raw\n' +
  '    .replace(/###\\s*MOSTRAR_PROPIEDADES\\s*###[\\s\\S]*?(###\\s*FIN[A-Z_]*\\s*###|$)/gi, \' \')\n' +
  '    .replace(/###[^#\\n]{0,40}###/g, \' \')\n' +
  '    .replace(/#{2,}/g, \'\')\n' +
  '    .replace(/[ \\t]{2,}/g, \' \')\n' +
  '    .trim();\n' +
  '  if (_sinFichas && _ids.length) {\n' +
  '    propiedadesMostrar = _ids;\n' +
  '    if (!mensajeCierre && /\\?\\s*$/.test(respuestaBot) && respuestaBot.length < 90) {\n' +
  '      mensajeCierre = respuestaBot;\n' +
  "      respuestaBot = 'Mirá, te paso estas';\n" +
  '    }\n' +
  "    if (!respuestaBot) respuestaBot = 'Mirá, te paso estas';\n" +
  '  }\n' +
  "  if (!respuestaBot) respuestaBot = 'Contame un poco más y te paso opciones';\n" +
  '}\n';

const MISMAS_OLD =
  "  respuestaBot = 'Esas son las que mejor encajan con lo que me contaste. Querés que te cuente más de alguna, o probamos con otra zona o presupuesto?';\n";
const MISMAS_NEW =
  '  respuestaBot = /\\d|\\bmil\\b|zona|dorm|amb|presupuesto|cochera|pileta|patio|balc/i.test(String(textoUsuario || \'\')) // mvp-13\n' +
  "    ? 'Las que te pasé entran justo en eso. Querés que te cuente más de alguna, o coordinamos para que vayas a ver la que más te guste?'\n" +
  "    : 'Esas son las que mejor encajan con lo que me contaste. Querés que te cuente más de alguna, o probamos con otra zona o presupuesto?';\n";

const FICHAS_OLD = '    const f = arr[i].fichas;\n    return Array.isArray(f) ? f.map((x) => String(x).toUpperCase()) : [];\n';
const FICHAS_NEW = '    const f = arr[i].fichas;\n    if (Array.isArray(f) && f.length) return f.map((x) => String(x).toUpperCase());\n';

const BOLD_AT = ".replace(/\\b(unas|algunas|varias|un par de) estas\\b/gi, '$1 opciones')\n";
const BOLD_ADD = "    .replace(/\\*\\*([^*\\n]+)\\*\\*/g, '$1')\n";

const ESC = ".replace(/###[^#\\n]{0,40}###/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').trim()";
const TEXTOS = {
  'Telegram Responder': "={{ String($json.texto_parte || $json.respuesta_bot || '')" + ESC + ' }}',
  'Telegram Mensaje Cierre': "={{ String($('Parsear Respuesta Base').first().json.mensaje_cierre || '')" + ESC + ' }}',
};

function patch(wf, isProd) {
  const ch = [];
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    if (/^Parsear Respuesta( Base)?$/.test(n.name) && c.includes(RESCATE_AT) && !c.includes('mvp-13: marcadores')) {
      c = c.replace(RESCATE_AT, () => RESCATE + RESCATE_AT);
      ch.push(`${n.name}: rescata marcadores mal escritos`);
    }
    if (c.includes(MISMAS_OLD)) {
      c = c.replace(MISMAS_OLD, () => MISMAS_NEW);
      ch.push(`${n.name}: mismas fichas con dato nuevo`);
    }
    if (c.includes(FICHAS_OLD)) {
      c = c.split(FICHAS_OLD).join(FICHAS_NEW);
      ch.push(`${n.name}: fichas de la última respuesta que tuvo`);
    }
    if (c.includes(BOLD_AT) && !c.includes(BOLD_ADD.trim())) {
      c = c.split(BOLD_AT).join(BOLD_AT + BOLD_ADD);
      ch.push(`${n.name}: sin negritas`);
    }
    n.parameters.jsCode = c;
  }
  if (isProd) {
    for (const [name, text] of Object.entries(TEXTOS)) {
      const n = wf.nodes.find((x) => x.name === name);
      if (!n) continue;
      const af = n.parameters.additionalFields || {};
      if (n.parameters.text !== text || af.parse_mode !== 'HTML') {
        n.parameters.text = text;
        n.parameters.additionalFields = { ...af, parse_mode: 'HTML', appendAttribution: false };
        ch.push(`${name}: HTML escapado`);
      }
    }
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
    // Siempre se vuelve a activar (si no, Telegram responde 404 y el bot queda mudo).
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
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-13-marcadores.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch, RESCATE };
