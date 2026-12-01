#!/usr/bin/env node
'use strict';

/**
 * Carga turnos libres en Agenda_Visitas para las próximas semanas (mvp-08).
 * Lunes a viernes 10, 12, 16 y 18 h; sábados 10 y 12 h. No toca turnos que ya existen.
 *
 * Uso: node scripts/mvp/agenda-generar-turnos.js [--dias=21] [--deploy]
 *   Sin --deploy solo muestra cuántos agregaría.
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, sheetsCred, httpSteps, valuesToCsv } = require('../lib/n8n-http-helper');
const { IDS } = require('../patch-mvp-f1-planillas');

const DEPLOY = process.argv.includes('--deploy');
const DIAS = Number((process.argv.find((a) => a.startsWith('--dias=')) || '--dias=21').split('=')[1]) || 21;
const HORAS_SEMANA = ['10:00', '12:00', '16:00', '18:00'];
const HORAS_SABADO = ['10:00', '12:00'];
const HEADER = ['slot_id', 'fecha', 'hora', 'estado', 'chat_id', 'nombre', 'telefono', 'zona_propiedad', 'comentario', 'creado_at'];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Turnos que corresponden a los próximos `dias` días a partir de `desde` (sin domingos). */
function turnosDesde(desde, dias) {
  const out = [];
  for (let i = 0; i < dias; i++) {
    const d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + i);
    const dow = d.getDay();
    if (dow === 0) continue;
    const horas = dow === 6 ? HORAS_SABADO : HORAS_SEMANA;
    for (const h of horas) {
      out.push({ slot_id: `S-${ymd(d)}-${h.replace(':', '')}`, fecha: ymd(d), hora: h });
    }
  }
  return out;
}

async function main() {
  loadEnv();
  const key = apiKey();
  const { cred } = await sheetsCred(key);
  const sheet = 'Agenda_Visitas';
  const got = await httpSteps(
    key,
    cred,
    [{ name: 'V', method: 'GET', url: `https://sheets.googleapis.com/v4/spreadsheets/${IDS.crm}/values/${encodeURIComponent(sheet)}` }],
    '_TMP agenda get',
  );
  const values = got.V?.values || [];
  if (got.V?.error) throw new Error('No se pudo leer Agenda_Visitas: ' + JSON.stringify(got.V.error).slice(0, 200));
  const header = values[0] || HEADER;
  const idx = header.indexOf('slot_id');
  const existentes = new Set(values.slice(1).map((r) => String(r[idx] || '').trim()));
  const nuevos = turnosDesde(new Date(), DIAS).filter((t) => !existentes.has(t.slot_id));
  console.log(`Agenda_Visitas: ${values.length - 1} filas. Turnos nuevos a cargar: ${nuevos.length} (${DIAS} días).`);
  if (!DEPLOY || nuevos.length === 0) {
    if (!DEPLOY) console.log('Modo prueba. Para cargar: node scripts/mvp/agenda-generar-turnos.js --deploy');
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const bak = path.join(ROOT, 'docs', 'ops', `backup-planillas-${today}`);
  fs.mkdirSync(bak, { recursive: true });
  fs.writeFileSync(path.join(bak, 'Agenda_Visitas-antes-turnos.csv'), valuesToCsv(values));
  const rows = nuevos.map((t) => header.map((h) => (h === 'estado' ? 'libre' : t[h] ?? '')));
  const steps = [];
  if (values.length === 0) {
    steps.push({
      name: 'Head',
      method: 'PUT',
      url: `https://sheets.googleapis.com/v4/spreadsheets/${IDS.crm}/values/${encodeURIComponent(sheet + '!A1')}?valueInputOption=RAW`,
      body: { values: [HEADER] },
    });
  }
  steps.push({
    name: 'Append',
    method: 'POST',
    url: `https://sheets.googleapis.com/v4/spreadsheets/${IDS.crm}/values/${encodeURIComponent(sheet + '!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    body: { values: rows },
  });
  const res = await httpSteps(key, cred, steps, '_TMP agenda append');
  if (res.Append?.error) throw new Error('No se pudieron cargar: ' + JSON.stringify(res.Append.error).slice(0, 200));
  console.log(`Listo: ${nuevos.length} turnos cargados. Backup en ${bak}`);
}

module.exports = { turnosDesde };
if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
