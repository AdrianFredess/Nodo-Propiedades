#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 15 (prueba por Telegram real, 1/12):
 *  1. "Casa en Chacras de Coria" + "hasta 150 mil" → mandaba una casa de Las Heras: en el
 *     2.º mensaje la zona del 1.º se perdía. Las fichas ahora toman la zona que nombró el
 *     cliente en cualquier mensaje, buscada entre las zonas del stock (mfZonaEnTextos).
 *  2. "Me gusta la primera, se puede ir a ver el sábado?" → contestaba "Esas son las que
 *     mejor encajan…" en lugar del link de visita: la IA repetía las fichas y la regla de
 *     "no reenviar" pisaba la de la visita. Con visita pedida, no van fichas ni el cierre.
 *  3. frasesNaturales juntaba los párrafos: el link y "Adrián te confirma" iban pegados.
 *  4. Voseo ("prefieres" → "preferís") y "Chacras de Coría" → "Chacras de Coria".
 *
 * Uso: node scripts/patch-mvp-15-zona-visita.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const SRC = fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-fichas.js'), 'utf8');
const ZONA_FN = SRC.match(/const MF_ZONA_STOP[\s\S]*?\nfunction mfZonaEnTextos[\s\S]*?\n\}\n/)[0];
const PULIR = fs.readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-pulir.js'), 'utf8');
const VOSEO = PULIR.split('\n').find((l) => l.includes('prefieres|quieres|tienes')) + '\n';

const CRIT_OLD = 'const _mfCrit = mfCriterios({ textos: [textoUsuariosHist, textoUsuario], zona: zonaDetectada,';
const CRIT_NEW =
  'const _mfCrit = mfCriterios({ textos: [textoUsuariosHist, textoUsuario], zona: zonaDetectada || mfZonaEnTextos(stockItems, [textoUsuariosHist, textoUsuario]),';

const VISITA_AT = 'if (propiedadesMostrar.length && mismasFichas(propiedadesMostrar, fichasUltimoTurno(historialJson, textoUsuario))) {';
const VISITA =
  "if (typeof forzarHandoffVisita !== 'undefined' && forzarHandoffVisita) { propiedadesMostrar = []; mensajeCierre = ''; mensajesExtra = []; } // mvp-15: con visita pedida, sin fichas ni cierre\n";

const BOLD = ".replace(/\\*\\*([^*\\n]+)\\*\\*/g, '$1')\n";
const CORIA_OLD = '  t = frasesNaturales(t);\n  t = acentuarChat(t);\n  return t;\n}';
const CORIA_NEW = "  t = frasesNaturales(t);\n  t = acentuarChat(t);\n  t = t.replace(/\\bChacras de Cor[ií]a\\b/gi, 'Chacras de Coria');\n  return t;\n}";

const SALTOS_OLD = "    .replace(/\\s{2,}/g, ' ')\n    .trim();\n}";
const SALTOS_NEW = "    .replace(/[ \\t]{2,}/g, ' ')\n    .replace(/\\n{3,}/g, '\\n\\n')\n    .trim();\n}";

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    if (c.includes('/* mvp-12: qué fichas mostrar') && !c.includes('function mfZonaEnTextos')) {
      c = ZONA_FN + '\n' + c;
      ch.push(`${n.name}: zona desde el stock`);
    }
    if (c.includes(CRIT_OLD)) {
      c = c.replace(CRIT_OLD, () => CRIT_NEW);
      ch.push(`${n.name}: fichas con la zona de cualquier mensaje`);
    }
    const VIEJA = "if (typeof forzarHandoffVisita !== 'undefined' && forzarHandoffVisita) propiedadesMostrar = []; // mvp-15: con visita pedida, sin fichas\n";
    if (c.includes(VIEJA)) {
      c = c.replace(VIEJA, () => VISITA);
      ch.push(`${n.name}: visita sin cierre`);
    }
    if (c.includes(VISITA_AT) && !c.includes('mvp-15: con visita pedida')) {
      c = c.replace(VISITA_AT, () => VISITA + VISITA_AT);
      ch.push(`${n.name}: visita sin fichas`);
    }
    if (c.includes(BOLD) && !c.includes('prefieres|quieres|tienes')) {
      c = c.split(BOLD).join(BOLD + VOSEO);
      ch.push(`${n.name}: voseo`);
    }
    if (c.includes(CORIA_OLD)) {
      c = c.replace(CORIA_OLD, () => CORIA_NEW);
      ch.push(`${n.name}: Chacras de Coria`);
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
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-15-zona-visita.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch };
