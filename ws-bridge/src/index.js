/**
 * Bridge realtime Nodo Propiedades
 * - WS  : ws://HOST:PORT/ws  (clientes del panel)
 * - HTTP: POST /emit         (n8n / bots → broadcast)
 * - GET /health
 * - POST /auth/registro | GET /auth/aprobar | POST /auth/login | GET /auth/me (cuentas del panel; ver auth.js)
 * - POST /rafaga/registrar | /rafaga/resolver (n8n: juntar mensajes seguidos del cliente)
 *
 * Eventos típicos: lead.updated | chat.message | stock.updated | leads.refresh
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { synthesizeArgentine, ttsInfo } from './tts.js';
import { guardarSnapshot, leerSnapshot, listarSnapshots } from './bot-config-history.js';
import { crearRafagas } from './rafaga.js';
import {
  asegurarSecreto,
  crearAlmacen,
  crearLimite,
  intentarLogin,
  leerCredenciales,
  leerEnv,
  leerSesion,
  pedirCuenta,
  resolverCuenta,
  verCuenta,
} from './auth.js';
import { paginaAprobacion } from './auth-pagina.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BOT_CONFIG_PATH = path.resolve(__dirname, '..', '..', 'data', 'bot-config.json');

/** Lee .env de la raíz del repo (ARRANQUE no exporta vars al hijo). */
const fileEnv = leerEnv();
function env(key, fallback = '') {
  const v = process.env[key] ?? fileEnv[key];
  return v === undefined || v === null ? fallback : String(v);
}

const PORT = Number(env('WS_BRIDGE_PORT', '3099'));
const HOST = env('WS_BRIDGE_HOST', '0.0.0.0') || '0.0.0.0';
const TOKEN = env('WS_BRIDGE_TOKEN', '').trim();
const PANEL_TOKEN = env('PANEL_API_TOKEN', '') || TOKEN;
const EMIT_WINDOW_MS = Number(env('WS_EMIT_RATE_WINDOW_MS', '60000'));
const EMIT_MAX_PER_WINDOW = Number(env('WS_EMIT_RATE_MAX', '60'));

const TONO_OK = new Set(['profesional_cercano', 'formal', 'distendido']);
const GUIA_TIPOS = new Set(['estilo', 'preguntar_antes', 'derivar']);

/** @type {Map<string, number[]>} */
const emitRateLog = new Map();

/** @type {Set<import('ws').WebSocket>} */
const clients = new Set();

const rafagas = crearRafagas();
const limiteLogin = crearLimite();
const limiteRegistro = crearLimite({ max: 5, ventanaMs: 60 * 60 * 1000 });
const cuentas = crearAlmacen();

