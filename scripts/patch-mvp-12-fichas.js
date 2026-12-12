#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 12: que las fichas sean las que pidió el cliente y lleguen bien.
 *
 * Encontrado en la prueba por Telegram real (1/12):
 *  1. "Busco un depto para comprar en Godoy Cruz" → mandaba una cochera en Capital, un
 *     depto reservado y un local. Las sugerencias eran "las 3 más baratas" (no miraban tipo
 *     ni estado) y la IA las copiaba. Ahora: mfElegirFichas (scripts/snippets/matias-fichas.js)
 *     elige solo disponibles, del tipo, zona, operación y presupuesto pedidos; y el guard de
 *     Parsear Respuesta saca lo que la IA elija fuera de eso. Si no hay nada, Matías lo dice
 *     y ofrece otra zona o un poco más de presupuesto.
 *  2. El texto ("te paso unas opciones…") no salía: las salidas del loop "Loop Partes
 *     Respuesta" (v3: 0 = terminado, 1 = cada parte) estaban cruzadas.
 *  3. El mensaje de cierre nunca salía después de las fotos: "IF Ultima Foto" miraba
 *     is_last_photo en la respuesta de Telegram (no existe). Ahora las fotos van directo a
 *     "IF Tiene Cierre", que corre una sola vez.
 *  4. 4 fotos por propiedad = 12 mensajes seguidos. Ahora 1 foto con la ficha (el link
 *     tiene la galería): 3 mensajes, como lo haría un vendedor.
 *  5. "Email Lead Caliente" mandaba a formsubmit sin configurar y tardaba ~47 s antes de
 *     guardar el historial. Se desactiva (el aviso a Ventas va por Telegram).
 *  6. "te paso unas estas" (librería vieja) → "te paso unas opciones".
 *  7. Memoria interna: después de demo:reset, un "hola" a los 7 min seguía la charla vieja.
 *     Ahora sin fila en la planilla solo vale si es de hace menos de 3 min y no es un saludo.
 *
 * Uso: node scripts/patch-mvp-12-fichas.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';
