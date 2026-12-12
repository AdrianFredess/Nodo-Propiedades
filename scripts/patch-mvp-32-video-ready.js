#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 32: listo para grabar el video.
 *
 * 1) Un solo envío por mensaje (Parsear Respuesta ya no manda a Telegram).
 * 2) bot-config alineado al guion (entrevista sección E).
 * 3) Chequeos: bridge, emits, workflows ON, dueño ignorado.
 *
 * Uso: node scripts/patch-mvp-32-video-ready.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');

const BOT_IDS = {
  'Bot Telegram Inmobiliaria': '8JoSfkcn3pE1f0av',
  'Bot Prueba Panel': 'ajLuK7DNMqnJdogw',
};

const BOT_FILES = [
  'workflows/Bot Telegram Inmobiliaria.json',
  'workflows/Bot Prueba Panel.json',
];

const VIDEO_CONFIG = {
  tono: 'profesional_cercano',
  umbral_derivacion: 'normal',
  horario_humano_desde: '09:00',
  horario_humano_hasta: '18:00',
  mensaje_derivacion: 'te_paso',
  vendedor_nombre: 'Adrián',
  panel_base_url: 'http://localhost:5173',
  inmobiliaria_nombre: 'Nodo Propiedades',
  asesor_nombre: 'Matías',
  zonas: [
    'Capital',
    'Godoy Cruz',
    'Chacras de Coria',
    'Luján',
    'Maipú',
    'Guaymallén',
    'Las Heras',
  ],
  operaciones: ['venta', 'alquiler'],
  guias: [
    {
      tipo: 'estilo',
      texto:
        'Hola! Cómo estás? Te paso las opciones que tengo en esa zona. Si alguna te gusta, coordinamos para que la veas esta semana.',
    },
    {
      tipo: 'preguntar_antes',
      texto:
        'Preguntar si es para comprar o alquilar, la zona y el presupuesto aproximado.',
    },
    {
      tipo: 'derivar',
      texto:
        'Derivar si quiere hacer una oferta o contraoferta, si pide hablar con una persona, si está enojado, o si pregunta por financiación o temas legales. No negociar precios ni prometer descuentos.',
    },
  ],
  ejemplo_estilo:
    'Hola! Cómo estás? Te paso las opciones que tengo en esa zona. Si alguna te gusta, coordinamos para que la veas esta semana.',
  mandar_en_partes: true,
  no_prometer:
    'No prometer descuentos, precios distintos a los publicados, disponibilidad sin confirmar, ni plazos de escritura. Temporario no.',
  horario_texto:
    'Lunes a viernes 9 a 18 y sábados 9 a 13. Visitas con un asesor, con 24 h de anticipación.',
};

function cortarDobleEnvio(wf) {
  const out = wf.connections?.['Parsear Respuesta']?.main?.[0];
  if (!out) return false;
  const before = out.length;
  wf.connections['Parsear Respuesta'].main[0] = out.filter(
    (e) => e.node !== 'IF Debe Responder TG',
  );
  return wf.connections['Parsear Respuesta'].main[0].length !== before;
}

function settingsKeep(wf) {
  const settings = {};
  for (const k of [
    'executionOrder',
    'saveDataErrorExecution',
    'saveDataSuccessExecution',
    'saveManualExecutions',
    'saveExecutionProgress',
  ]) {
    if (wf.settings && wf.settings[k] !== undefined) settings[k] = wf.settings[k];
  }
  if (!settings.executionOrder) settings.executionOrder = 'v1';
  return settings;
}

async function deployBot(key, id, diskWf) {
  const live = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
  const changes = [];
  if (cortarDobleEnvio(live)) changes.push('un solo envío');
  // Asegurar emit URL en vivo
  const EMIT =
    '={{ ($env.WS_BRIDGE_HTTP || "http://host.docker.internal:3099") + "/emit" }}';
  for (const n of live.nodes || []) {
    if (
      n.type === 'n8n-nodes-base.httpRequest' &&
      /^Emit (Panel Realtime|Lead Updated|Advisor Action)/.test(String(n.name || ''))
    ) {
      if (String(n.parameters?.url || '') !== EMIT) {
        n.parameters.url = EMIT;
        changes.push(`emit ${n.name}`);
      }
    }
  }
  // Copiar nodos de envío desde disco solo si el vivo aún tiene doble cableado arreglado
  // (ya aplicado arriba). Guardar connections + nodes del vivo.
  if (!changes.length) {
    console.log(`${live.name}: sin cambios en vivo`);
    return;
  }
  await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
  try {
    const put = await request('PUT', `/api/v1/workflows/${id}`, key, {
      name: live.name,
      nodes: live.nodes,
      connections: live.connections,
      settings: settingsKeep(live),
      staticData: live.staticData ?? undefined,
    });
    if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
  } finally {
    const a = await request('POST', `/api/v1/workflows/${id}/activate`, key);
    if (a.status >= 400) console.error(`  ¡OJO! ${live.name} quedó apagado`);
  }
  console.log(`${live.name}: deploy OK (${changes.join(', ')})`);
}

function writeBotConfig() {
  const p = path.join(ROOT, 'data', 'bot-config.json');
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const prev = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  const next = { ...prev, ...VIDEO_CONFIG };
  fs.writeFileSync(p, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

async function health() {
  const checks = [];
  for (const [name, url] of [
    ['n8n', 'http://127.0.0.1:5678/healthz'],
    ['ws-bridge', 'http://127.0.0.1:3099/health'],
    ['front', 'http://127.0.0.1:5173/'],
  ]) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
      checks.push(`${name}: ${r.status}`);
    } catch {
      checks.push(`${name}: DOWN`);
    }
  }
  return checks;
}

async function main() {
  loadEnv();
  console.log('=== patch-mvp-32-video-ready ===');

  // 1) Disco: cortar doble envío
  for (const rel of BOT_FILES) {
    const full = path.join(ROOT, rel);
    const wf = JSON.parse(fs.readFileSync(full, 'utf8'));
    const changed = cortarDobleEnvio(wf);
    if (changed) {
      fs.writeFileSync(full, JSON.stringify(wf, null, 2) + '\n', 'utf8');
      console.log(`${wf.name}: JSON → un solo envío`);
    } else {
      console.log(`${wf.name}: JSON ya OK`);
    }
  }

  // bot-config: NO se pisa acá (solo a pedido explícito del dueño).

  // 3) Deploy
  if (DEPLOY) {
    const key = apiKey();
    for (const [name, id] of Object.entries(BOT_IDS)) {
      const rel = BOT_FILES.find((f) => f.includes(name.includes('Prueba') ? 'Prueba' : 'Telegram'));
      const disk = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
      await deployBot(key, id, disk);
    }
  } else {
    console.log('\nModo prueba. Para aplicar en n8n: node scripts/patch-mvp-32-video-ready.js --deploy');
  }

  // 4) Health
  const h = await health();
  console.log('health:', h.join(' | '));

  // 5) Owner + demo env
  const owner = String(process.env.OWNER_TELEGRAM_CHAT_ID || '').trim();
  console.log(
    owner
      ? 'OWNER_TELEGRAM_CHAT_ID: seteado (grupo Ventas)'
      : 'AVISO: falta OWNER_TELEGRAM_CHAT_ID en .env',
  );
  const demos = String(process.env.DEMO_CHAT_IDS || '').trim();
  console.log(demos ? 'DEMO_CHAT_IDS: seteado' : 'AVISO: DEMO_CHAT_IDS vacío (demo:reset no limpia chats)');

  console.log('\nSiguiente: pnpm demo:cero -- --si  →  panel En vivo  →  grabar');
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
