#!/usr/bin/env node
'use strict';

/**
 * pnpm wa:simular — conversa con Matías por el camino real de WhatsApp (WA-01), sin celular.
 *
 * Manda cada mensaje al webhook de Evolution como si viniera de un número de prueba y muestra,
 * en orden, lo que Matías le mandaría (textos y fotos con su epígrafe). Sirve para revisar
 * respuestas antes de grabar. El número tiene que estar en WA_DEMO_PERMITIDOS y no ser real:
 * Evolution intenta mandar y falla, así que a nadie le llega nada.
 *
 * Uso:
 *   pnpm wa:simular                         → la charla del guion
 *   pnpm wa:simular -- "hola" "busco depto en godoy cruz"
 *   opciones: --numero 5492610000099 --nombre "Lucía Gómez"
 * Cada corrida usa un chat nuevo (el número base con un prefijo al azar: la lista de permitidos lo
 * acepta) y al terminar borra ese chat de las planillas, así no aparece en el panel.
 * Con --dejar no lo borra (para verlo en la Bandeja).
 */
const { loadEnv, apiKey, request, sheetsCred, httpSteps } = require('../lib/n8n-http-helper');
const { IDS } = require('../patch-mvp-f1-planillas');

const WA_ID = 'jXXuEXEwtAKvwHHx';
const GUION = [
  'Hola, buenas noches',
  'Busco un departamento para comprar en Godoy Cruz',
  'Hasta 90 mil dólares',
  '¿La segunda tiene cochera?',
  '¿La puedo ver el sábado a la mañana?',
];

function arg(nombre, def) {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : def;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ejecucionesDesde(key, desde) {
  const r = await request('GET', `/api/v1/executions?limit=25&includeData=true&workflowId=${WA_ID}`, key);
  return (r.json.data || []).filter((e) => Date.parse(e.startedAt) >= desde - 500);
}

function salida(e, nodo) {
  const runs = (e.data && e.data.resultData && e.data.resultData.runData && e.data.resultData.runData[nodo]) || [];
  return runs.flatMap((run) => ((run.data && run.data.main && run.data.main[0]) || []).map((it) => it.json));
}

async function mandar(key, numero, nombre, texto) {
  const id = 'SIM' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase();
  const body = {
    event: 'messages.upsert',
    instance: process.env.EVOLUTION_INSTANCE || 'nodo-propiedades',
    data: {
      key: { remoteJid: `${numero}@s.whatsapp.net`, fromMe: false, id },
      pushName: nombre,
      message: { conversation: texto },
      messageType: 'conversation',
      messageTimestamp: Math.floor(Date.now() / 1000),
    },
  };
  const base = (process.env.N8N_BASE_URL || 'http://127.0.0.1:5678').replace(/\/$/, '');
  const r = await fetch(`${base}/webhook/evolution-whatsapp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`El webhook respondió ${r.status}`);
}

/** Espera a que terminen las ejecuciones de este mensaje y devuelve lo que se mandó. */
async function esperarRespuesta(key, desde) {
  const limite = Date.now() + 120_000;
  let quieto = 0;
  let ultimo = '';
  while (Date.now() < limite) {
    await sleep(3000);
    const ej = await ejecucionesDesde(key, desde);
    const corriendo = ej.some((e) => !e.stoppedAt || e.status === 'running' || e.status === 'waiting');
    const firma = ej.map((e) => e.id + e.status).join(',');
    if (!corriendo && ej.length && firma === ultimo) quieto += 1;
    else quieto = 0;
    ultimo = firma;
    if (quieto >= 2) {
      const envios = ej
        .sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
        .flatMap((e) => salida(e, 'Armar Envío WA'));
      const errores = ej.filter((e) => e.status === 'error').map((e) => (e.data.resultData.error || {}).message || 'error');
      return { envios, errores, ejecuciones: ej.length };
    }
  }
  return { envios: [], errores: ['No terminó en 2 minutos'], ejecuciones: 0 };
}

async function main() {
  loadEnv();
  const key = apiKey();
  const base = String(arg('numero', '5492610000099')).replace(/\D/g, '');
  const permitidos = String(process.env.WA_DEMO_PERMITIDOS || '').replace(/\s/g, '');
  if (!permitidos.split(',').some((p) => p && (base.endsWith(p) || p.endsWith(base)))) {
    throw new Error(`Agregá ${base} a WA_DEMO_PERMITIDOS en .env y corré docker compose up -d (es un número de prueba).`);
  }
  const numero = String(10 + Math.floor(Math.random() * 89)) + base;
  const nombre = arg('nombre', 'Lucía Gómez');
  const sueltos = process.argv.slice(2).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--'));
  const mensajes = sueltos.length ? sueltos : GUION;

  for (const texto of mensajes) {
    const desde = Date.now();
    console.log(`\n👤 ${nombre}: ${texto}`);
    await mandar(key, numero, nombre, texto);
    const r = await esperarRespuesta(key, desde);
    if (!r.envios.length) console.log('   (Matías no mandó nada)');
    for (const e of r.envios) {
      if (e.tipo === 'imagen') console.log(`   🖼  ${String(e.caption || '').split('\n').join(' / ')}`);
      else console.log(`   🤖 ${String(e.texto || e.text || '').split('\n').join('\n      ')}`);
    }
    if (r.ejecuciones > 1) console.log(`   (${r.ejecuciones} ejecuciones)`);
    for (const err of r.errores) console.log(`   ⚠ ${err}`);
  }
  if (!process.argv.includes('--dejar')) await borrarChat(key, numero);
}

/** Borra las filas de este chat de prueba de las planillas del panel. */
async function borrarChat(key, chatId) {
  const B = 'https://sheets.googleapis.com/v4/spreadsheets/';
  const hojas = [
    [IDS.historial, 'Hoja 1', 'A'],
    [IDS.crm, 'Leads_Bot', 'A'],
    [IDS.crm, 'Consultas', 'B'],
    [IDS.guardar_lead, 'Leads_Completos', 'A'],
  ];
  const { cred } = await sheetsCred(key);
  const docs = [...new Set(hojas.map(([d]) => d))];
  const pasos = [
    ...docs.map((d, i) => ({ name: 'm' + i, url: `${B}${d}?fields=sheets.properties(title,sheetId)` })),
    ...hojas.map(([d, h, col], i) => ({ name: 'v' + i, url: `${B}${d}/values/${encodeURIComponent(h)}!${col}:${col}` })),
  ];
  const o = await httpSteps(key, cred, pasos);
  const borrar = [];
  hojas.forEach(([d, h], i) => {
    const meta = o['m' + docs.indexOf(d)];
    const sheet = ((meta && meta.sheets) || []).find((x) => x.properties.title === h);
    const filas = ((o['v' + i] && o['v' + i].values) || [])
      .map((r, j) => (String(r[0] || '') === chatId ? j : -1))
      .filter((j) => j > 0)
      .sort((a, b) => b - a);
    if (sheet && filas.length) {
      borrar.push({
        name: 'b' + i,
        method: 'POST',
        url: `${B}${d}:batchUpdate`,
        body: { requests: filas.map((j) => ({ deleteDimension: { range: { sheetId: sheet.properties.sheetId, dimension: 'ROWS', startIndex: j, endIndex: j + 1 } } })) },
      });
    }
  });
  if (borrar.length) await httpSteps(key, cred, borrar);
  console.log(`\n(chat de prueba ${chatId} borrado de las planillas)`);
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
