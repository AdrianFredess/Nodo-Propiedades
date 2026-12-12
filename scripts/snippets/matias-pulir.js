/* mvp-10: pulido final de lo que manda Matías (ortografía, presentación, frases de plantilla). */

/**
 * Pone las tildes que faltan en palabras frecuentes del chat. Nunca saca tildes.
 * No toca links, mails ni ids de propiedades. Los casos ambiguos (que/como/esta)
 * solo se acentúan en patrones de pregunta claros.
 */
function acentuarChat(texto) {
  const src = String(texto || '');
  if (!src.trim()) return src;
  const slots = [];
  let t = src.replace(/https?:\/\/\S+|[\w.+-]+@[\w-]+\.[\w.]+|\bMZA-\d{3}\b/gi, (m) => {
    slots.push(m);
    return '\u0000' + (slots.length - 1) + '\u0000';
  });
  const L = 'A-Za-zÁÉÍÓÚÜÑáéíóúüñ';
  const word = (w, rep) => {
    const re = new RegExp('(^|[^' + L + '])(' + w + ')(?=[^' + L + ']|$)', 'gi');
    t = t.replace(re, (m0, pre, hit) => {
      const out = hit[0] === hit[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep;
      return pre + out;
    });
  };
  const DIC = {
    matias: 'matías', tenes: 'tenés', queres: 'querés', preferis: 'preferís', podes: 'podés',
    sabes: 'sabés', buscas: 'buscás', necesitas: 'necesitás', pensas: 'pensás', manejas: 'manejás',
    decis: 'decís', venis: 'venís', estes: 'estés', estan: 'están', aca: 'acá', ahi: 'ahí',
    alla: 'allá', asi: 'así', aqui: 'aquí', mas: 'más', tambien: 'también', ademas: 'además',
    despues: 'después', todavia: 'todavía', segun: 'según', busqueda: 'búsqueda', dia: 'día',
    dias: 'días', ultima: 'última', ultimas: 'últimas', ultimo: 'último', ultimos: 'últimos',
    numero: 'número', telefono: 'teléfono', informacion: 'información', ubicacion: 'ubicación',
    opcion: 'opción', operacion: 'operación', financiacion: 'financiación', credito: 'crédito',
    rapido: 'rápido', facil: 'fácil', comodo: 'cómodo', comoda: 'cómoda', minimo: 'mínimo',
    maximo: 'máximo', proximo: 'próximo', proxima: 'próxima', jardin: 'jardín', balcon: 'balcón',
    habitacion: 'habitación', habitaciones: 'habitaciones', podria: 'podría', seria: 'sería',
    gustaria: 'gustaría', necesitaria: 'necesitaría', queria: 'quería', tendria: 'tendría', quiza: 'quizá', quizas: 'quizás',
    perdon: 'perdón', cortó: 'cortó', corto: 'corto', repetis: 'repetís', trabo: 'trabó',
    maipu: 'Maipú', lujan: 'Luján', guaymallen: 'Guaymallén', tupungato: 'Tupungato',
    codigo: 'código', pagina: 'página', unico: 'único', unica: 'única', practico: 'práctico',
    tipico: 'típico', 'godoy cruz': 'Godoy Cruz', 'chacras de coria': 'Chacras de Coria', chacras: 'Chacras',
    'las heras': 'Las Heras', 'de cuyo': 'de Cuyo', mendoza: 'Mendoza', 'san rafael': 'San Rafael',
    tunuyan: 'Tunuyán', 'san martin': 'San Martín', 'vistalba': 'Vistalba', 'dorrego': 'Dorrego', bárbaro: 'bárbaro', barbaro: 'bárbaro', genial: 'genial', mudas: 'mudás',
    escribi: 'escribí', avisa: 'avisá', fijate: 'fijate',
  };
  for (const [k, v] of Object.entries(DIC)) {
    if (k !== v) word(k, v);
  }
  // "está" (verbo) en patrones claros.
  t = t.replace(/\b([Ee])sta(?= (disponible|reservad|vendid|alquilad|ubicad|a estrenar|cerca|lejos|libre|buen[ií]sim|impecable|nuev))/g, (m, e) => (e === 'E' ? 'Está' : 'está'));
  // "él" pronombre ("El te escribe", "te atiende el.").
  t = t.replace(/(^|[.!?\n]\s*)El(?= te (escribe|llama|confirma|atiende|contacta))/g, '$1Él');
  t = t.replace(/\b(atiende|escribe|llama|confirma|contacta) el(?=[.!?]|$)/g, '$1 él');
  // "Mira" imperativo al empezar una frase o antes de "estas/esta/esto".
  t = t.replace(/(^|[.!?\n]\s*)Mira\b/g, '$1Mirá').replace(/\bmira(?= (estas|esta|esto|esta opci|las|los))/gi, (m) => (m[0] === 'M' ? 'Mirá' : 'mirá'));
  // "cual" interrogativo (no "el cual / la cual").
  t = t.replace(new RegExp('(^|[^' + L + '])(?<!(el|la|lo|los|las) )(cual)(?=[^' + L + ']|$)', 'gi'), (m0, pre, _a, hit) => pre + (hit[0] === 'C' ? 'Cuál' : 'cuál'));
  // "qué" / "cómo" / "cuánto" en preguntas claras.
  // Lookbehind en vez de \b: en JS "í" no es letra para \b y "gustaría que" se volvía "gustaría qué".
  t = t.replace(new RegExp('(?<![' + L + '])([Ee]n|[Pp]or|[Dd]e|[Aa]) que(?= [^.!?\\n]*\\?)', 'g'), (m, prep) => prep + ' qué');
  t = t.replace(/(^|[.!?\n,]\s*)([Qq])ue(?= (zona|tipo|presupuesto|d[ií]a|horario|barrio|te parece|opin|onda|busc|necesit|pens|ten[eé]s|quer[eé]s|prefer|operaci))/g, (m, pre, q) => pre + (q === 'Q' ? 'Qué' : 'qué'));
  t = t.replace(/\b(repet[ií]s|dec[ií]s|contame|decime|sab[eé]s|me dec[ií]s) que(?= (necesit|busc|quer|prefer|ten[eé]s))/gi, '$1 qué');
  t = t.replace(/(^|[.!?\n,]\s*)([Cc])omo(?= (est[aá]s|and[aá]s|te (puedo|ayudo)|quer[eé]s|prefer|lo|la|le|seguimos|va)\b[^.!?\n]*\?)/g, (m, pre, c) => pre + (c === 'C' ? 'Cómo' : 'cómo'));
  t = t.replace(/(^|[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ])([Cc])uant([oa]s?)(?=[^.!?\n]*\?)/g, (m, pre, c, r) => pre + (c === 'C' ? 'Cuánt' : 'cuánt') + r);
  return t.replace(/\u0000(\d+)\u0000/g, (_, n) => slots[Number(n)] || '');
}

/** Frases de plantilla que suenan raras → castellano natural. */
function frasesNaturales(texto) {
  return String(texto || '')
    .replace(/\bte pueden cerrar\b/gi, 'te pueden interesar')
    .replace(/\b(?:ten[eé]s|tienes) (varias|algunas|unas|un par de|dos|tres) opciones\b/gi, (m, q) => (m[0] === 'T' ? 'Tengo ' : 'tengo ') + q + ' opciones')
    .replace(/\b(unas|algunas|varias|un par de) estas\b/gi, '$1 opciones')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\b(prefieres|quieres|tienes|puedes|deseas|necesitas|buscas)\b/gi, (w) => { const v = { prefieres: 'preferís', quieres: 'querés', tienes: 'tenés', puedes: 'podés', deseas: 'querés', necesitas: 'necesitás', buscas: 'buscás' }[w.toLowerCase()]; return w[0] === w[0].toUpperCase() ? v[0].toUpperCase() + v.slice(1) : v; })
    .replace(/\bpegan con lo que pediste\b/gi, 'van con lo que pediste')
    .replace(/\by vemos visita\b/gi, 'y coordinamos una visita')
    .replace(/\bvemos visita\b/gi, 'coordinamos una visita')
    .replace(/^Con ese toque\b/i, 'Con ese presupuesto')
    .replace(/\bte copa\b/gi, 'te gusta')
    .replace(/\bse corto un toque\b/gi, 'se cortó un momento')
    .replace(/^(lo siento|lamentablemente),?\s+([a-záéíóúñ])/i, (m, _x, c) => c.toUpperCase())
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Saca la presentación ("Hola, soy Matías de Nodo Propiedades. ¿En qué puedo ayudarte?")
 * cuando ya no es el primer mensaje de Matías, y el "En qué puedo ayudarte?" cuando
 * después viene la respuesta de verdad. Si no queda nada, devuelve el texto original.
 */
function sinPresentacionRepetida(texto, yaSePresento) {
  const src = String(texto || '').trim();
  if (!src) return src;
  const AYUDA = /\s*¿?(en qu[eé] (te )?(puedo ayudar(te)?|ayudo|te puedo ayudar)|c[oó]mo te (puedo ayudar|ayudo))[?.!]?/i;
  let t = src;
  if (yaSePresento) {
    t = t.replace(/^(hola|buenas( noches| tardes)?|buen d[ií]a)?[,!.\s]*soy mat[ií]as(,? (el |tu )?asesor)?( de nodo propiedades)?[.!,]?/i, '');
    t = t.replace(new RegExp('^' + AYUDA.source, 'i'), '');
  } else {
    const m = t.match(new RegExp('^((?:hola|buenas(?: noches| tardes)?|buen d[ií]a)?[,!.\\s]*soy mat[ií]as(?: de nodo propiedades)?[.!,]?)' + AYUDA.source + '\\s+(\\S[\\s\\S]*)$', 'i'));
    if (m) t = m[1].replace(/[,]$/, '.') + ' ' + m[m.length - 1];
  }
  t = t.replace(/^[,.;\s]+/, '').trim();
  if (!t) return src;
  return t[0].toUpperCase() + t.slice(1);
}

const FUERA_DE_MENDOZA =
  /\b(buenos aires|caba|capital federal|gba|la plata|mar del plata|c[oó]rdoba|rosario|santa fe|neuqu[eé]n|bariloche|san juan|san luis|salta|jujuy|tucum[aá]n|la pampa|santa rosa|r[ií]o negro|chubut|entre r[ií]os|misiones|corrientes|chaco|formosa|santiago del estero|catamarca|la rioja|santa cruz|tierra del fuego|ushuaia|uruguay|chile|montevideo|santiago de chile)\b/i;

/** Si el cliente pide otra provincia y la respuesta no lo aclara, se aclara primero. */
function aclararZonaFuera(texto, textoUsuario) {
  const t = String(texto || '').trim();
  const m = String(textoUsuario || '').match(FUERA_DE_MENDOZA);
  // Ya lo aclaró solo si dice que trabaja SOLO en Mendoza o que allá no tiene (no alcanza con nombrar Mendoza).
  if (!m || /solo[^.?!]{0,30}mendoza|no (tenemos|trabajamos|hay|tengo)[^.?!]{0,40}(propiedades|nada|ah[ií]|en)/i.test(t)) return t;
  const lugar = m[0].replace(/(^|\s)\S/g, (x) => x.toUpperCase()).replace(/^Caba$/, 'CABA');
  const nota = 'Por ahora trabajamos solo en el Gran Mendoza, no tenemos propiedades en ' + lugar + '.';
  if (!t) return nota;
  // Si arranca con la presentación, la nota va después de ella.
  const intro = t.match(/^((?:hola|buenas(?: noches| tardes)?|buen d[ií]a)[^.!?\n]{0,60}?soy mat[ií]as[^.!?\n]{0,40}[.!])\s*/i);
  if (intro) return intro[1] + ' ' + nota + (t.slice(intro[0].length) ? ' ' + t.slice(intro[0].length) : '');
  return nota + ' ' + t;
}

/**
 * Que se lea como alguien escribiendo en el celular (idea de NODO OMNICRM, PHASE 74b D4b):
 * sin ¡ ni ¿, un solo "!" por mensaje, sin "!!"/"??", sin raya ni punto y coma, sin frases
 * de bot sueltas ("Claro!", "Excelente pregunta", "Espero haberte ayudado"). Nunca toca links.
 */
const FRASES_BOT = /(^|[.!?]\s+|\n)(claro|por supuesto|perfecto|excelente pregunta|buena pregunta|entiendo perfectamente|con gusto te ayudo|con mucho gusto|no dudes en (?:consultarme|escribirme|preguntarme)[^.!?\n]*|espero haberte ayudado|hay algo m[aá]s en (?:lo )?que (?:te )?pueda ayudar(?:te)?)\s*([.!?]+\s*|$)/gi;

function humanizarChat(texto) {
  const src = String(texto || '');
  if (!src.trim()) return src;
  const links = [];
  let t = src.replace(/https?:\/\/\S+/g, (u) => {
    links.push(u);
    return '\u0001' + (links.length - 1) + '\u0001';
  });
  t = t.replace(/[¡¿]/g, '');
  t = t.replace(/\?!|!\?/g, '?').replace(/([!?])\1+/g, '$1');
  let excl = 0;
  t = t.replace(/!/g, () => (++excl === 1 ? '!' : '.'));
  t = t.replace(/[ \t]*[—–][ \t]*/g, ', ').replace(/;[ \t]*/g, ', ').replace(/…/g, '...').replace(/[“”]/g, '"');
  for (let i = 0; i < 3; i++) t = t.replace(FRASES_BOT, (m, pre) => (pre && /\n/.test(pre) ? '\n' : pre && pre.trim() ? pre.trim() + ' ' : ''));
  // Una frase que perdió el punto: "Qué lindo día Tenés algo…" → "Qué lindo día. Tenés algo…".
  t = t.replace(/([a-záéíóúñ]) (Tenés|Querés|Buscás|Preferís|Contame|Decime|Mirá|Te paso|Tengo|Dale)\b/g, '$1. $2');
  t = t
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([,.?!])/g, '$1')
    .replace(/,([.?!])/g, '$1')
    .replace(/^[,.\s]+/, '')
    .trim();
  t = t.replace(/\u0001(\d+)\u0001/g, (_, n) => links[Number(n)] || '');
  if (!t) return src.trim();
  return t[0].toUpperCase() + t.slice(1);
}

