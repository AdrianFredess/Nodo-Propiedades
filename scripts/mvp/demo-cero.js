#!/usr/bin/env node
'use strict';

/**
 * pnpm demo:cero — deja el sistema como recién instalado para grabar: borra TODOS los chats y
 * clientes (no solo los de DEMO_CHAT_IDS como demo:reset) y la memoria de los bots.
 *
 * Borra las filas (deja los encabezados) de: memoria del bot (Hoja 1), Leads, Interacciones,
 * Seguimientos, Leads_Bot, Consultas, Conversaciones_Revision, Errores y Leads_Completos.
 * Libera los turnos tomados de Agenda_Visitas. Vacía la memoria de chats de los 3 bots.
 * NO toca: Propiedades, Aprendizaje_Matias, la configuración del bot ni las planillas de la tesis.
 *
 * Antes guarda todo en D:\Backups\nodo-propiedades\<fecha>-cero (o en backups/ si no hay D:).
 * Uso: pnpm demo:cero -- --si
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request, sheetsCred, httpSteps, valuesToCsv } = require('../lib/n8n-http-helper');
const { IDS } = require('../patch-mvp-f1-planillas');

const B = 'https://sheets.googleapis.com/v4/spreadsheets/';
const HOJAS = [
  [IDS.historial, 'Hoja 1'],
  [IDS.crm, 'Leads'],
  [IDS.crm, 'Interacciones'],
  [IDS.crm, 'Seguimientos'],
  [IDS.crm, 'Leads_Bot'],
  [IDS.crm, 'Consultas'],
  [IDS.crm, 'Conversaciones_Revision'],
  [IDS.crm, 'Errores'],
  [IDS.guardar_lead, 'Leads_Completos'],
];
const AGENDA = [IDS.crm, 'Agenda_Visitas'];
const BOTS = ['8JoSfkcn3pE1f0av', 'jXXuEXEwtAKvwHHx', 'ajLuK7DNMqnJdogw'];
const MEMORIA = ['historialByChat', 'offTopicCount', 'pendienteReenvio', 'groqRetry'];

function carpetaBackup() {
  const fecha = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const base = fs.existsSync('D:/') ? 'D:/Backups/nodo-propiedades' : path.join(ROOT, 'backups');
  const dir = path.join(base, `${fecha}-cero`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function vaciarMemoriaBot(key, id) {
  const w = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
  const sd = w.staticData ? JSON.parse(JSON.stringify(w.staticData)) : null;
  const g = sd && (sd.global || sd);
  if (!g) return `${w.name}: sin memoria`;
  const antes = Object.keys(g.historialByChat || {}).length;
  for (const k of MEMORIA) if (k in g) g[k] = {};
  const settings = {};
  for (const s of ['executionOrder', 'saveDataErrorExecution', 'saveDataSuccessExecution', 'saveManualExecutions', 'saveExecutionProgress']) {
    if (w.settings && w.settings[s] !== undefined) settings[s] = w.settings[s];
  }
  await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
  try {
    const put = await request('PUT', `/api/v1/workflows/${id}`, key, { name: w.name, nodes: w.nodes, connections: w.connections, settings, staticData: sd });
    if (put.status >= 400) throw new Error(put.raw.slice(0, 200));
  } finally {
    const a = await request('POST', `/api/v1/workflows/${id}/activate`, key);
    if (a.status >= 400) console.error(`  ¡OJO! ${w.name} quedó apagado`);
  }
  return `${w.name}: ${antes} chats en memoria → 0`;
}

async function main() {
  if (!process.argv.includes('--si')) {
    console.log('Esto borra TODOS los chats y clientes (con backup antes). Para confirmar: pnpm demo:cero -- --si');
    return;
  }
  loadEnv();
  const key = apiKey();
  const { cred } = await sheetsCred(key);
  const dir = carpetaBackup();

  const todas = [...HOJAS, AGENDA];
  const meta = await httpSteps(key, cred, [...new Set(todas.map(([d]) => d))].map((d, i) => ({ name: 'm' + i, url: `${B}${d}?fields=sheets.properties(title,sheetId)` })));
  const docs = [...new Set(todas.map(([d]) => d))];
  const sheetId = (doc, titulo) => {
    const m = meta['m' + docs.indexOf(doc)];
    const s = (m && m.sheets || []).find((x) => x.properties.title === titulo);
    if (!s) throw new Error(`No encuentro la hoja ${titulo}`);
    return s.properties.sheetId;
  };
  const leido = await httpSteps(key, cred, todas.map(([d, s], i) => ({ name: 'v' + i, url: `${B}${d}/values/${encodeURIComponent(s)}!A:ZZ` })));
  const pasos = [];
  todas.forEach(([doc, hoja], i) => {
    const v = (leido['v' + i] && leido['v' + i].values) || [];
    fs.writeFileSync(path.join(dir, `${doc.slice(0, 4)}-${hoja.replace(/\s/g, '_')}.csv`), valuesToCsv(v));
    if (hoja === 'Agenda_Visitas') {
      const enc = v[0] || [];
      const iEstado = enc.indexOf('estado');
      const limpiar = ['chat_id', 'nombre', 'telefono', 'zona_propiedad', 'comentario', 'creado_at'].map((c) => enc.indexOf(c)).filter((x) => x >= 0);
      const data = [];
      v.slice(1).forEach((r, j) => {
        if (iEstado < 0 || (r[iEstado] || 'libre') === 'libre') return;
        const fila = j + 2;
        data.push({ range: `${hoja}!${String.fromCharCode(65 + iEstado)}${fila}`, values: [['libre']] });
        for (const c of limpiar) data.push({ range: `${hoja}!${String.fromCharCode(65 + c)}${fila}`, values: [['']] });
      });
      console.log(`Agenda: ${data.length ? data.filter((x) => x.values[0][0] === 'libre').length + ' turnos liberados' : 'todos los turnos ya estaban libres'}`);
      if (data.length) pasos.push({ name: 'p' + i, method: 'POST', url: `${B}${doc}/values:batchUpdate`, body: { valueInputOption: 'RAW', data } });
      return;
    }
    console.log(`${hoja}: ${Math.max(0, v.length - 1)} filas`);
    if (v.length > 1) {
      pasos.push({ name: 'p' + i, method: 'POST', url: `${B}${doc}:batchUpdate`, body: { requests: [{ deleteDimension: { range: { sheetId: sheetId(doc, hoja), dimension: 'ROWS', startIndex: 1, endIndex: v.length } } }] } });
    }
  });
  console.log(`Backup en ${dir}`);
  if (pasos.length) {
    const r = await httpSteps(key, cred, pasos);
    const mal = pasos.filter((p) => !(r[p.name] && (r[p.name].replies || r[p.name].totalUpdatedCells !== undefined)));
    if (mal.length) throw new Error('No se pudo borrar todo: ' + mal.map((p) => p.name).join(', ') + '. El backup quedó guardado.');
  }
  for (const id of BOTS) console.log(await vaciarMemoriaBot(key, id));
  console.log('\nListo: el sistema arranca de cero. Recargá el panel y borrá los chats en los celulares.');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
