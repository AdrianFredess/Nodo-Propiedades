#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 42: follow-up “contame de la que tiene cochera” no puede truncarse.
 *
 * Causa (exec 20200):
 * 1. Groq mandó ###BURBUJAS### en markdown (no JSON) → el parser no las sacó.
 * 2. splitParrafos tomó "###BURBUJAS###" como 1ª burbuja.
 * 3. mvp-13 borró el tag y dejó respuesta vacía → fallback
 *    "Contame un poco más y te paso opciones".
 * 4. PROMESA_ENTREGA sacó "te paso opciones" → "Contame un poco más y".
 *
 * Uso: node scripts/patch-mvp-42-burbujas-detalle.js [--deploy]
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const BOTS = ['8JoSfkcn3pE1f0av', 'jXXuEXEwtAKvwHHx', 'ajLuK7DNMqnJdogw'];
const MARCA = '/* mvp-42: burbujas markdown + detalle */';

const PARSE_BURBUJAS_MD = `
function parseBurbujasMarkdown(inner) {
  return String(inner || '')
    .split(/\\r?\\n/)
    .map((l) =>
      l
        .replace(/^\\s*[-*•]\\s*/, '')
        .replace(/\\*\\*([^*]+)\\*\\*/g, '$1')
        .replace(/^(ubicaci[oó]n|detalle|precio|cta)\\s*:\\s*/i, '')
        .trim(),
    )
    .filter((l) => l && !/^#{2,}/.test(l) && l.length > 2)
    .slice(0, 4);
}
`;