function pulirSalidaMatias(texto, opts) {
  const o = opts || {};
  let t = String(texto || '');
  if (!t.trim()) return t;
  t = t.replace(/(^|\n)\s*(-{3,}|\*{3,}|_{3,})\s*(?=\n|$)/g, '$1').replace(/\s+(-{3,}|\*{3,})\s*$/g, '').trim();
  t = sinPresentacionRepetida(t, Boolean(o.yaSePresento));
  if (o.textoUsuario) t = aclararZonaFuera(t, o.textoUsuario);
  t = frasesNaturales(t);
  t = acentuarChat(t);
  t = t.replace(/\bChacras de Cor[ií]a\b/gi, 'Chacras de Coria');
  t = humanizarChat(t);
  t = limpiarParaCliente(t);
  return t;
}

/**
 * mvp-36: lo que el cliente nunca tiene que ver ni tocar.
 * - Links a localhost / 127.0.0.1 (la ficha del panel no es pública): se sacan con su etiqueta.
 * - Códigos internos entre paréntesis ("(MZA-021)").
 * - Cada link queda en su propia línea (WhatsApp lo muestra mejor y no se pega al texto).
 */
function limpiarParaCliente(texto) {
  let t = String(texto || '');
  if (!t.trim()) return t;
  t = t.replace(/(?:\s*\b(?:ficha|link|ver ficha|enlace))?\s*:?\s*<?https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s>)]*>?/gi, '');
  t = t.replace(/MZA[\u2010\u2011\u2012\u2013]/g, 'MZA-');
  t = t.replace(/\s*\((?:c[oó]d(?:igo)?\.?\s*)?MZA-\d{3}\)/gi, '');
  // Código suelto en una frase: "la MZA-016 tiene" → "la propiedad tiene"; "la casa MZA-016" → "la casa".
  t = t.replace(/\b(la|esa|esta|una)\s+MZA-\d{3}\b/gi, '$1 propiedad');
  t = t.replace(/\b(el|ese|este|un)\s+MZA-\d{3}\b/gi, '$1 inmueble');
  t = t.replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ.,])\s+MZA-\d{3}\b/g, '$1');
  // Interjección que perdió el signo: "Genial Si tenés…" → "Genial. Si tenés…".
  t = t.replace(/(^|[.!?\n]\s*)(Genial|Dale|Perfecto|Buenísimo|Bárbaro|Joya|Listo|Excelente|Buenas)\s+(?=[A-ZÁÉÍÓÚÑ])/g, '$1$2. ');
  t = t.replace(/\b(en este momento|ahora) (ahora mismo|en este momento)\b/gi, (m) => (m[0] === m[0].toUpperCase() ? 'Ahora mismo' : 'ahora mismo'));
  // Un link con texto en la misma línea: el link pasa a su propia línea (los párrafos se respetan).
  t = t
    .split('\n')
    .map((linea) => {
      if (!/https?:\/\//.test(linea)) return linea.replace(/[ \t]+$/, '');
      return linea
        .split(/[ \t]*(https?:\/\/\S+)[ \t]*/)
        .map((x) => x.trim())
        .filter(Boolean)
        .join('\n');
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ +([,.?!])/g, '$1')
    .trim();
  return t;
}

/**
 * Ids de las fichas del mensaje ANTERIOR de Matías (no del de este turno).
 * El bot procesa el mismo mensaje dos veces (respuesta y clasificador) y el historial
 * puede traer ya la respuesta de este turno: se busca la de antes del mensaje actual.
 */
function fichasUltimoTurno(historial, textoActual) {
  const arr = Array.isArray(historial) ? historial : [];
  const rol = (h) => String((h && h.role) || '').toLowerCase();
  const cur = String(textoActual == null ? '' : textoActual).trim();
  let u = arr.length;
  if (cur) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const r = rol(arr[i]);
      if (r === 'user' || r === 'cliente') {
        if (String(arr[i].content || arr[i].texto || '').trim() === cur) u = i;
        break;
      }
    }
  }
  for (let i = u - 1; i >= 0; i--) {
    const r = rol(arr[i]);
    if (r !== 'assistant' && r !== 'bot') continue;
    const f = arr[i].fichas;
    if (Array.isArray(f) && f.length) return f.map((x) => String(x).toUpperCase());
  }
  return [];
}

