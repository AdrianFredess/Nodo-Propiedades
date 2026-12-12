#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 36: errores de las respuestas por WhatsApp (encontrados con pnpm wa:simular).
 *
 * 1. "¿La segunda tiene cochera?" → contestaba por la primera. El prompt solo decía
 *    "[fichas enviadas]". Ahora Matías ve las fichas que mandó, numeradas y con sus datos, y si
 *    el cliente dice "la primera / segunda / tercera / última", se le marca cuál es (3 bots).
 * 2. WhatsApp: los mensajes extra (detalle de una propiedad) no salían (venían como texto JSON).
 * 3. Fichas: nunca un link a localhost (la ficha del panel no es pública): WA y Telegram.
 * 4. WhatsApp: "Hola fredes" → "Hola Fredes" (nombre de WhatsApp en mayúscula, sin emojis).
 * 5. "Hasta 600 mil pesos por mes" ya no es USD 600.000 de compra (salían casas a la venta).
 * El resto del pulido (qué/que, códigos internos, links en su línea) está en matias-pulir.js:
 * correr también patch-mvp-10-pulido.js --deploy.
 *
 * Uso: node scripts/patch-mvp-36-wa-respuestas.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const BOTS = ['8JoSfkcn3pE1f0av', 'jXXuEXEwtAKvwHHx', 'ajLuK7DNMqnJdogw'];
const WA = 'jXXuEXEwtAKvwHHx';

const MARCA_ORD = '/* mvp-36: fichas ya mandadas, numeradas */';
const BLOQUE_ORD = `${MARCA_ORD}
function npOrdinalPedido(texto, total) {
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
  const m = t.match(/\\b(?:la|el|de la|del|en la|en el|y la|y el|a la|con la)\\s+(primer[ao]?|segund[ao]|tercer[ao]?|cuart[ao]|ultim[ao]|1(?:ra|ro|era|ero)?|2(?:da|do)?|3(?:ra|ro|era|ero)?|4(?:ta|to)?)\\b(?!\\s+vez)/);
  if (!m) return 0;
  const w = m[1];
  const n = /^(primer|1)/.test(w) ? 1 : /^(segund|2)/.test(w) ? 2 : /^(tercer|3)/.test(w) ? 3 : /^(cuart|4)/.test(w) ? 4 : /^ultim/.test(w) ? total : 0;
  return n >= 1 && n <= total ? n : 0;
}
let npFichasPrevBloque =
  '\\n- DATOS QUE NO ESTÁN EN EL STOCK (expensas, impuestos, servicios, antigüedad, orientación, estado, si acepta mascotas): nunca los inventes ni los estimes, ni siquiera "aproximado". Decí que lo confirmás con el dueño y seguí.';
try {
  const _prev = typeof fichasUltimoTurno === 'function' ? fichasUltimoTurno(historialJson, textoUsuario) : [];
  if (_prev.length) {
    const _rows = Array.isArray(stockItems) ? stockItems : [];
    const _fila = (id) => _rows.find((r) => String((r && (r.id || r.ID || r.Id)) || '').trim().toUpperCase() === id) || null;
    const _datos = (id) => {
      const r = _fila(id);
      if (!r) return 'sin datos en el stock';
      return Object.entries(r)
        .filter(([k, v]) => String(v || '').trim() && !/foto|img|imagen|url|link|token|^id$|estado|fecha|orden|share/i.test(k))
        .map(([k, v]) => k + ': ' + String(v).trim())
        .join(' | ')
        .slice(0, 320);
    };
    const _n = npOrdinalPedido(textoUsuario, _prev.length);
    npFichasPrevBloque +=
      '\\n- FICHAS QUE LE MANDASTE EN TU ÚLTIMO MENSAJE (en este orden; "la primera / segunda / tercera / última" sigue esta numeración; los códigos son internos, no se los digas al cliente):\\n' +
      _prev.slice(0, 6).map((id, i) => '  ' + (i + 1) + ') ' + id + ' → ' + _datos(id)).join('\\n') +
      (_n
        ? '\\n- EL CLIENTE PREGUNTA POR LA NÚMERO ' + _n + ' (' + _prev[_n - 1] + '). Respondé sobre esa con los datos de arriba. Esto manda sobre "DETALLE DE UNA PROPIEDAD": si pregunta algo puntual (cochera, metros, expensas, precio, dormitorios), contestá eso primero en una frase natural ("Sí, esa tiene cochera"), sumá como mucho un dato útil y cerrá con una pregunta corta. Sin listas tipo "Ubicación: / Detalle: / Precio:". Usá solo lo que dicen los datos: no agregues detalles que no están (por ejemplo "cubierta") ni mezcles datos (los m² son del departamento, no del balcón). Si lo que pregunta no figura en los datos, decí que lo confirmás con el dueño.'
        : '');
  }
} catch (eFp) {
  /* sin fichas previas: queda solo la regla de datos */
}
if (/\\b(gracias|despu[eé]s te (escribo|aviso|hablo)|te (escribo|aviso) despu[eé]s|chau|nos hablamos|lo pienso|lo charlo|lo veo|hablamos)\\b/i.test(textoUsuario) && !/\\?/.test(textoUsuario) && String(textoUsuario).length < 90) {
  npFichasPrevBloque += '\\n- EL CLIENTE SE ESTÁ DESPIDIENDO O AGRADECE. Respondé una sola línea amable de cierre (ej: "Dale, cuando quieras me escribís por acá."). Sin preguntas, sin fichas, sin repetir datos ni presupuestos.';
}
`;
const ANCLA_PROMPT = 'const systemPrompt =';
const ANCLA_SEG = "'- Propiedad en seguimiento: ' +\n  (refSeg || 'ninguna') +";
const NUEVO_SEG = "'- Propiedad en seguimiento: ' +\n  (refSeg || 'ninguna') +\n  npFichasPrevBloque +";

