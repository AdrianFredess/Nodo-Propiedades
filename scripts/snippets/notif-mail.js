'use strict';
/* mvp-24: arma el mail de aviso (asunto, HTML y texto) a partir de un evento del sistema. */

const NM_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function nmEsc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nmCuando(fecha, hora) {
  const m = String(fecha || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return [fecha, hora].filter(Boolean).join(' ');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return NM_DIAS[d.getUTCDay()] + ' ' + +m[3] + '/' + +m[2] + (hora ? ' a las ' + hora : '');
}

function nmCanal(c) {
  const v = String(c || '').toLowerCase();
  return v === 'whatsapp' ? 'WhatsApp' : v === 'messenger' ? 'Messenger' : 'Telegram';
}

/**
 * e = { tipo, nombre, canal, chat_id, resumen, zona, presupuesto, fecha, hora, propiedad, telefono, panel_url }
 * Devuelve { asunto, html, texto } o null si el tipo no se conoce.
 */
function armarMail(e) {
  const x = e || {};
  const nombre = String(x.nombre || 'Un cliente').trim();
  const canal = nmCanal(x.canal);
  const panel = String(x.panel_url || 'http://localhost:5173').replace(/\/$/, '');
  const linkCliente = x.chat_id ? `${panel}/app/leads/${encodeURIComponent(String(x.canal || 'telegram').toLowerCase() + ':' + x.chat_id)}` : `${panel}/app`;
  let asunto;
  let titulo;
  let intro;
  const filas = [];
  let boton = 'Abrir en el panel';
  let link = linkCliente;
  let boton2 = '';
  let link2 = '';

  if (x.tipo === 'cliente_caliente') {
    asunto = `${nombre} quiere avanzar${x.zona ? ' (' + x.zona + ')' : ''}`;
    titulo = `${nombre} está listo para que lo llames`;
    intro = `Matías lo atendió por ${canal} y te pasa la charla.`;
    if (x.resumen) filas.push(['Qué pasó', x.resumen]);
    if (x.zona) filas.push(['Zona', x.zona]);
    if (x.presupuesto) filas.push(['Presupuesto', x.presupuesto]);
  } else if (x.tipo === 'visita_pedida') {
    const cuando = nmCuando(x.fecha, x.hora);
    asunto = `Visita pedida: ${nombre}, ${cuando}`;
    titulo = `${nombre} pidió una visita`;
    intro = 'El turno quedó reservado hasta que lo confirmes desde la Agenda.';
    filas.push(['Cuándo', cuando]);
    if (x.propiedad) filas.push(['Propiedad', x.propiedad]);
    if (x.telefono) filas.push(['Teléfono', x.telefono]);
    boton = 'Confirmar en la Agenda';
    link = `${panel}/app/agenda`;
  } else if (x.tipo === 'visita_confirmada') {
    const cuando = nmCuando(x.fecha, x.hora);
    asunto = `Visita confirmada: ${nombre}, ${cuando}`;
    titulo = `Confirmaste la visita de ${nombre}`;
    intro = `A ${nombre.split(' ')[0]} le llegó el aviso. Matías le recuerda la visita el día anterior.`;
    filas.push(['Cuándo', cuando]);
    if (x.propiedad) filas.push(['Propiedad', x.propiedad]);
  } else if (x.tipo === 'visita_cliente') {
    // Mail al cliente: recibimos su pedido (aún a confirmar por el vendedor).
    const cuando = nmCuando(x.fecha, x.hora);
    const pila = nombre.split(' ')[0] || 'hola';
    asunto = `Pedimos tu visita — ${cuando}`;
    titulo = `${pila}, recibimos tu pedido de visita`;
    intro =
      'Somos Nodo Propiedades. El horario quedó reservado y en un rato te confirmamos por el chat. Si necesitás cambiarlo, respondé ese mensaje.';
    filas.push(['Cuándo', cuando]);
    if (x.propiedad) filas.push(['Propiedad', x.propiedad]);
    boton = '';
  } else if (x.tipo === 'visita_confirmada_cliente') {
    const cuando = nmCuando(x.fecha, x.hora);
    const pila = nombre.split(' ')[0] || 'hola';
    asunto = `Tu visita está confirmada — ${cuando}`;
    titulo = `${pila}, tu visita está confirmada`;
    intro = 'Te esperamos. Si te surge algo o necesitás cambiar el horario, avisanos por el chat.';
    filas.push(['Cuándo', cuando]);
    if (x.propiedad) filas.push(['Propiedad', x.propiedad]);
    boton = '';
  } else if (x.tipo === 'cuenta_pedida') {
    const quien = String(x.cuenta_nombre || '').trim();
    asunto = `Pedido de cuenta: ${x.cuenta_email}`;
    titulo = `${quien || x.cuenta_email} quiere entrar al panel`;
    intro = 'Hasta que no la apruebes, esta cuenta no puede entrar. El link vence en 48 horas.';
    if (quien) filas.push(['Nombre', quien]);
    filas.push(['Email', x.cuenta_email]);
    boton = 'Aprobar cuenta';
    link = String(x.link_aprobar || '');
    boton2 = 'Rechazar';
    link2 = String(x.link_rechazar || '');
  } else if (x.tipo === 'cuenta_aprobada') {
    asunto = 'Tu cuenta de Nodo Propiedades está lista';
    titulo = 'Ya podés entrar al panel';
    intro = 'Aprobaron tu cuenta. Entrá con el email y la contraseña que elegiste.';
    boton = 'Iniciar sesión';
    link = `${panel}/ingresar`;
  } else if (x.tipo === 'prueba') {
    asunto = 'Los avisos de Nodo Propiedades ya llegan a tu mail';
    titulo = 'Listo, los avisos funcionan';
    intro = 'Vas a recibir un mail cuando un cliente esté listo para que lo llames, cuando pidan una visita y cuando la confirmes.';
    link = `${panel}/app`;
  } else {
    return null;
  }

  const texto = [titulo, '', intro, '', ...filas.map(([k, v]) => `${k}: ${v}`), '', boton ? `${boton}: ${link}` : '', boton2 ? `${boton2}: ${link2}` : '', '', 'Nodo Propiedades']
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');

  const pie =
    x.tipo === 'cuenta_aprobada'
      ? 'El panel se abre en la compu donde corre el sistema.'
      : x.tipo === 'visita_cliente' || x.tipo === 'visita_confirmada_cliente'
        ? 'Te llega porque pediste una visita con Nodo Propiedades. Si no fuiste vos, ignorá este mail.'
        : x.tipo === 'cuenta_pedida'
          ? 'Te llega porque sos el dueño del panel. Si no conocés a esta persona, tocá Rechazar.'
          : 'Te llega porque sos el vendedor de esta cuenta. El link abre el panel en la compu donde corre el sistema.';

  const filasHtml = filas
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#667069;font-size:14px;vertical-align:top;white-space:nowrap">${nmEsc(k)}</td>` +
        `<td style="padding:6px 0;color:#1b211e;font-size:15px">${nmEsc(v)}</td></tr>`,
    )
    .join('');

  const html =
    '<!doctype html><html lang="es"><body style="margin:0;background:#f4f2ec;font-family:Manrope,Segoe UI,Arial,sans-serif">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ec;padding:24px 12px"><tr><td align="center">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fbfaf7;border:1px solid #e3e0d7;border-radius:14px;overflow:hidden">' +
    '<tr><td style="background:#0b2b24;padding:16px 24px;color:#ffffff;font-family:Georgia,serif;font-size:17px;font-weight:600">Nodo Propiedades</td></tr>' +
    `<tr><td style="padding:28px 24px 8px"><h1 style="margin:0 0 10px;font-family:Georgia,serif;font-size:23px;line-height:1.25;color:#0b2b24">${nmEsc(titulo)}</h1>` +
    `<p style="margin:0 0 18px;color:#3d4540;font-size:15px;line-height:1.5">${nmEsc(intro)}</p>` +
    (filasHtml ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${filasHtml}</table>` : '') +
    (boton
      ? `<a href="${nmEsc(link)}" style="display:inline-block;background:#123f35;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${nmEsc(boton)}</a>`
      : '') +
    (boton2
      ? `<a href="${nmEsc(link2)}" style="display:inline-block;margin-left:10px;color:#123f35;text-decoration:none;font-weight:600;font-size:15px;padding:11px 20px;border-radius:999px;border:1px solid #cfcab9">${nmEsc(boton2)}</a>`
      : '') +
    '</td></tr>' +
    `<tr><td style="padding:22px 24px 24px;color:#8a918c;font-size:12px">${nmEsc(pie)}</td></tr>` +
    '</table></td></tr></table></body></html>';

  return { asunto, html, texto };
}

if (typeof module !== 'undefined') module.exports = { armarMail, nmCuando };
