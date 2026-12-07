'use strict';
/* mvp-21: recordatorio de visita (idea de NODO OMNICRM 71f-1: booking.before_start). */

const RV_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const RV_OFFSET_H = 3; // Mendoza: UTC-3, sin horario de verano

/** "2026-12-08" + "16:00" (hora de Mendoza) → milisegundos UTC. NaN si no se entiende. */
function rvInstante(fecha, hora) {
  const f = String(fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const h = String(hora || '').match(/^(\d{1,2}):(\d{2})/);
  if (!f || !h) return NaN;
  return Date.UTC(+f[1], +f[2] - 1, +f[3], +h[1] + RV_OFFSET_H, +h[2]);
}

/** Día en Mendoza como número de días desde 1970 (para comparar hoy / mañana). */
function rvDiaMendoza(ms) {
  return Math.floor((ms - RV_OFFSET_H * 3600000) / 86400000);
}

function rvCuando(visitaMs, ahoraMs) {
  const dif = rvDiaMendoza(visitaMs) - rvDiaMendoza(ahoraMs);
  const d = new Date(visitaMs - RV_OFFSET_H * 3600000);
  const hora = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  if (dif === 0) return 'hoy a las ' + hora;
  if (dif === 1) return 'mañana a las ' + hora;
  return 'el ' + RV_DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' a las ' + hora;
}

/**
 * Visitas confirmadas que empiezan dentro de `ventanaH` horas, por Telegram, sin recordar.
 * Devuelve [{ clave, chat_id, texto }]. `recordados` es { clave: ms }.
 */
function elegirRecordatorios(rows, ahoraMs, recordados, ventanaH) {
  const out = [];
  const ventana = (ventanaH || 24) * 3600000;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || String(r.estado || '').toLowerCase() !== 'confirmado') continue;
    const chat = String(r.chat_id || '').trim();
    if (!/^\d{5,11}$/.test(chat)) continue; // solo Telegram (los de WhatsApp son 549…)
    if (r.canal && String(r.canal).toLowerCase() !== 'telegram') continue;
    const t = rvInstante(r.fecha, r.hora);
    if (!Number.isFinite(t) || t <= ahoraMs || t - ahoraMs > ventana) continue;
    const clave = [r.slot_id, r.fecha, r.hora, chat].join('|');
    if (recordados && recordados[clave]) continue;
    const primer = String(r.nombre || '').trim().split(/\s+/)[0];
    const zona = String(r.zona_propiedad || '').trim();
    out.push({
      clave,
      chat_id: chat,
      texto:
        'Hola' +
        (primer ? ' ' + primer : '') +
        '! Te recuerdo la visita ' +
        ('de ' + rvCuando(t, ahoraMs)).replace(/^de el /, 'del ') +
        (zona ? ' en ' + zona : '') +
        '. Si te surge algo, avisame por acá y la pasamos para otro día.',
    });
  }
  return out;
}

if (typeof module !== 'undefined') module.exports = { elegirRecordatorios, rvInstante, rvCuando };
