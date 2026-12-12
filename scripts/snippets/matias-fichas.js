'use strict';
/* mvp-12: qué fichas mostrar (disponibles, del tipo, zona, operación y presupuesto que pidió el cliente). */

const MF_TIPOS = [
  { key: 'depto', plural: 'deptos', pide: /\b(deptos?|departamentos?|dptos?|monoambientes?|loft|d[uú]plex)\b/gi, fila: /depto|departamento|monoambiente|loft|d[uú]plex/i },
  { key: 'casa', plural: 'casas', pide: /\b(casas?|chalets?|ph)\b/gi, fila: /casa|chalet|\bph\b/i },
  { key: 'terreno', plural: 'terrenos', pide: /\b(terrenos?|lotes?)\b/gi, fila: /terreno|lote/i },
  { key: 'local', plural: 'locales', pide: /\blocal(es)?\b/gi, fila: /\blocal\b/i },
  { key: 'oficina', plural: 'oficinas', pide: /\boficinas?\b/gi, fila: /oficina/i },
  { key: 'galpon', plural: 'galpones', pide: /\b(galp[oó]n(es)?|dep[oó]sitos?)\b/gi, fila: /galp[oó]n|dep[oó]sito/i },
  { key: 'cochera', plural: 'cocheras', pide: /\b(cocheras?|garages?)\b/gi, fila: /cochera|garage/i },
];
const MF_NO_VIVIENDA = /cochera|garage|\blocal\b|galp[oó]n|oficina|terreno|lote|dep[oó]sito/i;

function mfNorm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Último tipo que pidió el cliente. Una cochera junto a un depto ("depto con cochera") no cuenta. */
function mfTipoPedido(textos) {
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => String(t || ''));
  for (let i = lista.length - 1; i >= 0; i--) {
    // "la que tiene cochera" / "con cochera" = amenity, no tipo de inmueble.
    const texto = lista[i].replace(
      /\b((la|el) que tiene|con|tiene|tienen|sin|incluye|inclu[ií]da?)\s+(cochera|garage)s?\b/gi,
      ' ',
    );
    const hits = [];
    for (const t of MF_TIPOS) {
      t.pide.lastIndex = 0;
      let m;
      while ((m = t.pide.exec(texto))) hits.push({ key: t.key, pos: m.index });
    }
    const sinCochera = hits.filter((h) => h.key !== 'cochera');
    const usar = sinCochera.length ? sinCochera : hits;
    if (usar.length) return usar.sort((a, b) => b.pos - a.pos)[0].key;
  }
  return '';
}

/** Dormitorios que pidió el cliente (el último que dijo). 0 = no dijo. */
function mfDormPedido(textos) {
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => mfNorm(t));
  for (let i = lista.length - 1; i >= 0; i--) {
    const m = lista[i].match(/\b(\d|un|una|dos|tres|cuatro)\s*(dormitorios?|dorm\.?|habitaciones?|cuartos?)\b/g);
    if (m) {
      const w = m[m.length - 1].split(/\s+/)[0];
      return { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4 }[w] || Number(w) || 0;
    }
  }
  return 0;
}

/** Dormitorios de la ficha: "3 dorm." → 3; "2 amb" → 1; "Monoambiente" → 0; sin dato → -1. */
function mfDormFila(r) {
  const t = mfNorm((r && r.tipo) || '');
  let m = t.match(/(\d)\s*dorm/);
  if (m) return Number(m[1]);
  if (/monoambiente|loft/.test(t)) return 0;
  m = t.match(/(\d)\s*amb/);
  if (m) return Math.max(0, Number(m[1]) - 1);
  return -1;
}

function mfOpFila(r) {
  const s = [r.precio, r.operacion, r.tipo, r.periodo, r.moneda].join(' ');
  return /\/\s*mes|\bars\b|alquiler|mensual/i.test(s) ? 'alquiler' : 'venta';
}

function mfOpPedida(op) {
  const o = mfNorm(op);
  if (/alquil/.test(o)) return 'alquiler';
  if (/compr|venta|invers/.test(o)) return 'venta';
  return '';
}

function mfPrecioUsd(r) {
  const p = String((r && r.precio) || '');
  if (/\bars\b|\$\s*\d|\/\s*mes|pesos/i.test(p) && !/usd|u\$s|us\$/i.test(p)) return 0;
  const n = Number(p.replace(/[^\d]/g, ''));
  return Number.isFinite(n) && n >= 1000 ? n : 0;
}

function mfTope(presupuesto) {
  if (typeof presupuesto === 'number') return presupuesto >= 10000 ? presupuesto : 0;
  const t = String(presupuesto || '').toLowerCase();
  if (/ars|pesos|\/mes/.test(t)) return 0;
  const m = t.match(/(\d[\d.,]*)\s*(mil|k)?/);
  if (!m) return 0;
  let n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (m[2]) n *= 1000;
  return Number.isFinite(n) && n >= 10000 ? n : 0;
}

const MF_ZONA_STOP = ['las', 'los', 'san', 'el', 'la', 'de', 'del', 'gran'];

/**
 * Zona que nombró el cliente, buscada entre las zonas del stock (la última que mencionó).
 * "chacras" → "Chacras de Coria", "heras" → "Las Heras", "lujan" → "Lujan de Cuyo".
 */
