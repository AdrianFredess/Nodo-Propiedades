// CITA-01 · Armar HTML Form (mvp-08). Turnos libres de los próximos 14 días, agrupados por día.
const q = $('Webhook Form GET').first().json.query || {};
const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
const chatId = String(q.chat_id || q.chatId || '').trim();
const nombre = String(q.nombre || '').trim();
const zona = String(q.zona || q.propiedad || '').trim();
const canal = String(q.canal || 'telegram').trim();

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const now = new Date();
const limite = new Date(now.getTime() + 14 * 86400000);
const fechaDe = (r) => {
  const m = String(r.fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const h = String(r.hora || '00:00').match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], h ? +h[1] : 0, h ? +h[2] : 0);
};

const rows = $input.all().map((i) => i.json).filter((r) => r && !r.error);
const libres = rows
  .filter((r) => String(r.estado || '').toLowerCase() === 'libre')
  .map((r) => ({ r, d: fechaDe(r) }))
  .filter((x) => x.d && x.d.getTime() > now.getTime() + 60 * 60000 && x.d < limite)
  .sort((a, b) => a.d - b.d);

const porDia = new Map();
for (const x of libres) {
  const k = String(x.r.fecha);
  if (!porDia.has(k)) porDia.set(k, { d: x.d, items: [] });
  porDia.get(k).items.push(x.r);
}

const hoyK = now.toDateString();
const mananaK = new Date(now.getTime() + 86400000).toDateString();
let bloques = '';
for (const [, g] of porDia) {
  const ds = g.d.toDateString();
  const titulo =
    ds === hoyK ? 'Hoy' : ds === mananaK ? 'Mañana' : DIAS[g.d.getDay()][0].toUpperCase() + DIAS[g.d.getDay()].slice(1);
  bloques +=
    '<fieldset class="day"><legend>' +
    titulo +
    ' <span>' +
    g.d.getDate() +
    ' ' +
    MESES[g.d.getMonth()] +
    '</span></legend><div class="slots">' +
    g.items
      .map((r) => {
        const id = esc(r.slot_id);
        return (
          '<label class="slot"><input type="radio" name="slot_id" value="' +
          id +
          '" required/><span>' +
          esc(r.hora) +
          '</span></label>'
        );
      })
      .join('') +
    '</div></fieldset>';
}
if (!bloques) {
  bloques =
    '<p class="empty">Por ahora no quedan horarios libres. Escribinos por el chat y te ofrecemos otro día.</p>';
}

// Relativo: funciona igual abierto desde localhost o desde el dominio público.
const action = '/webhook/cita-submit';
const html = `<!DOCTYPE html>
<html lang="es"><head>
<meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Elegí tu visita · Nodo Propiedades</title>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Manrope:wght@400;600;700&display=swap" rel="stylesheet"/>
<style>
:root{--brand:#123f35;--deep:#0b2b24;--sand:#b5803a;--ink:#1b211e;--muted:#667069;--line:#e3e0d7;--bg:#f7f5f0}
*{box-sizing:border-box}
body{margin:0;font-family:Manrope,system-ui,sans-serif;background:var(--bg);color:var(--ink)}
header{background:var(--deep);color:#f3efe6;padding:22px 20px 70px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.01em;max-width:520px;margin:0 auto}
.brand i{width:30px;height:30px;border-radius:9px;background:rgba(255,255,255,.12);display:grid;place-items:center;font-style:normal;color:var(--sand)}
.card{max-width:520px;margin:-52px auto 32px;background:#fff;border:1px solid var(--line);border-radius:18px;padding:24px 22px;box-shadow:0 10px 30px rgba(27,33,30,.08)}
h1{font-family:Fraunces,Georgia,serif;font-size:1.6rem;margin:0 0 6px;letter-spacing:-.02em}
p.lead{margin:0 0 18px;color:var(--muted);line-height:1.5}
.day{border:0;padding:0;margin:0 0 14px}
.day legend{font-weight:700;margin-bottom:8px;font-size:.95rem}
.day legend span{color:var(--muted);font-weight:600;margin-left:4px}
.slots{display:flex;flex-wrap:wrap;gap:8px}
.slot input{position:absolute;opacity:0;pointer-events:none}
.slot span{display:inline-block;padding:10px 16px;border:1px solid var(--line);border-radius:12px;font-weight:700;font-variant-numeric:tabular-nums;cursor:pointer;background:#fbfaf7}
.slot input:checked+span{background:var(--brand);border-color:var(--brand);color:#fff}
.slot input:focus-visible+span{outline:3px solid rgba(181,128,58,.45)}
label.f{display:block;font-size:.85rem;margin:14px 0 6px;font-weight:700}
input.t,textarea{width:100%;padding:12px 13px;border:1px solid #d3cfc3;border-radius:12px;font:inherit;background:#fff}
button{margin-top:20px;width:100%;padding:14px;border:0;border-radius:12px;background:var(--brand);color:#fff;font-weight:700;font-size:1rem;cursor:pointer}
button:disabled{opacity:.45;cursor:not-allowed}
.empty{background:#fbf2df;border:1px solid #ecd2a0;border-radius:12px;padding:12px;color:#6f4a0f}
.foot{text-align:center;color:var(--muted);font-size:.8rem;margin-top:14px}
</style></head><body>
<header><div class="brand"><i>⌂</i> Nodo Propiedades</div></header>
<main class="card">
<h1>Elegí cuándo querés verla</h1>
<p class="lead">${nombre ? 'Hola ' + esc(nombre.split(' ')[0]) + '! ' : ''}Tocá el horario que te quede mejor. Te confirmamos por mail y por el chat.</p>
<form method="POST" action="${action}">
<input type="hidden" name="chat_id" value="${esc(chatId)}"/>
<input type="hidden" name="canal" value="${esc(canal)}"/>
${bloques}
<label class="f" for="nombre">Tu nombre</label>
<input class="t" id="nombre" name="nombre" required autocomplete="name" value="${esc(nombre)}"/>
<label class="f" for="tel">Teléfono o WhatsApp</label>
<input class="t" id="tel" name="telefono" required inputmode="tel" autocomplete="tel" placeholder="261 555 1234" value="${esc(canal === 'whatsapp' && chatId ? chatId : '')}"/>
<label class="f" for="email">Tu email</label>
<input class="t" id="email" name="email" type="email" required autocomplete="email" placeholder="tunombre@mail.com"/>
<label class="f" for="prop">Qué propiedad querés ver</label>
<input class="t" id="prop" name="zona_propiedad" value="${esc(zona)}" placeholder="Ej. la casa de Chacras"/>
<label class="f" for="com">Algo más que tengamos que saber (opcional)</label>
<textarea id="com" name="comentario" rows="2"></textarea>
<button type="submit" ${libres.length ? '' : 'disabled'}>Pedir esta visita</button>
<p class="foot">Nodo Propiedades · Mendoza</p>
</form>
</main></body></html>`;
return [{ json: { html, libres: libres.length } }];