const LOCAL = '/\\/\\/(localhost|127\\.0\\.0\\.1)/';

// "Hasta 600 mil pesos por mes" se leía como USD 600.000 de compra y salían casas a la venta.
const MARCA_PESOS = '/* mvp-36: presupuesto en pesos o por mes */';
const ANCLA_PESOS = '// Default venta: presupuesto USD alto sin que el cliente diga alquiler ahora';
const BLOQUE_PESOS = `${MARCA_PESOS}
{
  const _npUsd = /\\b(usd|u\\$s|us\\$|d[oó]lares?|verdes)\\b/i.test(textoUsuario);
  const _npPesos = /\\b(pesos|ars)\\b|\\$\\s?\\d/i.test(textoUsuario);
  const _npMes = /\\b(por mes|al mes|mensual(es)?|x mes)\\b|\\/\\s?mes\\b/i.test(textoUsuario);
  if (!_npUsd && (_npPesos || _npMes)) {
    presupuestoUsd = null;
    if (_npMes || operacionDetectada === 'alquiler' || /\\balquil/i.test(textoUsuariosHist)) operacionDetectada = 'alquiler';
  }
}
`;

function unaVez(code, viejo, nombre) {
  const n = code.split(viejo).length - 1;
  if (n !== 1) throw new Error(`${nombre}: esperaba 1 vez "${viejo.slice(0, 40)}…" y hay ${n}`);
}

