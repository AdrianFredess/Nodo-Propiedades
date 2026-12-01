#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 10: que Matías escriba sin errores.
 *  1. Ortografía: aflojarTildesConversacional ya no borra tildes; ahora las PONE
 *     (acentuarChat, scripts/snippets/matias-pulir.js). El prompt ya no pide escribir sin tildes.
 *  2. No se vuelve a presentar a mitad de la charla, y en el primer mensaje no dice
 *     "En qué puedo ayudarte?" antes de la respuesta.
 *  3. No reenvía las mismas fichas que mandó en su último mensaje ("a ver", "mandame").
 *  4. Frases de plantilla raras → castellano natural.
 *  5. Regla de zonas fuera de Mendoza en el prompt.
 *
 * Aplica en: Bot Telegram Inmobiliaria y Bot Prueba Panel (nodos que tienen la librería).
 * Uso: node scripts/patch-mvp-10-pulido.js [--deploy]   (idempotente)
 */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const MARK = '/* mvp-10: pulido final';
const LIB = fs
  .readFileSync(path.join(ROOT, 'scripts', 'snippets', 'matias-pulir.js'), 'utf8')
  .replace(/\nif \(typeof module !== 'undefined'\) \{[\s\S]*$/, '\n');

const AFLOJAR_RE = /function aflojarTildesConversacional\(texto\) \{[\s\S]*?\n\}\n/;
const AFLOJAR_NEW =
  'function aflojarTildesConversacional(texto) {\n' +
  '  // mvp-10: antes borraba tildes; ahora completa las que faltan.\n' +
  "  return acentuarChat(String(texto || ''));\n" +
  '}\n';

const GUARD =
  '/* mvp-10: no reenviar las mismas fichas + pulido */\n' +
  'const _yaSePresento = (Array.isArray(historialJson) ? historialJson : []).some((h) =>\n' +
  "  /^(assistant|bot)$/i.test(String((h && h.role) || '')),\n" +
  ');\n' +
  '// La pasada del clasificador (Parsear Respuesta) reusa el historial que ya guardó\n' +
  '// Parsear Respuesta Base en esta ejecución: no se guarda el turno dos veces.\n' +
  'let _turnoYaGuardado = false;\n' +
  'try {\n' +
  "  const _b = $('Parsear Respuesta Base').first().json;\n" +
  '  const _hb = _b && String(_b.chat_id) === String(chatId) ? JSON.parse(_b.historial_json || \'[]\') : null;\n' +
  '  if (Array.isArray(_hb) && _hb.length) {\n' +
  '    historialJson = _hb;\n' +
  '    _turnoYaGuardado = true;\n' +
  '  }\n' +
  '} catch (eTurno) {\n' +
  '  _turnoYaGuardado = false;\n' +
  '}\n' +
  '// Fichas dentro del presupuesto del cliente (el precio sale del stock).\n' +
  'try {\n' +
  "  propiedadesMostrar = filtrarPorPresupuesto(propiedadesMostrar, JSON.parse(promptData.stock_rows_json || '[]'), presupuestoDetectado);\n" +
  '} catch (ePresu) {}\n' +
  'if (propiedadesMostrar.length && mismasFichas(propiedadesMostrar, fichasUltimoTurno(historialJson, textoUsuario))) {\n' +
  '  propiedadesMostrar = [];\n' +
  "  mensajeCierre = '';\n" +
  '  mensajesExtra = [];\n' +
  "  respuestaBot = 'Esas son las que mejor encajan con lo que me contaste. Querés que te cuente más de alguna, o probamos con otra zona o presupuesto?';\n" +
  '}\n' +
  'respuestaBot = pulirSalidaMatias(respuestaBot, { yaSePresento: _yaSePresento, textoUsuario: textoUsuario });\n';

const PROMPT_REPS = [
  [
    'Hablas por chat, corto, argentino, sin tildes de apuro (que, como, mas, tenes, dias).',
    'Hablás por chat, corto, argentino, con buena ortografía (tildes incluidas).',
    'con buena ortografía (tildes incluidas)',
  ],
  [
    /'- Español informal de chat: NO uses tildes en palabras cortas[^']*'/,
    "'- Escribí con buena ortografía, con tildes (qué, cómo, más, tenés, días, acá, así). Podés omitir los signos ¿ y ¡ como en un chat.\\n'",
    'Escribí con buena ortografía, con tildes',
  ],
  [
    "'- COPY SIN TILDES innecesarias: estas/como/que/mas/dias/tambien/Matias (el sistema tambien las afloja).\\n\\n'",
    "'- Ortografía correcta, con tildes.\\n\\n'",
    'Ortografía correcta, con tildes.',
  ],
  [
    "  '- Respondé primero lo que preguntó. Si falta un dato, hacé UNA sola pregunta, la más útil.\\n' +\n",
    "  '- Respondé primero lo que preguntó. Si falta un dato, hacé UNA sola pregunta, la más útil.\\n' +\n" +
      "  '- Trabajás solo en el Gran Mendoza. Si te preguntan por otra provincia o ciudad (Buenos Aires, Córdoba…), decilo claro en la primera frase y ofrecé buscar algo en Mendoza. Nunca digas \"Lo siento\".\\n' +\n" +
      "  '- Te presentás (\"Hola, soy Matías de …\") solo en tu primer mensaje. Después no te volvés a presentar ni preguntás \"en qué te puedo ayudar\".\\n' +\n",
    'Trabajás solo en el Gran Mendoza',
  ],
];

