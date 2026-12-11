'use strict';
/* mvp-29: Bandeja del panel. Arma la lista de chats desde la memoria del bot (Hoja 1) y prepara
 * las acciones "IA activa / pausada" y "Enviar" sin tocar nada si algo no cuadra. */

const BJ_MAX_HIST = 48; // igual que IC_HISTORIAL_STORE_MAX del bot
const BJ_MAX_TEXTO = 4000;
const BJ_PAUSA = /^(si|sí|true|1|paused|caliente)$/;

/** Chats de "Probar" (894 + 6 dígitos) y de las validaciones (999888 + 3) no son clientes. */
function bjEsPrueba(chatId) {
  const id = String(chatId || '').trim();
  return !id || /^894\d{6}$/.test(id) || /^999888\d{3}$/.test(id);
}

function bjCanal(row) {
  const c = String((row && (row.canal || row.canal_origen)) || '').trim().toLowerCase();
  if (c === 'whatsapp' || c === 'telegram' || c === 'messenger') return c;
  return /^549\d{10}$/.test(String((row && row.chat_id) || '').trim()) ? 'whatsapp' : 'telegram';
}

/**
 * Qué hace la IA en ese chat. 'activa' en bot_paused = la activaste a mano (responde aunque el
 * cliente esté caliente). Caliente sin eso = pausada, porque el bot le pasa el chat al asesor.
 */
function bjEstadoIa(row) {
  const modo = String((row && row.bot_paused) || '').trim().toLowerCase();
  if (modo === 'activa') return { ia: 'activa', motivo: 'manual' };
  if (BJ_PAUSA.test(modo)) return { ia: 'pausada', motivo: 'pausada' };
  const temp = String((row && (row.temperatura || row.temperature)) || '').trim().toLowerCase();
  if (temp === 'caliente') return { ia: 'pausada', motivo: 'caliente' };
  return { ia: 'activa', motivo: 'normal' };
}

function bjHistorial(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const v = JSON.parse(String(raw || '[]'));
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

function bjMensajes(historial) {
  const out = [];
  historial.forEach((m, i) => {
    if (!m || typeof m !== 'object') return;
    const texto = String(m.content == null ? '' : m.content).trim();
    if (!texto) return;
    const autor = m.role === 'user' ? 'cliente' : m.autor === 'asesor' ? 'asesor' : 'ia';
    const fichas = Array.isArray(m.fichas) ? m.fichas.length : 0;
    out.push({ id: String(i), autor, texto, ts: String(m.ts || ''), ...(fichas ? { fichas } : {}) });
  });
  return out;
}

function bjTs(v) {
  const t = Date.parse(String(v || ''));
  return Number.isNaN(t) ? 0 : t;
}

/** rows = filas de Hoja 1. Devuelve { conversaciones } ordenadas por la última actividad. */
function armarBandeja(rows) {
  const porChat = new Map();
  for (const row of rows || []) {
    if (!row || row.error) continue;
    const chatId = String(row.chat_id || '').trim();
    if (bjEsPrueba(chatId)) continue;
    const mensajes = bjMensajes(bjHistorial(row.historial_json));
    const ultimo = mensajes[mensajes.length - 1];
    const ultimaActividad = (ultimo && ultimo.ts) || String(row.ultima_actualizacion || row.fecha || '');
    const canal = bjCanal(row);
    const prev = porChat.get(chatId);
    if (prev && bjTs(prev.ultimaActividad) >= bjTs(ultimaActividad)) continue;
    porChat.set(chatId, {
      chatId,
      leadId: canal + ':' + chatId,
      canal,
      nombre: String(row.nombre || row.nombre_usuario || '').trim(),
      temperatura: String(row.temperatura || row.temperature || '').trim().toLowerCase() || 'frio',
      ...bjEstadoIa(row),
      ultimaActividad,
      mensajes,
    });
  }
  const conversaciones = [...porChat.values()].sort((a, b) => bjTs(b.ultimaActividad) - bjTs(a.ultimaActividad));
  return { conversaciones };
}

/** Valida el pedido del panel. Devuelve { ok, accion, chat_id, texto, activa } o { ok:false, error }. */
function validarAccion(body) {
  const b = body && typeof body === 'object' ? body : {};
  const accion = String(b.accion || '').trim();
  const chatId = String(b.chat_id || '').trim();
  if (!/^-?\d{5,20}$/.test(chatId)) return { ok: false, error: 'chat_invalido' };
  if (accion === 'ia') {
    if (typeof b.activa !== 'boolean') return { ok: false, error: 'falta_activa' };
    return { ok: true, accion, chat_id: chatId, activa: b.activa };
  }
  if (accion === 'enviar') {
    const texto = String(b.texto || '').replace(/\r\n/g, '\n').trim();
    if (!texto) return { ok: false, error: 'texto_vacio' };
    if (texto.length > BJ_MAX_TEXTO) return { ok: false, error: 'texto_largo' };
    return { ok: true, accion, chat_id: chatId, texto };
  }
  return { ok: false, error: 'accion_invalida' };
}

/**
 * Con la fila del chat, arma lo que hay que guardar. Enviar pausa la IA en ese chat (escribiste
 * vos: que no conteste encima) y suma el mensaje a la memoria del bot, marcado como del asesor.
 */
function prepararAccion(pedido, row, ahora) {
  if (!row || String(row.chat_id || '').trim() !== pedido.chat_id) {
    return { ok: false, error: 'chat_no_encontrado' };
  }
  const ts = new Date(ahora || Date.now()).toISOString();
  const canal = bjCanal(row);
  if (pedido.accion === 'ia') {
    return { ok: true, accion: 'ia', chat_id: pedido.chat_id, canal, bot_paused: pedido.activa ? 'activa' : 'si', ts };
  }
  let hist = bjHistorial(row.historial_json).concat({ role: 'assistant', content: pedido.texto, ts, autor: 'asesor' });
  if (hist.length > BJ_MAX_HIST) hist = hist.slice(hist.length - BJ_MAX_HIST);
  return {
    ok: true,
    accion: 'enviar',
    chat_id: pedido.chat_id,
    canal,
    texto: pedido.texto,
    bot_paused: 'si',
    historial_json: JSON.stringify(hist),
    turno: Number(row.turno || 0) || 0,
    ts,
  };
}

/** ¿Salió el mensaje? raw = salida del nodo de Telegram o de Evolution. */
function envioOk(canal, raw) {
  const r = raw || {};
  if (r.error) return false;
  if (canal === 'whatsapp') {
    if (Number(r.statusCode || 0) >= 400) return false;
    return Boolean((r.key && r.key.id) || (Array.isArray(r.messages) && r.messages.length));
  }
  return Boolean(r.message_id || (r.result && r.result.message_id) || r.ok === true);
}

if (typeof module !== 'undefined') {
  module.exports = { armarBandeja, validarAccion, prepararAccion, envioOk, bjEstadoIa, bjCanal, bjEsPrueba };
}
