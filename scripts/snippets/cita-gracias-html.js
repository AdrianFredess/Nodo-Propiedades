// CITA-01 · HTML Gracias (mvp-08)
const j = $json;
const ok = j.ok !== false && !j.error;
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const m = String(j.fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
const cuando = m
  ? (() => {
      const d = new Date(+m[1], +m[2] - 1, +m[3]);
      return DIAS[d.getDay()] + ' ' + d.getDate() + ' de ' + MESES[d.getMonth()] + ' a las ' + String(j.hora || '');
    })()
  : String(j.fecha || '') + ' ' + String(j.hora || '');
const base =
  '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>' +
  '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Manrope:wght@400;700&display=swap" rel="stylesheet"/>' +
  '<style>body{margin:0;font-family:Manrope,system-ui,sans-serif;background:#f7f5f0;color:#1b211e;display:grid;place-items:center;min-height:100vh;padding:20px;box-sizing:border-box}' +
  '.c{background:#fff;border:1px solid #e3e0d7;border-radius:18px;padding:30px 26px;max-width:440px;text-align:center;box-shadow:0 10px 30px rgba(27,33,30,.08)}' +
  'h1{font-family:Fraunces,Georgia,serif;margin:0 0 10px;font-size:1.6rem}p{color:#667069;line-height:1.5;margin:0 0 8px}strong{color:#1b211e}' +
  '.ok{width:54px;height:54px;border-radius:50%;background:#e5f3ec;color:#2f7a55;display:grid;place-items:center;font-size:28px;margin:0 auto 14px}' +
  'a{display:inline-block;margin-top:12px;color:#123f35;font-weight:700}</style></head><body><div class="c">';
const html = ok
  ? base +
    '<div class="ok">✓</div><h1>¡Listo!</h1><p>Pediste la visita para el <strong>' +
    cuando +
    '</strong>.</p><p>Te mandamos la confirmación por mail y por el chat. En un rato Adrián te confirma el horario.</p></div></body></html>'
  : base +
    '<h1>Ese horario se acaba de ocupar</h1><p>Volvé atrás y elegí otro. Si no te sirve ninguno, escribinos por el chat.</p><a href="javascript:history.back()">Elegir otro horario</a></div></body></html>';
return [{ json: { ...j, html } }];