/** Manda un aviso por mail (NOTIF-01 en n8n). No frena nada si falla. */
async function avisarPorMail(evento) {
  const env = leerEnv();
  try {
    const r = await fetch('http://127.0.0.1:5678/webhook/notif-mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Panel-Token': env.PANEL_API_TOKEN || '' },
      body: JSON.stringify(evento),
      signal: AbortSignal.timeout(8000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

/** Link público para aprobar (por ngrok → n8n PANEL-09 → este bridge); si no hay, el local. */
function linkAprobacion(token, accion) {
  const base = String(leerEnv().WEBHOOK_URL || '').replace(/\/$/, '');
  const q = `token=${encodeURIComponent(token)}&accion=${accion}`;
  return base ? `${base}/webhook/panel-cuenta?${q}` : `http://localhost:${PORT}/auth/aprobar?${q}`;
}

function json(res, status, body) {
  const raw = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-Bridge-Token, X-Panel-Token',
  });
  res.end(raw);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function tokenOk(req, body) {
  if (!TOKEN) return true;
  const header =
    req.headers['x-bridge-token'] ||
    (String(req.headers.authorization || '').startsWith('Bearer ')
      ? String(req.headers.authorization).slice(7)
      : '');
  const fromBody = body && typeof body.token === 'string' ? body.token : '';
  return String(header || fromBody).trim() === TOKEN;
}

function panelTokenOk(req) {
  if (!PANEL_TOKEN) return true;
  const header = String(req.headers['x-panel-token'] || '').trim();
  const bearer = String(req.headers.authorization || '').startsWith('Bearer ')
    ? String(req.headers.authorization).slice(7).trim()
    : '';
  return header === PANEL_TOKEN || bearer === PANEL_TOKEN;
}

/** Normaliza y valida bot-config (Fase 3 + campos Fase 4). */
function normalizeBotConfig(body) {
  const b = body && typeof body === 'object' ? body : {};
  const tono = String(b.tono || 'profesional_cercano');
  if (!TONO_OK.has(tono)) {
    return { ok: false, error: 'tono_invalido' };
  }
  const guiasIn = Array.isArray(b.guias) ? b.guias : [];
  if (guiasIn.length > 15) return { ok: false, error: 'guias_max_15' };
  const guias = [];
  for (const g of guiasIn) {
    const tipo = String(g?.tipo || '');
    const texto = String(g?.texto || '').trim();
    if (!GUIA_TIPOS.has(tipo)) return { ok: false, error: 'guia_tipo_invalido' };
    if (texto.length > 300) return { ok: false, error: 'guia_texto_largo' };
    if (texto) guias.push({ tipo, texto: texto.slice(0, 300) });
  }
  const cfg = {
    tono,
    umbral_derivacion: String(b.umbral_derivacion || 'normal'),
    horario_humano_desde: String(b.horario_humano_desde || '09:00'),
    horario_humano_hasta: String(b.horario_humano_hasta || '18:00'),
    mensaje_derivacion: String(b.mensaje_derivacion || 'te_paso'),
    vendedor_nombre: String(b.vendedor_nombre || 'Adrian'),
    panel_base_url: String(b.panel_base_url || 'http://localhost:5173'),
    inmobiliaria_nombre: String(b.inmobiliaria_nombre || ''),
    asesor_nombre: String(b.asesor_nombre || ''),
    zonas: Array.isArray(b.zonas)
      ? b.zonas.map((z) => String(z || '').trim()).filter(Boolean).slice(0, 30)
      : [],
    operaciones: Array.isArray(b.operaciones)
      ? b.operaciones.map((o) => String(o || '').trim()).filter(Boolean)
      : [],
    guias,
    ejemplo_estilo: String(b.ejemplo_estilo || '').slice(0, 400),
    mandar_en_partes: b.mandar_en_partes === false ? false : true,
  };
  return { ok: true, config: cfg };
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'local';
}

function emitRateOk(ip) {
  const now = Date.now();
  const prev = emitRateLog.get(ip) || [];
  const recent = prev.filter((t) => now - t < EMIT_WINDOW_MS);
  if (recent.length >= EMIT_MAX_PER_WINDOW) return false;
  recent.push(now);
  emitRateLog.set(ip, recent);
  return true;
}

function broadcast(event) {
  const msg = JSON.stringify(event);
  let sent = 0;
  for (const ws of clients) {
    if (ws.readyState === 1) {
      ws.send(msg);
      sent += 1;
    }
  }
  return sent;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'OPTIONS') {
    json(res, 204, {});
    return;
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    json(res, 200, {
      ok: true,
      clients: clients.size,
      port: PORT,
      auth: Boolean(TOKEN),
      emitRate: { windowMs: EMIT_WINDOW_MS, max: EMIT_MAX_PER_WINDOW },
      tts: ttsInfo(),
      rafagas: rafagas.tamanio(),
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/bot-config') {
    if (!panelTokenOk(req)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    try {
      const raw = fs.readFileSync(BOT_CONFIG_PATH, 'utf8');
      json(res, 200, { ok: true, config: JSON.parse(raw) });
    } catch (err) {
      json(res, 200, {
        ok: true,
        config: {
          tono: 'profesional_cercano',
          umbral_derivacion: 'normal',
          horario_humano_desde: '09:00',
          horario_humano_hasta: '18:00',
          mensaje_derivacion: 'te_paso',
          vendedor_nombre: 'Adrian',
          panel_base_url: 'http://localhost:5173',
        },
      });
    }
    return;
  }

  if (req.method === 'GET' && url.pathname === '/bot-config/history') {
    if (!panelTokenOk(req)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    json(res, 200, { ok: true, items: listarSnapshots(BOT_CONFIG_PATH) });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/bot-config/restore') {
    if (!panelTokenOk(req)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    const cfg = leerSnapshot(BOT_CONFIG_PATH, body.id);
    if (!cfg) {
      json(res, 404, { ok: false, error: 'snapshot_no_encontrado' });
      return;
    }
    try {
      guardarSnapshot(BOT_CONFIG_PATH);
      fs.mkdirSync(path.dirname(BOT_CONFIG_PATH), { recursive: true });
      fs.writeFileSync(BOT_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
      json(res, 200, { ok: true, config: cfg });
    } catch (err) {
      json(res, 500, { ok: false, error: err instanceof Error ? err.message : 'write_fail' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/bot-config') {
    if (!panelTokenOk(req)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    const norm = normalizeBotConfig(body);
    if (!norm.ok) {
      json(res, 400, { ok: false, error: norm.error });
      return;
    }
    const cfg = norm.config;
    try {
      fs.mkdirSync(path.dirname(BOT_CONFIG_PATH), { recursive: true });
      guardarSnapshot(BOT_CONFIG_PATH);
      fs.writeFileSync(BOT_CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
      json(res, 200, { ok: true, config: cfg });
    } catch (err) {
      json(res, 500, { ok: false, error: err instanceof Error ? err.message : 'write_fail' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/auth/login') {
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    const ip = String(req.socket.remoteAddress || 'desconocida');
    const [status, out] = intentarLogin({ email: body.email, clave: body.clave, ip }, leerCredenciales(), limiteLogin, cuentas);
    json(res, status, out);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/auth/registro') {
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    asegurarSecreto();
    const ip = String(req.socket.remoteAddress || 'desconocida');
    const [status, out, token] = pedirCuenta(
      { email: body.email, clave: body.clave, nombre: body.nombre, ip },
      leerCredenciales(),
      cuentas,
      limiteRegistro,
    );
    if (token) {
      out.aviso = await avisarPorMail({
        tipo: 'cuenta_pedida',
        nombre: out.email,
        cuenta_nombre: String(body.nombre || '').trim(),
        cuenta_email: out.email,
        link_aprobar: linkAprobacion(token, 'aprobar'),
        link_rechazar: linkAprobacion(token, 'rechazar'),
      });
    }
    json(res, status, out);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/auth/aprobar') {
    const accion = url.searchParams.get('accion') === 'rechazar' ? 'rechazar' : 'aprobar';
    const token = url.searchParams.get('token') || '';
    if (url.searchParams.get('confirmar') !== '1') {
      const v = verCuenta(token, cuentas);
      res.writeHead(v.ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(paginaAprobacion(v, { token, accion }));
      return;
    }
    const r = resolverCuenta(token, accion, cuentas);
    if (r.ok && r.accion === 'aprobada') {
      await avisarPorMail({ tipo: 'cuenta_aprobada', para: r.email, nombre: r.nombre || r.email });
    }
    res.writeHead(r.ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(paginaAprobacion(r));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/auth/me') {
    const auth = String(req.headers.authorization || '');
    const sesion = auth.startsWith('Bearer ') ? leerSesion(auth.slice(7).trim(), leerCredenciales(), cuentas) : null;
    json(res, sesion ? 200 : 401, sesion ? { ok: true, ...sesion } : { ok: false, error: 'sin_sesion' });
    return;
  }

  if (req.method === 'POST' && (url.pathname === '/rafaga/registrar' || url.pathname === '/rafaga/resolver')) {
    if (!panelTokenOk(req)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    const r =
      url.pathname === '/rafaga/registrar'
        ? rafagas.registrar(body.chat_id, body.update_id, body.texto)
        : rafagas.resolver(body.chat_id, body.update_id);
    json(res, 200, { ok: true, ...r });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/tts') {
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    const text = String(body.text || '').trim();
    if (!text) {
      json(res, 400, { ok: false, error: 'text_requerido' });
      return;
    }
    try {
      const audio = await synthesizeArgentine(text, {
        voice: body.voice,
        rate: typeof body.rate === 'number' ? body.rate : undefined,
        pitch: typeof body.pitch === 'string' ? body.pitch : undefined,
      });
      res.writeHead(200, {
        'Content-Type': 'audio/webm',
        'Content-Length': audio.length,
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Bridge-Token',
        'Cache-Control': 'no-store',
      });
      res.end(audio);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'tts_error';
      console.error('[tts]', msg);
      json(res, 500, { ok: false, error: msg });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/emit') {
    let body;
    try {
      body = await readBody(req);
    } catch {
      json(res, 400, { ok: false, error: 'json_invalido' });
      return;
    }
    if (!tokenOk(req, body)) {
      json(res, 401, { ok: false, error: 'token_invalido' });
      return;
    }
    const ip = clientIp(req);
    if (!emitRateOk(ip)) {
      json(res, 429, { ok: false, error: 'rate_limit', retryAfterMs: EMIT_WINDOW_MS });
      return;
    }
    const type = String(body.type || body.event || '').trim();
    if (!type) {
      json(res, 400, { ok: false, error: 'type_requerido' });
      return;
    }
    const payload =
      body.payload !== undefined
        ? body.payload
        : (() => {
            const { type: _t, event: _e, token: _tok, payload: _p, ...rest } =
              body;
            return rest;
          })();
    const event = {
      type,
      payload,
      at: new Date().toISOString(),
    };
    const sent = broadcast(event);
    console.log(`[emit] ${type} → ${sent} client(s)`);
    json(res, 200, { ok: true, type, sent, at: event.at });
    return;
  }

  json(res, 404, { ok: false, error: 'not_found' });
});

const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  clients.add(ws);
  ws.send(
    JSON.stringify({
      type: 'bridge.hello',
      payload: { clients: clients.size },
      at: new Date().toISOString(),
    }),
  );
  ws.on('message', (data) => {
    const text = String(data || '');
    if (text === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', at: new Date().toISOString() }));
    }
  });
  ws.on('close', () => clients.delete(ws));
  ws.on('error', () => clients.delete(ws));
});

server.listen(PORT, HOST, () => {
  console.log(`[ws-bridge] http://${HOST}:${PORT}/health`);
  console.log(`[ws-bridge] ws://${HOST}:${PORT}/ws`);
  console.log(`[ws-bridge] POST /emit  auth=${TOKEN ? 'on' : 'off'}`);
  console.log(`[ws-bridge] POST /tts   voz=${ttsInfo().voice}`);
});
