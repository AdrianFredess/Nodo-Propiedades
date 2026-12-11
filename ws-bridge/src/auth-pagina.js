/** Página que ve el dueño después de tocar "Aprobar" o "Rechazar" en el mail. */
const esc = (s) =>
  String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function paginaAprobacion(r, { token = '', accion = 'aprobar' } = {}) {
  let titulo;
  let texto;
  let extra = '';
  if (r.ok && r.pendiente) {
    const aprobar = accion === 'aprobar';
    const quien = r.nombre ? `${esc(r.nombre)} (${esc(r.email)})` : esc(r.email);
    titulo = aprobar ? 'Aprobar cuenta' : 'Rechazar pedido';
    texto = aprobar
      ? `${quien} pidió entrar al panel. Si la aprobás, puede iniciar sesión y le llega un mail.`
      : `${quien} pidió entrar al panel. Si lo rechazás, no va a poder iniciar sesión.`;
    extra = `<form method="get"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="accion" value="${aprobar ? 'aprobar' : 'rechazar'}"><input type="hidden" name="confirmar" value="1">
<button class="${aprobar ? 'si' : 'no'}" type="submit">${aprobar ? 'Aprobar cuenta' : 'Rechazar pedido'}</button></form>`;
  } else if (r.ok && r.accion === 'aprobada') {
    titulo = 'Cuenta aprobada';
    texto = `${esc(r.email)} ya puede entrar al panel. Le mandamos un mail avisándole.`;
  } else if (r.ok) {
    titulo = 'Pedido rechazado';
    texto = `${esc(r.email)} no va a poder entrar al panel.`;
  } else if (r.error === 'ya_resuelta') {
    titulo = 'Este pedido ya estaba resuelto';
    texto = `La cuenta de ${esc(r.email)} quedó ${r.estado === 'aprobada' ? 'aprobada' : 'rechazada'}. No hace falta hacer nada más.`;
  } else if (r.error === 'vencido') {
    titulo = 'El link venció';
    texto = `Pasaron más de 48 horas. ${esc(r.email)} tiene que volver a pedir la cuenta desde el panel.`;
  } else {
    titulo = 'Este link no sirve';
    texto = 'Puede que esté incompleto o que ya se haya usado. Si hace falta, pedí la cuenta de nuevo desde el panel.';
  }
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titulo} · Nodo Propiedades</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f2ec;font-family:Manrope,Segoe UI,Arial,sans-serif;color:#1b211e;padding:16px}
main{background:#fbfaf7;border:1px solid #e3e0d7;border-radius:16px;padding:32px 28px;max-width:420px}
.marca{font-family:Georgia,serif;font-weight:600;color:#123f35;margin:0 0 24px}
h1{font-family:Georgia,serif;color:#0b2b24;font-size:26px;margin:0 0 10px}p{color:#4a524d;line-height:1.55;margin:0}
form{margin-top:24px}button{width:100%;min-height:46px;border:0;border-radius:999px;font:600 15px Manrope,Segoe UI,Arial,sans-serif;cursor:pointer;color:#fff;background:#123f35}
button.no{background:#fff;color:#8a2a1a;border:1px solid #d9b7ae}button:focus-visible{outline:3px solid #c9a24a;outline-offset:2px}</style></head>
<body><main><p class="marca">Nodo Propiedades</p><h1>${titulo}</h1><p>${texto}</p>${extra}</main></body></html>`;
}
