// PANEL-08 · Procesar Agenda (mvp-08). GET = listar; POST = confirmar | cancelar un turno.
const root = $('Check Panel Auth').first().json || {};
const body = root.body && typeof root.body === 'object' ? root.body : {};
const action = String(body.action || '').trim().toLowerCase();
const rows = $input.all().map((i) => i.json).filter((r) => r && !r.error && r.slot_id);

const pick = (r) => ({
  slot_id: String(r.slot_id || ''),
  fecha: String(r.fecha || ''),
  hora: String(r.hora || ''),
  estado: String(r.estado || 'libre').toLowerCase(),
  chat_id: String(r.chat_id || ''),
  nombre: String(r.nombre || ''),
  telefono: String(r.telefono || ''),
  zona_propiedad: String(r.zona_propiedad || ''),
  comentario: String(r.comentario || ''),
  canal: String(r.canal || ''),
});

if (!action) {
  // Lista: desde hace 7 días hasta dentro de 60.
  const desde = Date.now() - 7 * 86400000;
  const hasta = Date.now() + 60 * 86400000;
  const visitas = rows.map(pick).filter((v) => {
    const t = new Date(v.fecha + 'T12:00:00').getTime();
    return Number.isFinite(t) && t >= desde && t <= hasta;
  });
  return [{ json: { mode: 'list', ok: true, visitas } }];
}

const slotId = String(body.slot_id || '').trim();
if (!['confirmar', 'cancelar'].includes(action)) {
  return [{ json: { mode: 'error', ok: false, error: 'accion_invalida' } }];
}
const row = rows.find((r) => String(r.slot_id) === slotId);
if (!row) return [{ json: { mode: 'error', ok: false, error: 'turno_inexistente' } }];
const v = pick(row);
if (action === 'confirmar' && v.estado !== 'a_confirmar') {
  return [{ json: { mode: 'error', ok: false, error: 'turno_no_pendiente' } }];
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const m = v.fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/);
const cuando = m
  ? (() => {
      const d = new Date(+m[1], +m[2] - 1, +m[3]);
      return 'el ' + DIAS[d.getDay()] + ' ' + d.getDate() + ' a las ' + v.hora;
    })()
  : v.fecha + ' ' + v.hora;
const primer = (v.nombre || '').split(' ')[0];

const update =
  action === 'confirmar'
    ? { ...v, estado: 'confirmado' }
    : { ...v, estado: 'libre', chat_id: '', nombre: '', telefono: '', zona_propiedad: '', comentario: '' };

// La hoja no guarda el canal: los ids de Telegram tienen hasta 11 dígitos;
// los de WhatsApp son teléfonos con 549… (13 dígitos). No se manda por el canal equivocado.
const esTelegram = (!v.canal || v.canal === 'telegram') && /^-?\d{5,11}$/.test(v.chat_id);
return [
  {
    json: {
      mode: 'update',
      ok: true,
      action,
      update,
      chat_id: v.chat_id,
      avisar_cliente: action === 'confirmar' && esTelegram,
      texto_cliente:
        'Hola' +
        (primer ? ' ' + primer : '') +
        '! Te confirmo la visita ' +
        cuando +
        (v.zona_propiedad ? ' (' + v.zona_propiedad + ')' : '') +
        '. Te esperamos. Si te surge algo, avisame por acá.',
    },
  },
];