function mismasFichas(a, b) {
  if (!a.length || a.length !== b.length) return false;
  const s = new Set(a.map((x) => String(x).toUpperCase()));
  return b.every((x) => s.has(String(x).toUpperCase()));
}

/**
 * Intro que escribió la IA antes de las fichas ("Tengo varias opciones en Godoy Cruz…").
 * Se usa si es corta, no trae precios ni números (los precios salen solo del stock),
 * no es una pregunta y no repite la intro anterior. Si no, devuelve ''.
 */
function introDelModelo(raw, introAnterior) {
  let t = String(raw || '');
  const corte = t.search(/###MOSTRAR_PROPIEDADES###/i);
  if (corte < 0) return '';
  t = t.slice(0, corte).replace(/###[^#]*###/g, ' ').replace(/[¡¿]/g, '').replace(/\s+/g, ' ').trim();
  // solo frases afirmativas
  t = t
    .split(/(?<=[.!?])\s+/)
    .filter((f) => f && !/\?$/.test(f))
    .join(' ')
    .trim();
  // "Genial! Te paso…" → "Genial, te paso…" (el pulido viejo borra los "!").
  t = t.replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ])!\s+([A-ZÁÉÍÓÚÑ])/g, (m, a, b) => a + ', ' + b.toLowerCase());
  t = t.replace(/!+$/, '.');
  if (t.length < 8 || t.length > 200) return '';
  if (/\d|usd|u\$s|\$|d[oó]lares|pesos/i.test(t)) return '';
  // Sin cantidades: después se pueden sacar fichas fuera de presupuesto.
  if (/\b(dos|tres|cuatro|cinco|un par|una sola|[uú]nica)\b/i.test(t)) return '';
  if (/te dejo estas opciones|alguna de estas te llama|matcheen|con gusto|entiendo tu consulta/i.test(t)) return '';
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-záéíóúñ ]/g, '').trim();
  if (introAnterior && norm(introAnterior).startsWith(norm(t).slice(0, 30))) return '';
  return t.replace(/:$/, '.');
}

/** Precio en USD de una fila del stock ("87000 USD", "USD 139.000"). 0 si no es en dólares. */
function precioUsdFilaPulir(row) {
  const p = String((row && (row.precio || row.price)) || '');
  if (!/usd|u\$s|us\$/i.test(p)) return 0;
  const n = Number(p.replace(/[^\d]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Presupuesto en USD a partir de "90000", "90 mil", "USD 150.000". 0 si no se entiende. */
function presupuestoUsdPulir(raw) {
  const t = String(raw || '').toLowerCase();
  if (/ars|pesos|\/mes/.test(t)) return 0;
  const m = t.match(/(\d[\d.,]*)\s*(mil|k)?/);
  if (!m) return 0;
  let n = Number(m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  if (m[2]) n *= 1000;
  return Number.isFinite(n) && n >= 10000 ? n : 0;
}

/**
 * Saca las fichas que se pasan del presupuesto del cliente (con 3 % de margen).
 * Si todas se pasan, no toca nada (la respuesta ya lo explica).
 */
function filtrarPorPresupuesto(ids, stockRows, presupuesto) {
  const tope = presupuestoUsdPulir(presupuesto);
  if (!tope || !Array.isArray(ids) || !ids.length) return ids;
  const rows = Array.isArray(stockRows) ? stockRows : [];
  const precio = (id) => precioUsdFilaPulir(rows.find((r) => String(r.id || '').toUpperCase() === String(id).toUpperCase()));
  const dentro = ids.filter((id) => {
    const p = precio(id);
    return !p || p <= tope * 1.03;
  });
  return dentro.length ? dentro : ids;
}

if (typeof module !== 'undefined') {
  module.exports = { limpiarParaCliente, humanizarChat, acentuarChat, frasesNaturales, sinPresentacionRepetida, pulirSalidaMatias, fichasUltimoTurno, mismasFichas, aclararZonaFuera, introDelModelo, filtrarPorPresupuesto, presupuestoUsdPulir };
}
