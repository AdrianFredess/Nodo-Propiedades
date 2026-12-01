#!/usr/bin/env node
'use strict';

/**
 * MVP · Fase 14: la invitación a visitar suena a persona.
 *
 * Antes: "Dale, coordinamos. Link: https://… El asesor te confirma el día por acá".
 * Ahora: "Dale, buenísimo. Elegí el horario que te quede mejor (fijate los del sábado):
 *         https://…  Adrián te confirma por acá."
 * Usa el nombre del vendedor de la configuración y el día que nombró el cliente.
 *
 * Uso: node scripts/patch-mvp-14-visita.js [--deploy]   (idempotente)
 */
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const DEPLOY = process.argv.includes('--deploy');
const PROD_ID = '8JoSfkcn3pE1f0av';

const VEND =
  "(function () { try { const _c = JSON.parse(promptData.bot_config_json || '{}'); return String(_c.vendedor_nombre || 'Adrián').replace(/^Adrian$/, 'Adrián'); } catch (eV) { return 'Adrián'; } })()";
const DIA =
  "(function () { const _m = String(textoUsuario || '').toLowerCase().match(/\\b(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|ma[ñn]ana)\\b/); if (!_m) return ''; const _d = _m[1].normalize('NFD').replace(/[\\u0300-\\u036f]/g, ''); const _n = { miercoles: 'miércoles', sabado: 'sábado', manana: 'mañana' }[_d] || _d; return _n === 'mañana' ? ' (fijate los de mañana)' : ' (fijate los del ' + _n + ')'; })()";

const REEMPLAZOS = [
  {
    nombre: 'quién recibe en la visita',
    viejo:
      "  respuestaBot =\n    'Te recibe el agente de Nodo Propiedades en el inmueble. Si queres agendamos: te paso el link y el asesor te confirma el dia.';\n  mensajesExtra = citaLinkParse ? ['Link agenda: ' + citaLinkParse] : [];\n",
    nuevo:
      '  respuestaBot = // mvp-14\n' +
      "    'Te recibe ' + " + VEND + " + ' en la propiedad.' +\n" +
      "    (citaLinkParse ? ' Si querés, elegí el día y horario que te quede cómodo acá: ' + citaLinkParse : ' Si querés, coordinamos día y horario.');\n" +
      '  mensajesExtra = [];\n',
  },
  {
    nombre: 'link de visita',
    viejo:
      "  const linkBit = citaLinkParse\n    ? ' Link: ' + citaLinkParse\n    : ' Te mando el link de agenda.';\n  respuestaBot =\n    'Dale, coordinamos.' +\n    linkBit +\n    ' El asesor te confirma el dia por aca.';\n",
    nuevo:
      '  const _vend = ' + VEND + '; // mvp-14\n' +
      '  const _dia = ' + DIA + ';\n' +
      '  respuestaBot = citaLinkParse\n' +
      "    ? 'Dale, buenísimo. Elegí el horario que te quede mejor' + _dia + ': ' + citaLinkParse + '\\n\\n' + _vend + ' te confirma por acá.'\n" +
      "    : 'Dale, buenísimo. Decime qué día y horario te queda mejor y ' + _vend + ' te confirma por acá.';\n",
  },
  {
    nombre: 'confirmación',
    viejo: "    'Dale, listo. El asesor te confirma por aca el horario. Cualquier duda escribi y te atiende el.';\n",
    nuevo: "    'Listo, ' + " + VEND + " + ' te confirma el horario por acá. Cualquier duda escribime.'; // mvp-14\n",
  },
];

function patch(wf) {
  const ch = [];
  for (const n of wf.nodes) {
    if (!/^Parsear Respuesta( Base)?$/.test(n.name) || typeof n.parameters?.jsCode !== 'string') continue;
    let c = n.parameters.jsCode;
    for (const r of REEMPLAZOS) {
      if (c.includes(r.viejo)) {
        c = c.replace(r.viejo, () => r.nuevo);
        ch.push(`${n.name}: ${r.nombre}`);
      }
    }
    n.parameters.jsCode = c;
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
      const ch = patch(wf);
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
    console.log(DEPLOY ? 'Listo.' : '\nModo prueba. Para aplicar: node scripts/patch-mvp-14-visita.js --deploy');
  })().catch((e) => {
    console.error('ERROR', e.message);
    process.exit(1);
  });
}

module.exports = { patch, VEND, DIA };