function patchNode(node) {
  const changes = [];
  let c = node.parameters.jsCode;
  if (!c.includes('function aflojarTildesConversacional(')) return changes;

  // La librería se reemplaza entera: correr el patch otra vez deja la última versión.
  const libRegion = /\/\* mvp-10: pulido final[\s\S]*?\nfunction aflojarTildesConversacional\(/;
  const libWanted = LIB + '\nfunction aflojarTildesConversacional(';
  if (!c.includes(MARK)) {
    c = c.replace('function aflojarTildesConversacional(', () => libWanted);
    changes.push('librería de pulido');
  } else {
    const cur = c.match(libRegion);
    if (cur && cur[0] !== libWanted) {
      c = c.replace(libRegion, () => libWanted);
      changes.push('librería de pulido (actualizada)');
    }
  }
  const afl = c.match(AFLOJAR_RE);
  if (!afl) throw new Error(`${node.name}: no encontré aflojarTildesConversacional`);
  if (afl[0] !== AFLOJAR_NEW) {
    c = c.replace(AFLOJAR_RE, () => AFLOJAR_NEW);
    changes.push('tildes: completar en vez de borrar');
  }

  if (c.includes('const lastHist = historialJson.length')) {
    const guardRegion = /\/\* mvp-10: no reenviar las mismas fichas[\s\S]*?const lastHist = historialJson\.length/;
    const guardWanted = GUARD + 'const lastHist = historialJson.length';
    if (!c.includes('/* mvp-10: no reenviar las mismas fichas')) {
      c = c.replace('const lastHist = historialJson.length', () => guardWanted);
      changes.push('no reenviar fichas + pulido');
    } else {
      const cur = c.match(guardRegion);
      if (cur && cur[0] !== guardWanted) {
        c = c.replace(guardRegion, () => guardWanted);
        changes.push('no reenviar fichas + pulido (actualizado)');
      }
    }
    const oldPush = "{ role: 'assistant', content: textoAsistente, ts: tsHist }";
    if (c.includes(oldPush)) {
      c = c.replace(oldPush, () =>
        "{ role: 'assistant', content: textoAsistente, ts: tsHist, ...(propiedadesMostrar.length ? { fichas: propiedadesMostrar.slice(0, 6) } : {}) }",
      );
      changes.push('historial guarda fichas');
    }
    const introSig = 'function armarIntroPropiedades(presu, variantIdx, curioso) {\n';
    const introAdd =
      '  /* mvp-10: intro del modelo si es buena */\n' +
      "  const _introPrev = (Array.isArray(historialJson) ? historialJson : []).filter((h) => /^(assistant|bot)$/i.test(String((h && h.role) || ''))).map((h) => String(h.content || '')).pop() || '';\n" +
      "  const _im = typeof introDelModelo === 'function' ? introDelModelo(respuestaCompleta, _introPrev) : '';\n" +
      '  if (_im) return _im;\n';
    if (c.includes(introSig) && !c.includes('/* mvp-10: intro del modelo si es buena */')) {
      c = c.replace(introSig, () => introSig + introAdd);
      changes.push('intro de la IA cuando es buena');
    }
    const u1 = 'if (!userYaEnHistorial) {\n  historialJson.push(';
    if (c.includes(u1)) {
      c = c.replace(u1, () => 'if (!userYaEnHistorial && !_turnoYaGuardado) {\n  historialJson.push(');
      changes.push('no guardar el mensaje del cliente dos veces');
    }
    const a1 = 'if (!skipReply && respuestaBot) {\n  const analisisPost';
    if (c.includes(a1)) {
      c = c.replace(a1, () => 'if (!skipReply && respuestaBot && !_turnoYaGuardado) {\n  const analisisPost');
      changes.push('no guardar la respuesta dos veces');
    }
    const r1 = "respuesta_bot: humanizeReply(respuestaBot || (propiedadesMostrar.length ? 'Mira estas' : 'Buenas, en que te ayudo?')),";
    if (c.includes(r1)) {
      c = c.replace(r1, () =>
        "respuesta_bot: pulirSalidaMatias(humanizeReply(respuestaBot || (propiedadesMostrar.length ? 'Mirá estas' : 'Contame qué estás buscando y te ayudo.')), { yaSePresento: _yaSePresento, textoUsuario: textoUsuario }),",
      );
      changes.push('respuesta final pulida');
    }
    const rOld = "{ yaSePresento: _yaSePresento }),\n      historial_json";
    if (c.includes(rOld)) {
      c = c.replace(rOld, () => "{ yaSePresento: _yaSePresento, textoUsuario: textoUsuario }),\n      historial_json");
      changes.push('respuesta final con aviso de zona');
    }
    if (c.includes('      mensaje_cierre: mensajeCierre,\n')) {
      c = c.replace('      mensaje_cierre: mensajeCierre,\n', () =>
        '      mensaje_cierre: pulirSalidaMatias(mensajeCierre, { yaSePresento: true }),\n',
      );
      changes.push('cierre pulido');
    }
    if (c.includes('      mensajes_extra: JSON.stringify(mensajesExtra),\n')) {
      c = c.replace('      mensajes_extra: JSON.stringify(mensajesExtra),\n', () =>
        '      mensajes_extra: JSON.stringify(mensajesExtra.map((x) => pulirSalidaMatias(x, { yaSePresento: true }))),\n',
      );
      changes.push('mensajes extra pulidos');
    }
  }

  for (const [from, to, done] of PROMPT_REPS) {
    if (c.includes(done)) continue;
    const has = typeof from === 'string' ? c.includes(from) : from.test(c);
    if (has) {
      c = c.replace(from, () => to);
      changes.push('prompt: ' + done);
    }
  }

  if (changes.length) node.parameters.jsCode = c;
  return changes;
}

async function load(key, idOrName) {
  if (/^[A-Za-z0-9]{16}$/.test(idOrName)) return (await request('GET', `/api/v1/workflows/${idOrName}`, key)).json;
  const list = await request('GET', '/api/v1/workflows?limit=250', key);
  const hit = list.json.data.find((w) => w.name === idOrName);
  if (!hit) throw new Error('No existe ' + idOrName);
  return (await request('GET', `/api/v1/workflows/${hit.id}`, key)).json;
}

async function save(key, wf) {
  const body = { name: wf.name, nodes: wf.nodes, connections: wf.connections, settings: { executionOrder: 'v1' } };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  const put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, body);
  const act = await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
  if (put.status >= 400) throw new Error(put.raw.slice(0, 400));
  if (act.status >= 400) throw new Error('No se pudo reactivar: ' + act.raw.slice(0, 200));
}