function patchCode(code, nombre) {
  const ch = [];
  let c = code;

  // 1) Fallback mvp-13 truncable
  if (c.includes("Contame un poco más y te paso opciones")) {
    c = c.split("Contame un poco más y te paso opciones").join('Decime qué te interesa y te cuento más');
    ch.push('fallback mvp-13');
  }

  // 2) FIN_MOSTRAR_PROPIEDADES
  const FIN_OLD = '###FIN_MOSTRAR###/i';
  const FIN_NEW = '###FIN_MOSTRAR(?:_PROPIEDADES)?###/i';
  if (c.includes(FIN_OLD) && !c.includes('FIN_MOSTRAR(?:_PROPIEDADES)')) {
    c = c.split(FIN_OLD).join(FIN_NEW);
    ch.push('FIN_MOSTRAR flexible');
  }

  // 3) parseBurbujasMarkdown + block regex
  if (!c.includes('function parseBurbujasMarkdown') && c.includes('burbujasRegex')) {
    const needle = 'const burbujasRegex =';
    const i = c.indexOf(needle);
    if (i >= 0) {
      const semi = c.indexOf(';', i);
      if (semi > i) {
        c =
          c.slice(0, semi + 1) +
          '\nconst burbujasBlockRegex =\n  /###BURBUJAS###\\s*([\\s\\S]*?)\\s*###FIN_BURBUJAS###/i;' +
          PARSE_BURBUJAS_MD +
          c.slice(semi + 1);
        ch.push('parseBurbujasMarkdown');
      }
    }
  }

  const OLD_BURB =
    'let mensajesExtra = [];\n' +
    'const burbujasMatch = working.match(burbujasRegex);\n' +
    'if (burbujasMatch) {\n' +
    '  try {\n' +
    '    const arr = JSON.parse(burbujasMatch[1].trim());\n';
  if (c.includes(OLD_BURB) && !c.includes('burbujasJsonMatch')) {
    const start = c.indexOf(OLD_BURB);
    const endMarker = 'working = working.replace(burbujasRegex, \'\').trim();\n}';
    const end = c.indexOf(endMarker, start);
    if (end > start) {
      const NEW_BURB =
        'let mensajesExtra = [];\n' +
        'const burbujasJsonMatch = working.match(burbujasRegex);\n' +
        'const burbujasAnyMatch = working.match(burbujasBlockRegex);\n' +
        'if (burbujasJsonMatch) {\n' +
        '  try {\n' +
        '    const arr = JSON.parse(burbujasJsonMatch[1].trim());\n' +
        '    if (Array.isArray(arr)) {\n' +
        '      mensajesExtra = arr\n' +
        '        .map((x) => humanizarVoz(typeof quitarMuletillaChe === \'function\' ? quitarMuletillaChe(String(x || \'\').trim()) : String(x || \'\').trim()))\n' +
        '        .filter(Boolean)\n' +
        '        .slice(0, 4);\n' +
        '    }\n' +
        '  } catch (e) {\n' +
        '    mensajesExtra = [];\n' +
        '  }\n' +
        '  working = working.replace(burbujasRegex, \'\').trim();\n' +
        '} else if (burbujasAnyMatch) {\n' +
        '  mensajesExtra = parseBurbujasMarkdown(burbujasAnyMatch[1])\n' +
        '    .map((x) => humanizarVoz(typeof quitarMuletillaChe === \'function\' ? quitarMuletillaChe(x) : x))\n' +
        '    .filter(Boolean)\n' +
        '    .slice(0, 4);\n' +
        '  working = working.replace(burbujasBlockRegex, \'\').trim();\n' +
        '}';
      c = c.slice(0, start) + NEW_BURB + c.slice(end + endMarker.length);
      ch.push('burbujas markdown');
    }
  }

  // 4) splitParrafos: no partir en ###TAG###
  const OLD_SPLIT =
    '.filter((p) => p.length > 8 && p.length < 280);';
  const NEW_SPLIT =
    '.filter((p) => p.length > 8 && p.length < 280 && !/^#{2,}/.test(p));';
  if (c.includes(OLD_SPLIT) && !c.includes('!/^#{2,}/.test(p)')) {
    c = c.replace(OLD_SPLIT, NEW_SPLIT);
    ch.push('splitParrafos');
  }

  // 4b) resolverIdUltimaPropiedad: no caer en sugerenciasIds
  if (
    c.includes('function resolverIdUltimaPropiedad') &&
    c.includes('sugerenciasIds.length) {\n    return String(sugerenciasIds')
  ) {
    c = c.replace(
      /if \(Array\.isArray\(sugerenciasIds\) && sugerenciasIds\.length\) \{\n    return String\(sugerenciasIds\[sugerenciasIds\.length - 1\]\|\|\s*''\)\.trim\(\)\.toUpperCase\(\);\n  \}\n  return '';/,
      "void sugerenciasIds;\n  return '';",
    );
    // looser
    if (c.includes('sugerenciasIds[sugerenciasIds.length - 1]')) {
      c = c.replace(
        /if \(Array\.isArray\(sugerenciasIds\) && sugerenciasIds\.length\) \{\s*return String\(sugerenciasIds\[sugerenciasIds\.length - 1\][^;]*;\s*\}/,
        'void sugerenciasIds;',
      );
      ch.push('sin fallback sugerencias');
    }
  }

  // 5) resolverIdPorAtributo (inyectar o endurecer: solo candidatas)
  const ATTR_FN_HEAD = 'function resolverIdPorAtributo(texto, mediaMap, candidatasIds) {';
  const ATTR_FN =
    ATTR_FN_HEAD +
    `
  const t = String(texto || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
  const attrs = ['cochera','garage','garaje','balcon','patio','pileta','amenities','amenitie','credito','apto credito','luminos'];
  const hit = attrs.find((a) => t.includes(a));
  if (!hit) return '';
  if (!Array.isArray(candidatasIds) || !candidatasIds.length) return '';
  const ids = candidatasIds.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
  for (const id of ids) {
    const m = (mediaMap && mediaMap[id]) || {};
    const blob = [m.descripcion, m.titulo, m.caption, m.amenities, m.precio, m.zona].join(' ')
      .toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '');
    if (blob.includes(hit)) return id;
  }
  return '';
}
`;
  if (c.includes(ATTR_FN_HEAD)) {
    const i = c.indexOf(ATTR_FN_HEAD);
    const fin = c.indexOf('\n}\n', i);
    if (fin > i) {
      const old = c.slice(i, fin + 3);
      if (old.includes('Object.keys(mediaMap') || !old.includes('!candidatasIds.length) return')) {
        c = c.slice(0, i) + ATTR_FN + c.slice(fin + 3);
        ch.push('resolverIdPorAtributo fix');
      }
    }
  } else if (c.includes('function resolverIdUltimaPropiedad')) {
    const ancla = 'function armarDetallePropiedadRico';
    if (c.includes(ancla)) {
      c = c.replace(ancla, ATTR_FN + '\n' + ancla);
      ch.push('resolverIdPorAtributo');
    }
  }

  // 6) idDetalle desde visita + atributo
  const ID_OLD =
    "const idDetalle =\n" +
    "  typeof resolverIdUltimaPropiedad === 'function'\n" +
    '    ? resolverIdUltimaPropiedad(\n' +
    '        historialArrEarly,\n' +
    '        propiedadSeguimiento || propiedadPrevRaw,\n' +
    '        sugerenciasIds,\n' +
    '      )\n' +
    "    : '';";
  if (c.includes(ID_OLD) && !c.includes(MARCA)) {
    const ID_NEW =
      "let idDetalle =\n" +
      "  typeof resolverIdUltimaPropiedad === 'function'\n" +
      '    ? resolverIdUltimaPropiedad(\n' +
      '        historialArrEarly,\n' +
      '        propiedadSeguimiento || propiedadPrevRaw,\n' +
      '        sugerenciasIds,\n' +
      '      )\n' +
      "    : '';\n" +
      MARCA +
      '\n' +
      'if (!idDetalle && visitaData && visitaData.propiedad_id) {\n' +
      "  idDetalle = String(visitaData.propiedad_id || '').trim().toUpperCase();\n" +
      '}\n' +
      'if (\n' +
      "  !idDetalle &&\n" +
      "  typeof resolverIdPorAtributo === 'function' &&\n" +
      '  (pideDetalle || esDetalleUna || esPreguntaEspecifica)\n' +
      ') {\n' +
      '  const prevFichas =\n' +
      "    typeof fichasUltimoTurno === 'function'\n" +
      '      ? fichasUltimoTurno(historialArrEarly, textoUsuario)\n' +
      '      : [];\n' +
      '  idDetalle = resolverIdPorAtributo(\n' +
      '    textoUsuario,\n' +
      "    typeof PROP_MEDIA !== 'undefined' ? PROP_MEDIA : {},\n" +
      '    prevFichas.length ? prevFichas : sugerenciasIds,\n' +
      '  );\n' +
      '}';
    c = c.split(ID_OLD).join(ID_NEW);
    ch.push('idDetalle visita/atributo');
  }

  // 7) PROMESA: no dejar "Contame un poco más y"
  if (
    c.includes('PROMESA_ENTREGA_RE') &&
    !c.includes('un poco m[aá]s y\\s*$')
  ) {
    const old =
      "    if (!respuestaBot) {\n" +
      "      respuestaBot =\n" +
      "        typeof preguntaAlgoPensado === 'function'\n" +
      "          ? preguntaAlgoPensado(turno)\n" +
      "          : 'Tenes algo pensado de zona o presupuesto, o preferis que te muestre opciones?';\n" +
      '    }';
    const neu =
      "    if (\n" +
      "      !respuestaBot ||\n" +
      "      /\\bun poco m[aá]s y\\s*$/i.test(respuestaBot) ||\n" +
      "      (respuestaBot.length < 28 && /\\by\\s*$/i.test(respuestaBot))\n" +
      "    ) {\n" +
      "      respuestaBot =\n" +
      "        typeof preguntaAlgoPensado === 'function'\n" +
      "          ? preguntaAlgoPensado(turno)\n" +
      "          : 'Tenes algo pensado de zona o presupuesto, o preferis que te muestre opciones?';\n" +
      '    }';
    if (c.includes(old)) {
      c = c.replace(old, neu);
      ch.push('promesa truncada');
    }
  }

  // 8) Construir Prompt: "la que"
  if (c.includes('function extractPropiedadId') && !c.includes('de la que')) {
    const oldRef =
      '(esa|esta|la misma|la propiedad|la opción|la opcion)';
    const newRef =
      '(esa|esta|la misma|la propiedad|la opci[oó]n|la que|de esa|de esta|de la que)';
    if (c.includes(oldRef)) {
      c = c.split(oldRef).join(newRef);
      ch.push('extractPropiedadId');
    }
  }

  // 8b) Cache historial: no descartar charla del panel (mvp-11 era muy estricto)
  const CACHE_OLD =
    'if (Array.isArray(cachedHist) && cachedHist.length > historialJson.length && (rowExists || ((x) => (Date.now() - new Date(String((x[x.length - 1] || {}).ts || 0)).getTime() < 3 * 60 * 1000 && !/^\\s*(hola|buenas|buen d[ií]a|hey)\\b/i.test(String(textoUsuario || \'\'))))(cachedHist))) { // mvp-11\n  historialJson = cachedHist;\n}';
  const CACHE_NEW =
    'if (Array.isArray(cachedHist) && cachedHist.length > historialJson.length) {\n' +
    "  const lastTs = Date.parse(String((cachedHist[cachedHist.length - 1] || {}).ts || '')) || 0;\n" +
    '  const ageMs = lastTs ? Date.now() - lastTs : 0;\n' +
    "  const esSaludoNuevo = /^(hola|buenas|buen d[ií]a|hey)\\b/i.test(String(textoUsuario || '').trim());\n" +
    '  if (rowExists || !lastTs || ageMs < 3 * 60 * 1000 || (ageMs < 30 * 60 * 1000 && !esSaludoNuevo)) {\n' +
    '    historialJson = cachedHist;\n' +
    '  }\n' +
    '}';
  if (c.includes('mvp-11') && c.includes('cachedHist') && !c.includes('ageMs < 30 * 60 * 1000')) {
    if (c.includes(CACHE_OLD)) {
      c = c.split(CACHE_OLD).join(CACHE_NEW);
      ch.push('cache historial panel');
    } else {
      // variante flexible
      const re =
        /if \(Array\.isArray\(cachedHist\) && cachedHist\.length > historialJson\.length && \(rowExists \|\|[\s\S]*?\)\) \{ \/\/ mvp-11\n  historialJson = cachedHist;\n\}/;
      if (re.test(c)) {
        c = c.replace(re, CACHE_NEW);
        ch.push('cache historial panel');
      }
    }
  }

  // 8c) idDetalle atributo: solo prevFichas (no sugerencias nuevas)
  const ATTR_CALL_OLD =
    '  idDetalle = resolverIdPorAtributo(\n' +
    '    textoUsuario,\n' +
    "    typeof PROP_MEDIA !== 'undefined' ? PROP_MEDIA : {},\n" +
    '    prevFichas.length ? prevFichas : sugerenciasIds,\n' +
    '  );';
  const ATTR_CALL_NEW =
    '  if (prevFichas.length) {\n' +
    '    idDetalle = resolverIdPorAtributo(\n' +
    '      textoUsuario,\n' +
    "      typeof PROP_MEDIA !== 'undefined' ? PROP_MEDIA : {},\n" +
    '      prevFichas,\n' +
    '    );\n' +
    '  }';
  if (c.includes(ATTR_CALL_OLD)) {
    c = c.split(ATTR_CALL_OLD).join(ATTR_CALL_NEW);
    ch.push('atributo solo prevFichas');
  } else if (
    c.includes('prevFichas.length ? prevFichas : sugerenciasIds')
  ) {
    c = c.split('prevFichas.length ? prevFichas : sugerenciasIds').join('prevFichas');
    ch.push('atributo solo prevFichas');
  }

  // 9) Armar Respuesta Panel: mensajes_extra
  if (
    (nombre === 'Armar Respuesta Panel' || c.includes('mvp-40: respuesta del panel')) &&
    c.includes('const saludo = String(base.respuesta_bot') &&
    !c.includes('mensajes_extra')
  ) {
    c = c.replace(
      "const saludo = String(base.respuesta_bot || '').trim();\nconst cierre = String(base.mensaje_cierre || '').trim();\n// Si no hay fichas, dejamos el texto completo; si hay, el panel las muestra aparte.\nconst respuesta = fichas.length ? saludo : [saludo, cierre].filter(Boolean).join('\\n\\n');",
      "const saludo = String(base.respuesta_bot || '').trim();\nconst cierre = String(base.mensaje_cierre || '').trim();\nlet extras = [];\ntry { extras = JSON.parse(base.mensajes_extra || '[]'); } catch (e) { extras = []; }\nif (!Array.isArray(extras)) extras = [];\nconst extrasTxt = extras.map((x) => String(x || '').trim()).filter(Boolean).join('\\n\\n');\nconst respuesta = fichas.length ? saludo : [saludo, extrasTxt, cierre].filter(Boolean).join('\\n\\n');",
    );
    if (c.includes('mensajes_extra')) ch.push('panel extras');
  }

  // 10) Historial con fichas
  if (
    c.includes("role: 'assistant', content: textoAsistente, ts: tsHist") &&
    !c.includes('entradaAsistente.fichas')
  ) {
    c = c.replace(
      "historialJson.push(\n    enriquecerEntradaHistorial(\n      { role: 'assistant', content: textoAsistente, ts: tsHist },\n      metaTurno,\n    ),\n  );",
      "const entradaAsistente = { role: 'assistant', content: textoAsistente, ts: tsHist };\n" +
        '  if (propiedadesMostrar.length) {\n' +
        "    entradaAsistente.fichas = propiedadesMostrar.slice(0, 3).map((x) => String(x).toUpperCase());\n" +
        '  }\n' +
        '  historialJson.push(enriquecerEntradaHistorial(entradaAsistente, metaTurno));',
    );
    if (c.includes('entradaAsistente.fichas')) ch.push('historial fichas');
  }

  // 11) "la que tiene cochera" le gana a "la última ficha mostrada"
  const ATTR_IF = "if (\n  !idDetalle &&\n  typeof resolverIdPorAtributo === 'function' &&";
  if (c.includes(ATTR_IF) && !c.includes('const idDetallePrevio = idDetalle;')) {
    c = c.replace(ATTR_IF, "const idDetallePrevio = idDetalle;\nif (\n  typeof resolverIdPorAtributo === 'function' &&");
    c = c.replace(
      '      prevFichas,\n    );\n  }\n}',
      '      prevFichas,\n    ) || idDetallePrevio;\n  }\n}',
    );
    ch.push('atributo antes que última');
  }

  // 12) Atributo: también busca en la última tanda de 2+ fichas (tras un detalle solo queda 1)
  const ATTR_CALL = '      prevFichas,\n    ) || idDetallePrevio;';
  if (c.includes(ATTR_CALL) && !c.includes('/* mvp-42: tanda */')) {
    c = c.replace(
      ATTR_CALL,
      '      prevFichas.concat(...(historialArrEarly || []).filter((e) => e && Array.isArray(e.fichas) && e.fichas.length >= 2).slice(-1).map((e) => e.fichas.map((x) => String(x).toUpperCase()))), /* mvp-42: tanda */\n    ) || idDetallePrevio;',
    );
    ch.push('atributo en última tanda');
  }
  const ATTR_GATE = /if \(prevFichas\.length\) \{\n    idDetalle = resolverIdPorAtributo\(/;
  if (c.includes('/* mvp-42: tanda */') && ATTR_GATE.test(c)) {
    c = c.replace(
      ATTR_GATE,
      'if (prevFichas.length || (historialArrEarly || []).some((e) => e && Array.isArray(e.fichas) && e.fichas.length >= 2)) {\n    idDetalle = resolverIdPorAtributo(',
    );
    ch.push('atributo sin fichas en el turno previo');
  }

  // 13) Detalle de la misma ficha que el turno anterior: no caer en "Las que te pasé entran justo en eso"
  const MISMAS_IF = 'if (propiedadesMostrar.length && mismasFichas(propiedadesMostrar, fichasUltimoTurno(historialJson, textoUsuario))) {';
  if (c.includes(MISMAS_IF) && c.includes('let idDetalle') && !c.includes('/* mvp-42: misma ficha */')) {
    c = c.replace(
      MISMAS_IF,
      '/* mvp-42: misma ficha */\n' +
        "if (idDetalle && (pideDetalle || esDetalleUna) && propiedadesMostrar.length === 1 && propiedadesMostrar[0] === idDetalle && mismasFichas(propiedadesMostrar, fichasUltimoTurno(historialJson, textoUsuario))) {\n" +
        "  const _dm = armarDetallePropiedadRico(idDetalle, typeof PROP_MEDIA !== 'undefined' ? PROP_MEDIA : {}, null);\n" +
        '  propiedadesMostrar = [];\n' +
        "  mensajeCierre = '';\n" +
        '  mensajesExtra = [];\n' +
        "  respuestaBot = 'Es la misma que te conté recién. ' + (_dm ? _dm.burbujas.slice(1).map((s) => String(s).replace(/[.\\s]+$/, '')).join('. ') : '¿Te armo una visita?');\n" +
        '} else ' +
        MISMAS_IF,
    );
    ch.push('detalle misma ficha');
  }
  // 14) La ficha del detalle ya la vio el cliente: no la revalidan mvp-12 ni el filtro de presupuesto
  const DET_SET = "    propiedadesMostrar = [idDetalle];\n    mensajeCierre = '';";
  const FV_IF = '  if (Array.isArray(_fv) && Array.isArray(propiedadesMostrar) && propiedadesMostrar.length) {';
  const PRESU = '  propiedadesMostrar = filtrarPorPresupuesto(';
  if (c.includes(DET_SET) && c.includes(FV_IF) && !c.includes('var _detalleFijo')) {
    c = c.replace(DET_SET, "    propiedadesMostrar = [idDetalle];\n    var _detalleFijo = idDetalle;\n    mensajeCierre = '';");
    c = c.replace(FV_IF, "  if (Array.isArray(_fv) && Array.isArray(propiedadesMostrar) && propiedadesMostrar.length && !(typeof _detalleFijo !== 'undefined' && _detalleFijo)) {");
    c = c.replace(PRESU, "  if (!(typeof _detalleFijo !== 'undefined' && _detalleFijo)) propiedadesMostrar = filtrarPorPresupuesto(");
    ch.push('detalle sin revalidar');
  }

  // 15) "la segunda / la primera / la última" → posición en la última tanda de fichas (sin depender de la IA)
  const DET_IF = 'if (\n  !skipReply &&\n  !esOffTopic &&\n  !esSaludoTurno &&\n  (pideDetalle || esDetalleUna || esPreguntaEspecifica) &&\n  idDetalle &&';
  if (c.includes(DET_IF) && c.includes('const idDetallePrevio') && !c.includes('/* mvp-42: ordinal */')) {
    c = c.replace(
      DET_IF,
      '/* mvp-42: ordinal */\n' +
        'if (pideDetalle || esDetalleUna || esPreguntaEspecifica) {\n' +
        '  const _tanda = (historialArrEarly || []).filter((e) => e && Array.isArray(e.fichas) && e.fichas.length >= 2).slice(-1)[0];\n' +
        "  const _om = String(textoUsuario || '').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').match(/\\b(?:la|el)\\s+(primer|segund|tercer|ultim)/);\n" +
        '  if (_tanda && _om) {\n' +
        "    const _id = _om[1] === 'ultim' ? _tanda.fichas[_tanda.fichas.length - 1] : _tanda.fichas[{ primer: 0, segund: 1, tercer: 2 }[_om[1]]];\n" +
        '    if (_id) idDetalle = String(_id).toUpperCase();\n' +
        '  }\n' +
        '}\n' +
        DET_IF,
    );
    ch.push('ordinal');
  }

  const JOIN_V1 = "_dm.burbujas.slice(1).join(' ')";
  if (c.includes(JOIN_V1)) {
    c = c.replace(JOIN_V1, "_dm.burbujas.slice(1).map((s) => String(s).replace(/[.\\s]+$/, '')).join('. ')");
    ch.push('detalle misma ficha: puntos');
  }

  return { code: c, cambios: ch };
}

function patchWf(wf) {
  const all = [];
  for (const n of wf.nodes || []) {
    if (typeof n.parameters?.jsCode !== 'string') continue;
    const r = patchCode(n.parameters.jsCode, n.name);
    if (!r.cambios.length) continue;
    try {
      new Function(
        '$',
        '$input',
        '$json',
        '$getWorkflowStaticData',
        '$env',
        'return async () => {' + r.code + '\n}',
      );
    } catch (e) {
      throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
    }
    n.parameters.jsCode = r.code;
    all.push(`${n.name}: ${r.cambios.join(', ')}`);
  }
  return all;
}

async function main() {
  loadEnv();
  const key = apiKey();
  for (const id of BOTS) {
    const wf = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const cambios = patchWf(wf);
    console.log(`${wf.name}: ${cambios.length ? cambios.join(' | ') : 'sin cambios'}`);
    if (!DEPLOY || !cambios.length) continue;
    const settings = { executionOrder: 'v1' };
    for (const k of [
      'saveDataErrorExecution',
      'saveDataSuccessExecution',
      'saveManualExecutions',
      'saveExecutionProgress',
      'callerPolicy',
      'availableInMCP',
    ]) {
      if (wf.settings?.[k] !== undefined) settings[k] = wf.settings[k];
    }
    await request('POST', `/api/v1/workflows/${id}/deactivate`, key);
    try {
      const put = await request('PUT', `/api/v1/workflows/${id}`, key, {
        name: wf.name,
        nodes: wf.nodes,
        connections: wf.connections,
        settings,
        staticData: wf.staticData || undefined,
      });
      if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
    } finally {
      const act = await request('POST', `/api/v1/workflows/${id}/activate`, key);
      if (act.status >= 400) console.error(`  ¡OJO! ${wf.name} quedó apagado`);
    }
  }

  // Disco: panel armar (ya editado en patch-mvp-40 fuente)
  const disk = path.join(ROOT, 'workflows', 'Bot Prueba Panel.json');
  if (fs.existsSync(disk) && DEPLOY) {
    console.log('(JSON en disco: re-aplicar patch-mvp-40 si hace falta)');
  }

  console.log(
    DEPLOY
      ? 'Listo.'
      : '\nModo prueba. Para aplicar: node scripts/patch-mvp-42-burbujas-detalle.js --deploy',
  );
}

if (require.main === module) {
  main().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patchCode, patchWf };
