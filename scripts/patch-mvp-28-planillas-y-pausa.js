#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 28: los bots escriben en la planilla del panel y respetan la pausa manual.
 *
 * 1. Bot Telegram: "Sync Leads_Bot" y "Registrar Consulta" apuntaban a `__SET_GOOGLE_SHEET_ID__`
 *    (fallaban en cada mensaje y Clientes no se actualizaba). Pasan al CRM del panel.
 * 2. WA-01 (copia de Prueba): escribía Leads_Bot/Consultas en la planilla de la campaña de la
 *    tesis (1tjwpgB…). Pasa al CRM del panel. Bot Prueba Panel deja de escribir esas dos
 *    (los chats de "Probar" no son clientes); sus filas viejas en la tesis NO se tocan.
 * 3. Pausa: si el bot estaba pausado y el cliente escribe, ya no se vuelve a prender solo.
 *    `bot_paused = 'activa'` (lo pone la Bandeja al tocar "Activar") hace que la IA responda
 *    aunque el cliente esté caliente, hasta que pida visita o haya una derivación.
 *
 * Si se vuelve a correr patch-23 (rehace WA-01 desde Probar), correr este después.
 *
 * Uso: node scripts/patch-mvp-28-planillas-y-pausa.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');
const { IDS } = require('./patch-mvp-f1-planillas');

const DEPLOY = process.argv.includes('--deploy');
const TESIS_CRM = '1tjwpgB4V5kd_IsR3BY_bAFc4K5aTp0BdcYhC4fzVia8';
const PLACEHOLDER = '__SET_GOOGLE_SHEET_ID__';
const CRM_NODES = ['Sync Leads_Bot', 'Registrar Consulta Telegram'];

const BOTS = [
  { id: '8JoSfkcn3pE1f0av', crm: 'remap' },
  { id: 'jXXuEXEwtAKvwHHx', crm: 'remap' },
  { id: 'ajLuK7DNMqnJdogw', crm: 'off' },
];

const LT_OLD = "if (/^(si|true|1|paused|caliente)$/.test(paused)) return true;";
const LT_NEW = "if (paused === 'activa') return false; // mvp-28: IA activada a mano desde la Bandeja\n  " + LT_OLD;
const PREV_OLD = 'bot_paused_prev: botYaPausado,';
const PREV_NEW =
  "bot_paused_prev: botYaPausado,\n      bot_modo_prev: String((matchRow && matchRow.json && matchRow.json.bot_paused) || '').trim().toLowerCase(), // mvp-28";
const OUT_OLD = "bot_paused: scoreTemp.bot_paused ? 'si' : 'no',";
const OUT_NEW =
  "bot_paused: (forzarHandoffVisita || (derivacion && derivacion.pausar)) ? 'si' : String(promptData.bot_modo_prev || '') === 'activa' ? 'activa' : (scoreTemp.bot_paused || (promptData.bot_paused_prev && skipReply)) ? 'si' : 'no', // mvp-28";

function reemplazar(code, viejo, nuevo, marca) {
  if (code.includes(marca)) return [code, false];
  if (code.split(viejo).length !== 2) throw new Error(`no encuentro una sola vez: ${viejo.slice(0, 50)}`);
  return [code.replace(viejo, nuevo), true];
}

function patch(wf, modo) {
  const cambios = [];
  for (const n of wf.nodes) {
    if (CRM_NODES.includes(n.name) && n.type === 'n8n-nodes-base.googleSheets') {
      const doc = n.parameters.documentId;
      if (modo === 'remap' && doc && [PLACEHOLDER, TESIS_CRM].includes(doc.value)) {
        n.parameters.documentId = { __rl: true, mode: 'id', value: IDS.crm };
        cambios.push(`${n.name} → CRM del panel`);
      }
      // WA-01 se rehace copiando Probar (patch-23), que los tiene apagados: en los bots reales van prendidos.
      if (modo === 'remap' && n.disabled) {
        delete n.disabled;
        cambios.push(`${n.name} prendido`);
      }
      if (modo === 'off' && !n.disabled) {
        n.disabled = true;
        cambios.push(`${n.name} apagado (Probar no escribe clientes)`);
      }
    }
    const code = n.parameters && n.parameters.jsCode;
    if (typeof code !== 'string') continue;
    // WA-01: lo que leía el disparador del panel de prueba lee el de Evolution (si no, corta).
    if (wf.nodes.some((x) => x.name === 'Normalizar Evolution') && code.includes("$('Normalizar Panel Prueba')")) {
      n.parameters.jsCode = code.split("$('Normalizar Panel Prueba')").join("$('Normalizar Evolution')");
      cambios.push(`${n.name}: lee el mensaje de Evolution`);
      continue;
    }
    let c = code;
    let tocado = false;
    const pasos = [];
    if (c.includes(LT_OLD)) pasos.push([LT_OLD, LT_NEW, "paused === 'activa'"]);
    if (n.name === 'Construir Prompt') pasos.push([PREV_OLD, PREV_NEW, 'bot_modo_prev:']);
    if (/^Parsear Respuesta( Base)?$/.test(n.name)) pasos.push([OUT_OLD, OUT_NEW, "=== 'activa' ? 'activa'"]);
    for (const [a, b, m] of pasos) {
      const [nc, ok] = reemplazar(c, a, b, m);
      c = nc;
      tocado = tocado || ok;
    }
    if (tocado) {
      n.parameters.jsCode = c;
      cambios.push(`${n.name}: pausa manual`);
    }
  }
  return cambios;
}

async function main() {
  loadEnv();
  const key = apiKey();
  for (const bot of BOTS) {
    const wf = (await request('GET', `/api/v1/workflows/${bot.id}`, key)).json;
    const cambios = patch(wf, bot.crm);
    console.log(`${wf.name}: ${cambios.length ? cambios.join(' | ') : 'sin cambios'}`);
    if (!DEPLOY || !cambios.length) continue;
    const settings = {};
    for (const k of ['executionOrder', 'saveDataErrorExecution', 'saveDataSuccessExecution', 'saveManualExecutions', 'saveExecutionProgress']) {
      if (wf.settings && wf.settings[k] !== undefined) settings[k] = wf.settings[k];
    }
    await request('POST', `/api/v1/workflows/${bot.id}/deactivate`, key);
    try {
      const put = await request('PUT', `/api/v1/workflows/${bot.id}`, key, {
        name: wf.name,
        nodes: wf.nodes,
        connections: wf.connections,
        settings,
      });
      if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
    } finally {
      const act = await request('POST', `/api/v1/workflows/${bot.id}/activate`, key);
      if (act.status >= 400) console.error(`  ¡OJO! ${wf.name} quedó apagado: ${act.raw.slice(0, 200)}`);
    }
  }
  if (!DEPLOY) console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-28-planillas-y-pausa.js --deploy');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
module.exports = { patch };