function mfZonaEnTextos(stock, textos) {
  const zonas = Array.from(new Set((Array.isArray(stock) ? stock : []).map((r) => String((r && r.zona) || '').trim()).filter(Boolean)));
  const lista = (Array.isArray(textos) ? textos : [textos]).map((t) => mfNorm(t));
  for (let i = lista.length - 1; i >= 0; i--) {
    let mejor = null;
    for (const z of zonas) {
      const n = mfNorm(z);
      const clave = n.split(/\s+/).find((w) => w.length >= 4 && !MF_ZONA_STOP.includes(w)) || n;
      const pos = Math.max(lista[i].lastIndexOf(n), new RegExp('\\b' + clave + '\\b').test(lista[i]) ? lista[i].lastIndexOf(clave) : -1);
      if (pos >= 0 && (!mejor || pos > mejor.pos || (pos === mejor.pos && n.length > mejor.n.length))) mejor = { z, n, pos };
    }
    if (mejor) return mejor.z;
  }
  return '';
}

function mfCriterios(o) {
  const x = o || {};
  return {
    tipo: mfTipoPedido(x.textos || []),
    zona: String(x.zona || '').trim(),
    op: mfOpPedida(x.operacion),
    tope: mfTope(x.presupuesto),
    dorm: mfDormPedido(x.textos || []),
  };
}

function mfEncaja(r, c, sin) {
  const s = sin || {};
  if (!r || !r.id) return false;
  if (r.estado && !/disponible/i.test(String(r.estado))) return false;
  const tipoFila = String(r.tipo || '');
  if (c.tipo) {
    const t = MF_TIPOS.find((x) => x.key === c.tipo);
    if (t && !t.fila.test(tipoFila)) return false;
  } else if (MF_NO_VIVIENDA.test(tipoFila)) return false;
  if (c.op && mfOpFila(r) !== c.op) return false;
  if (c.dorm && !s.dorm) {
    const d = mfDormFila(r);
    if (d >= 0 && d < c.dorm) return false;
  }
  if (c.zona && !s.zona) {
    const a = mfNorm(r.zona);
    const b = mfNorm(c.zona);
    if (!a || !(a.includes(b) || b.includes(a))) return false;
  }
  if (c.tope && !s.tope && mfOpFila(r) === 'venta') {
    const p = mfPrecioUsd(r);
    if (p && p > c.tope * 1.03) return false;
  }
  return true;
}

function mfOrdenar(rows, c) {
  return rows.slice().sort((a, b) => {
    const pa = mfPrecioUsd(a);
    const pb = mfPrecioUsd(b);
    // Con presupuesto: primero lo más cercano por debajo. Sin presupuesto: de menor a mayor.
    return c.tope ? pb - pa : pa - pb;
  });
}

function mfFmtUsd(n) {
  return 'USD ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Elige las fichas que encajan. Si no hay ninguna, arma un texto honesto y, si
 * aflojando zona o presupuesto aparece algo, lo ofrece.
 */
function mfElegirFichas(stock, c, max) {
  const rows = Array.isArray(stock) ? stock : [];
  const ok = mfOrdenar(rows.filter((r) => mfEncaja(r, c)), c);
  const ids = ok.map((r) => String(r.id).trim()).slice(0, max || 8);
  let sinStockTexto = '';
  if (!ids.length) {
    const t = MF_TIPOS.find((x) => x.key === c.tipo);
    const que = t ? t.plural : 'propiedades';
    const op = c.op === 'alquiler' ? ' en alquiler' : c.op === 'venta' ? ' a la venta' : '';
    const dorm = c.dorm ? ' de ' + c.dorm + (c.dorm === 1 ? ' dormitorio' : ' dormitorios') : '';
    // La zona como figura en el stock ("capital" → "Capital Mendoza"); si no está, con mayúsculas.
    const zonaStock = c.zona
      ? (rows.find((r) => r && r.zona && (mfNorm(r.zona).includes(mfNorm(c.zona)) || mfNorm(c.zona).includes(mfNorm(r.zona)))) || {}).zona
      : '';
    const zonaLinda = String(zonaStock || c.zona || '').trim().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()).replace(/ (De|Del) /g, (m) => m.toLowerCase());
    const zona = zonaLinda ? ' en ' + zonaLinda : '';
    const tope = c.tope ? ' hasta ' + mfFmtUsd(c.tope) : '';
    const conMasPlata = c.tope && rows.some((r) => mfEncaja(r, c, { tope: true }));
    const enOtraZona = c.zona && rows.some((r) => mfEncaja(r, c, { zona: true }));
    let oferta = 'Si querés te aviso apenas entre algo así.';
    if (conMasPlata) oferta = 'Tengo algunas un poco por encima de ese número, querés que te las pase?';
    else if (enOtraZona) oferta = 'Tengo en otras zonas cerca, querés que te muestre?';
    sinStockTexto = 'Ahora mismo no tengo ' + que + dorm + op + zona + tope + '. ' + oferta;
  }
  return { ids, sinStockTexto };
}

/**
 * Valida las fichas que eligió la IA: deja las que encajan (o las que el cliente nombró)
 * y completa con las válidas hasta la misma cantidad. Devuelve [] si ninguna sirve.
 */
function mfValidarFichas(ids, validas, textoUsuario, max) {
  const lista = Array.isArray(ids) ? ids.map((x) => String(x).trim().toUpperCase()) : [];
  const ok = (Array.isArray(validas) ? validas : []).map((x) => String(x).trim().toUpperCase());
  const nombradas = (String(textoUsuario || '').toUpperCase().match(/MZA-\d+/g) || []);
  const quedan = lista.filter((id) => ok.includes(id) || nombradas.includes(id));
  const cuantas = Math.min(max || 3, Math.max(lista.length, 1));
  for (const id of ok) {
    if (quedan.length >= cuantas) break;
    if (!quedan.includes(id)) quedan.push(id);
  }
  return quedan.slice(0, cuantas);
}

if (typeof module !== 'undefined') {
  module.exports = { mfDormPedido, mfDormFila, mfZonaEnTextos, mfTipoPedido, mfCriterios, mfEncaja, mfElegirFichas, mfValidarFichas, mfPrecioUsd, mfTope };
}