(async () => {
  loadEnv();
  const key = apiKey();
  for (const target of ['8JoSfkcn3pE1f0av', 'Bot Prueba Panel']) {
    const wf = await load(key, target);
    const all = [];
    for (const node of wf.nodes) {
      if (!node.parameters || typeof node.parameters.jsCode !== 'string') continue;
      const ch = patchNode(node);
      if (ch.length) all.push(`${node.name}: ${ch.join(', ')}`);
    }
    // El código nuevo tiene que compilar antes de subirlo.
    for (const node of wf.nodes) {
      if (typeof node.parameters?.jsCode !== 'string' || !node.parameters.jsCode.includes(MARK)) continue;
      try {
        new Function('$', '$input', '$json', '$getWorkflowStaticData', '$env', 'return async () => {' + node.parameters.jsCode + '\n}');
      } catch (e) {
        throw new Error(`${wf.name} · ${node.name}: el código no compila (${e.message})`);
      }
    }
    // Un solo envío por mensaje: lo manda Parsear Respuesta Base; la pasada del
    // clasificador (Parsear Respuesta) no vuelve a entrar a "IF Debe Responder TG".
    if (wf.id === '8JoSfkcn3pE1f0av') {
      const out = wf.connections['Parsear Respuesta']?.main?.[0];
      if (out && out.some((e) => e.node === 'IF Debe Responder TG')) {
        wf.connections['Parsear Respuesta'].main[0] = out.filter((e) => e.node !== 'IF Debe Responder TG');
        all.push('Conexión: Parsear Respuesta ya no reenvía la respuesta (un solo envío)');
      }
    }
    console.log(`${wf.name}:`);
    console.log(all.length ? '  ' + all.join('\n  ') : '  sin cambios');
    if (DEPLOY && all.length) await save(key, wf);
  }
  if (!DEPLOY) console.log('\nModo prueba. Para aplicar: node scripts/patch-mvp-10-pulido.js --deploy');
  else console.log('Listo.');
})().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(1);
});