function patch(wf) {
  const cambios = [];
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));

  const cp = by['Construir Prompt'];
  const regionOrd = /\/\* mvp-36: fichas ya mandadas, numeradas \*\/[\s\S]*?(?=const systemPrompt =)/;
  if (cp && cp.parameters.jsCode.includes(MARCA_ORD)) {
    const cur = cp.parameters.jsCode.match(regionOrd);
    if (cur && cur[0] !== BLOQUE_ORD) {
      cp.parameters.jsCode = cp.parameters.jsCode.replace(regionOrd, () => BLOQUE_ORD);
      cambios.push('Construir Prompt: fichas numeradas (actualizado)');
    }
  } else if (cp) {
    let c = cp.parameters.jsCode;
    unaVez(c, ANCLA_PROMPT, 'Construir Prompt');
    unaVez(c, ANCLA_SEG, 'Construir Prompt');
    c = c.replace(ANCLA_PROMPT, () => BLOQUE_ORD + ANCLA_PROMPT).replace(ANCLA_SEG, () => NUEVO_SEG);
    cp.parameters.jsCode = c;
    cambios.push('Construir Prompt: fichas numeradas + "la segunda"');
  }

  if (cp && !cp.parameters.jsCode.includes(MARCA_PESOS)) {
    unaVez(cp.parameters.jsCode, ANCLA_PESOS, 'Construir Prompt');
    cp.parameters.jsCode = cp.parameters.jsCode.replace(ANCLA_PESOS, () => BLOQUE_PESOS + ANCLA_PESOS);
    cambios.push('Construir Prompt: pesos / por mes = alquiler, no USD');
  }

  const pf = by['Preparar Fotos Propiedad'];
  const viejoTg = "  if (link) cap += '\\n\\n🔗 <a href=\"' + link + '\">Ver ficha</a>';";
  if (pf && pf.parameters.jsCode.includes(viejoTg)) {
    pf.parameters.jsCode = pf.parameters.jsCode.replace(viejoTg, () => `  if (link && !${LOCAL}.test(link)) cap += '\\n\\n🔗 <a href="' + link + '">Ver ficha</a>';`);
    cambios.push('Preparar Fotos: sin link a localhost');
  }

  // Guarda "no reenviar las mismas fichas": si el cliente preguntó algo puntual sobre una ficha,
  // se queda la respuesta del modelo (sin fichas) en vez de "Las que te pasé entran justo en eso".
  const CANNED = "  respuestaBot = /\\d|\\bmil\\b|zona|dorm|amb|presupuesto|cochera|pileta|patio|balc/i.test(String(textoUsuario || '')) // mvp-13";
  const PUNTUAL_V1 =
    "  respuestaBot = (/\\b(la|el)\\s+(primer|segund|tercer|cuart|[uú]ltim)|\\?/i.test(String(textoUsuario || '')) && String(respuestaBot || '').trim().length > 15 && !/^(mir[aá]|te paso|ac[aá] van|estas|con ese presupuesto)/i.test(String(respuestaBot || '').trim())) ? respuestaBot /* mvp-36: pregunta puntual */\n    : /\\d|\\bmil\\b|zona|dorm|amb|presupuesto|cochera|pileta|patio|balc/i.test(String(textoUsuario || '')) // mvp-13";
  // Lo que contestó el modelo antes de los marcadores (###…): esa es la respuesta a la pregunta.
  const PUNTUAL =
    "  respuestaBot = (/\\b(la|el)\\s+(primer|segund|tercer|cuart|[uú]ltim)|\\?/i.test(String(textoUsuario || '')) && String(respuestaCompleta || '').split('###')[0].trim().length > 15) ? String(respuestaCompleta || '').split('###')[0].trim() /* mvp-36: pregunta puntual v2 */\n    : /\\d|\\bmil\\b|zona|dorm|amb|presupuesto|cochera|pileta|patio|balc/i.test(String(textoUsuario || '')) // mvp-13";
  for (const nombre of ['Parsear Respuesta Base', 'Parsear Respuesta']) {
    const n = by[nombre];
    if (!n) continue;
    if (n.parameters.jsCode.includes(PUNTUAL_V1)) {
      n.parameters.jsCode = n.parameters.jsCode.replace(PUNTUAL_V1, () => PUNTUAL);
      cambios.push(`${nombre}: pregunta puntual (usa la respuesta del modelo)`);
    } else if (n.parameters.jsCode.includes(CANNED) && !n.parameters.jsCode.includes('/* mvp-36: pregunta puntual')) {
      n.parameters.jsCode = n.parameters.jsCode.replace(CANNED, () => PUNTUAL);
      cambios.push(`${nombre}: pregunta puntual no se pisa`);
    }
  }

  if (wf.id === WA) {
    const ar = by['Armar Envío WA'];
    let c = ar.parameters.jsCode;
    const viejoLink = "  if (f.linkFicha) lineas.push('Ficha: ' + f.linkFicha);";
    if (c.includes(viejoLink)) {
      c = c.replace(viejoLink, () => `  if (f.linkFicha && !${LOCAL}.test(f.linkFicha)) lineas.push('Ficha: ' + f.linkFicha);`);
      cambios.push('Armar Envío WA: sin link a localhost');
    }
    const viejoExtra = 'const extra = Array.isArray(b.mensajes_extra) ? b.mensajes_extra : [];';
    if (c.includes(viejoExtra)) {
      c = c.replace(viejoExtra, () =>
        "let extra = b.mensajes_extra;\ntry { if (typeof extra === 'string') extra = JSON.parse(extra || '[]'); } catch (e) { extra = []; }\nif (!Array.isArray(extra)) extra = [];",
      );
      cambios.push('Armar Envío WA: manda los mensajes extra');
    }
    ar.parameters.jsCode = c;

    const no = by['Normalizar Evolution'];
    const viejoNom = "const nombre = String(d.pushName || 'Cliente').trim() || 'Cliente';";
    if (no.parameters.jsCode.includes(viejoNom)) {
      no.parameters.jsCode = no.parameters.jsCode.replace(viejoNom, () =>
        "// mvp-36: \"fredes\" → \"Fredes\"; sin emojis.\n" +
          "const nombreRaw = String(d.pushName || '').replace(/[^\\p{L}\\p{M}' .-]/gu, ' ').replace(/\\s+/g, ' ').trim();\n" +
          "const nombre = (nombreRaw || 'Cliente').replace(/(^|[\\s'-])(\\p{Ll})/gu, (m, a, c) => a + c.toUpperCase());",
      );
      cambios.push('Normalizar Evolution: nombre con mayúscula');
    }
  }

  for (const n of wf.nodes) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    try {
      new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
    } catch (e) {
      throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
    }
  }
  return cambios;
}

async function main() {
  loadEnv();
  const key = apiKey();
  for (const id of BOTS) {
    const wf = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const cambios = patch(wf);
    console.log(`${wf.name}: ${cambios.length ? cambios.join(' | ') : 'sin cambios'}`);
    if (!DEPLOY || !cambios.length) continue;
    const settings = {};
    for (const k of ['executionOrder', 'saveDataErrorExecution', 'saveDataSuccessExecution', 'saveManualExecutions', 'saveExecutionProgress']) {
      if (wf.settings && wf.settings[k] !== undefined) settings[k] = wf.settings[k];
    }
    await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
    try {
      const put = await request('PUT', `/api/v1/workflows/${id}`, key, { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings, staticData: wf.staticData || undefined });
      if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
    } finally {
      const act = await request('POST', `/api/v1/workflows/${id}/activate`, key);
      if (act.status >= 400) console.error(`  ¡OJO! ${wf.name} quedó apagado`);
    }
  }
  if (!DEPLOY) console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-36-wa-respuestas.js --deploy');
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}
module.exports = { patch, BLOQUE_ORD, BLOQUE_PESOS };