const MARK = '/* mvp-12: qué fichas mostrar';
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-fichas.js'), 'utf8')
  .replace(/^'use strict';\n/, '')
  .replace(/\nif \(typeof module !== 'undefined'\) \{[\s\S]*$/, '\n');

const SUG_RE =
  /const sugerenciasIds =\r?\n\s*stockItems\.length > 0\r?\n\s*\? presupuestoUsd \|\| zonaDetectada\r?\n\s*\? sugerirIds\(stockItems, presupuestoUsd, zonaDetectada\)\r?\n\s*: sugerirIdsVariados\(stockItems\)\r?\n\s*: \[\];/;
const sugNew = (opExpr) =>
  '/* mvp-12: sugerencias = lo que encaja con lo que pidió (tipo, zona, operación, presupuesto) */\n' +
  'const _mfCrit = mfCriterios({ textos: [textoUsuariosHist, textoUsuario], zona: zonaDetectada, operacion: ' +
  opExpr +
  ', presupuesto: presupuestoUsd });\n' +
  'const _mfElegidas = mfElegirFichas(stockItems, _mfCrit, 8);\n' +
  'const sugerenciasIds = stockItems.length > 0 ? _mfElegidas.ids.slice(0, 3) : [];';

const OUT_OLD = "sugerencias_ids: sheetsError ? '[]' : JSON.stringify(sugerenciasIds),";
const OUT_NEW =
  OUT_OLD +
  "\n      fichas_validas_json: sheetsError ? 'null' : JSON.stringify(_mfElegidas.ids), // mvp-12" +
  "\n      fichas_sin_stock_texto: sheetsError ? '' : _mfElegidas.sinStockTexto,";

const GUARD_AT = '// Fichas dentro del presupuesto del cliente (el precio sale del stock).';
const GUARD =
  '/* mvp-12: solo fichas que encajan con lo que pidió */\n' +
  'try {\n' +
  "  const _fv = JSON.parse(promptData.fichas_validas_json || 'null');\n" +
  '  if (Array.isArray(_fv) && Array.isArray(propiedadesMostrar) && propiedadesMostrar.length) {\n' +
  '    const _fr = mfValidarFichas(propiedadesMostrar, _fv, textoUsuario, 3);\n' +
  '    if (_fr.length) {\n' +
  '      propiedadesMostrar = _fr;\n' +
  '    } else if (promptData.fichas_sin_stock_texto) {\n' +
  '      propiedadesMostrar = [];\n' +
  "      mensajeCierre = '';\n" +
  '      mensajesExtra = [];\n' +
  '      respuestaBot = String(promptData.fichas_sin_stock_texto);\n' +
  '    }\n' +
  '  }\n' +
  '} catch (eFv) {}\n';

const FRASE_OLD = ".replace(/\\bte pueden cerrar\\b/gi, 'te pueden interesar')\n";
const FRASE_ADD = "    .replace(/\\b(unas|algunas|varias|un par de) estas\\b/gi, '$1 opciones')\n";

const REC_OLD = '.getTime() < 10 * 60 * 1000)';
const REC_NEW = ".getTime() < 3 * 60 * 1000 && !/^\\s*(hola|buenas|buen d[ií]a|hey)\\b/i.test(String(textoUsuario || '')))";

function patchCode(n, ch) {
  let c = n.parameters.jsCode;
  if (c.includes(REC_OLD)) {
    c = c.split(REC_OLD).join(REC_NEW);
    ch.push(`${n.name}: memoria vieja no sigue después de un reset`);
  }
  const needsLib = n.name === 'Construir Prompt' || /^Parsear Respuesta( Base)?$/.test(n.name);
  if (needsLib && !c.includes(MARK)) {
    c = LIB + '\n' + c;
    ch.push(`${n.name}: librería de fichas`);
  }
  if (n.name === 'Construir Prompt' && SUG_RE.test(c)) {
    const i = c.search(SUG_RE);
    const decl = c.search(/(let|const|var) operacionDetectada\b/);
    const opExpr = decl >= 0 && decl < i ? 'operacionDetectada' : "''";
    c = c.replace(SUG_RE, () => sugNew(opExpr));
    ch.push(`${n.name}: sugerencias por tipo/zona/operación/presupuesto (op=${opExpr})`);
  }
  if (n.name === 'Construir Prompt' && c.includes(OUT_OLD) && !c.includes('fichas_validas_json')) {
    c = c.replace(OUT_OLD, () => OUT_NEW);
    ch.push(`${n.name}: exporta fichas válidas`);
  }
  if (/^Parsear Respuesta( Base)?$/.test(n.name) && c.includes(GUARD_AT) && !c.includes('mvp-12: solo fichas')) {
    c = c.replace(GUARD_AT, () => GUARD + GUARD_AT);
    ch.push(`${n.name}: valida las fichas de la IA`);
  }
  if (c.includes(FRASE_OLD) && !c.includes(FRASE_ADD.trim())) {
    c = c.split(FRASE_OLD).join(FRASE_OLD + FRASE_ADD);
    ch.push(`${n.name}: "unas estas" → "unas opciones"`);
  }
  n.parameters.jsCode = c;
}

function patch(wf, isProd) {
  const ch = [];
  const by = Object.fromEntries(wf.nodes.map((n) => [n.name, n]));
  for (const n of wf.nodes) if (typeof n.parameters?.jsCode === 'string') patchCode(n, ch);

  const mail = by['Email Lead Caliente'];
  if (mail && !mail.disabled) {
    mail.disabled = true;
    ch.push('Email Lead Caliente desactivado');
  }
  if (!isProd) return ch;

  // splitInBatches: [0]=cada burbuja → Wait/texto · [1]=terminó → fichas (una sola vez).
  // No invertir: si las fichas van en [0], con 2 burbujas salen duplicadas.
  const loop = wf.connections['Loop Partes Respuesta'];
  if (loop?.main) {
    const o0 = (loop.main[0] || []).map((e) => e.node);
    const o1 = (loop.main[1] || []).map((e) => e.node);
    if (!o0.includes('Wait Parte Respuesta') || !o1.includes('Preparar Fotos Propiedad')) {
      loop.main = [
        [{ node: 'Wait Parte Respuesta', type: 'main', index: 0 }],
        [{ node: 'Preparar Fotos Propiedad', type: 'main', index: 0 }],
      ];
      ch.push('Loop Partes Respuesta: texto por burbuja, fichas al final');
    }
  }
  const pf = by['Preparar Fotos Propiedad'];
  if (pf && pf.parameters.jsCode.includes('const fotos = m.fotos.slice(0, 4);')) {
    pf.parameters.jsCode = pf.parameters.jsCode.replace(
      'const fotos = m.fotos.slice(0, 4);',
      'const fotos = m.fotos.slice(0, 1); // mvp-12: 1 foto con la ficha; la galería está en el link',
    );
    ch.push('1 foto por propiedad');
  }
  if (by['IF Ultima Foto']) {
    wf.nodes = wf.nodes.filter((n) => n.name !== 'IF Ultima Foto');
    delete wf.connections['IF Ultima Foto'];
    wf.connections['Telegram Enviar Foto'] = { main: [[{ node: 'IF Tiene Cierre', type: 'main', index: 0 }]] };
    ch.push('fotos → IF Tiene Cierre (sin IF Ultima Foto)');
  }
  const cierre = by['IF Tiene Cierre'];
  if (cierre && !cierre.executeOnce) {
    cierre.executeOnce = true;
    ch.push('IF Tiene Cierre corre una vez');
  }
  const foto = by['Telegram Enviar Foto'];
  if (foto && foto.onError !== 'continueRegularOutput') {
    foto.onError = 'continueRegularOutput';
    ch.push('una foto que falla no corta el cierre');
  }
  return ch;
}

async function load(key, idOrName) {
  if (/^[A-Za-z0-9]{16}$/.test(idOrName)) return (await request('GET', `/api/v1/workflows/${idOrName}`, key)).json;
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = list.json.data.find((w) => w.name === idOrName);
  if (!hit) throw new Error('No existe ' + idOrName);
  return (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
}

async function save(key, wf) {
  const settings = { executionOrder: 'v1' };
  for (const k of ['saveDataSuccessExecution', 'saveDataErrorExecution']) if (wf.settings?.[k]) settings[k] = wf.settings[k];
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  let put;
  try {
    put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  } finally {
    // Siempre se vuelve a activar (si no, Telegram responde 404 y el bot queda mudo).
    let act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
    if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
  }
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
}

if (require.main === module) {
  (async () => {
    loadEnv();
    const key = apiKey();
    for (const target of [PROD_ID, 'Bot Prueba Panel']) {
      const wf = await load(key, target);
      const ch = patch(wf, wf.id === PROD_ID);
      for (const n of wf.nodes) {
        if (typeof n.parameters?.jsCode !== 'string') continue;
        try {
          new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + n.parameters.jsCode + '\n}');
        } catch (e) {
          throw new Error(`${wf.name} · ${n.name}: no compila (${e.message})`);
        }
      }
      console.log(`${wf.name}: ${ch.length ? ch.join(' · ') : 'sin cambios'}`);
      if (DEPLOY && ch.length) await save(key, wf);
    }
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-12-fichas.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch };
