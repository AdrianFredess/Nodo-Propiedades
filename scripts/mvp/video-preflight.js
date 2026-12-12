#!/usr/bin/env node
'use strict';

/** Chequeos rápidos antes del video. Exit 0 = OK. */
const fs = require('fs');
const path = require('path');
const { ROOT, loadEnv, apiKey, request } = require('../lib/n8n-http-helper');

loadEnv();

const rows = [];
function ok(name, pass, detail) {
  rows.push({ name, pass: Boolean(pass), detail: String(detail || '') });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function hit(url, opt) {
  const r = await fetch(url, { ...opt, signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  return { status: r.status, text };
}

async function main() {
  // Stack
  for (const [name, url] of [
    ['n8n', 'http://127.0.0.1:5678/healthz'],
    ['ws-bridge', 'http://127.0.0.1:3099/health'],
    ['front', 'http://localhost:5173/'],
  ]) {
    try {
      const r = await hit(url);
      ok(name, r.status === 200, String(r.status));
    } catch (e) {
      ok(name, false, e.message);
    }
  }

  try {
    const j = await (await fetch('http://127.0.0.1:4040/api/tunnels', { signal: AbortSignal.timeout(5000) })).json();
    const urls = (j.tunnels || []).map((t) => t.public_url);
    ok('ngrok', urls.length > 0, urls.join(', ') || 'sin túneles');
  } catch (e) {
    ok('ngrok', false, e.message);
  }

  const tok = process.env.PANEL_API_TOKEN || '';
  try {
    const r = await hit('http://127.0.0.1:5678/webhook/panel-leads', {
      headers: { 'X-Panel-Token': tok, Accept: 'application/json' },
    });
    const j = JSON.parse(r.text);
    ok('PANEL-01', r.status === 200 && Array.isArray(j.leads), `leads=${j.leads?.length} props=${j.propiedades?.length}`);
    const ids = new Set((j.propiedades || []).map((p) => p.id));
    for (const id of ['MZA-031', 'MZA-032', 'MZA-033', 'MZA-034']) {
      ok(`stock ${id}`, ids.has(id), ids.has(id) ? 'ok' : 'FALTA en PANEL-01');
    }
  } catch (e) {
    ok('PANEL-01', false, e.message);
  }

  try {
    const r = await hit('http://127.0.0.1:3099/bot-config', { headers: { 'X-Panel-Token': tok } });
    const j = JSON.parse(r.text);
    const g = (j.config?.guias || []).find((x) => x.tipo === 'derivar');
    ok('bot-config', r.status === 200 && j.config?.asesor_nombre === 'Matías', j.config?.asesor_nombre);
    ok('bot-config derivar contraoferta', /contraoferta|oferta/i.test(String(g?.texto || '')), String(g?.texto || '').slice(0, 80));
  } catch (e) {
    ok('bot-config', false, e.message);
  }

  try {
    const r = await hit('http://127.0.0.1:3099/emit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'leads.refresh', payload: { source: 'preflight' } }),
    });
    const j = JSON.parse(r.text);
    ok('ws emit', r.status === 200 && j.ok, `sent=${j.sent}`);
  } catch (e) {
    ok('ws emit', false, e.message);
  }

  const key = apiKey();
  for (const id of ['8JoSfkcn3pE1f0av', 'ajLuK7DNMqnJdogw']) {
    const w = (await request('GET', `/api/v1/workflows/${id}`, key)).json;
    const dual = (w.connections['Parsear Respuesta']?.main?.[0] || []).some(
      (e) => e.node === 'IF Debe Responder TG',
    );
    ok(`${w.name} un solo envío`, !dual && w.active, w.active ? (dual ? 'DUPLICA' : 'OK') : 'APAGADO');
  }

  ok('OWNER_TELEGRAM_CHAT_ID', Boolean(String(process.env.OWNER_TELEGRAM_CHAT_ID || '').trim()), 'seteado');
  ok('DEMO_CHAT_IDS', Boolean(String(process.env.DEMO_CHAT_IDS || '').trim()), 'seteado');

  const tg = process.env.TELEGRAM_BOT_TOKEN;
  if (tg) {
    const info = await (await fetch(`https://api.telegram.org/bot${tg}/getWebhookInfo`)).json();
    const url = info.result?.url || '';
    ok(
      'Telegram webhook',
      info.ok && /ngrok/.test(url) && !info.result?.last_error_message,
      JSON.stringify({
        url: url.slice(0, 60),
        pending: info.result?.pending_update_count,
        err: info.result?.last_error_message || null,
      }),
    );
  } else {
    ok('Telegram webhook', false, 'sin TELEGRAM_BOT_TOKEN');
  }

  // Clasificador: regla de contraoferta (derivación C) presente en el snippet
  try {
    const src = fs.readFileSync(path.join(ROOT, 'scripts/snippets/intent-classifier.js'), 'utf8');
    const tiene = src.includes('contraoferta') && src.includes("categoria: 'C'");
    ok('clasificador regla contraoferta', tiene, tiene ? 'derivación C' : 'falta en snippet');
  } catch (e) {
    ok('clasificador regla contraoferta', false, e.message);
  }

  const failed = rows.filter((r) => !r.pass);
  const out = path.join(ROOT, 'docs', 'ops', 'eval', `video-preflight-${new Date().toISOString().slice(0, 10)}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ at: new Date().toISOString(), rows }, null, 2));
  console.log(`\n${rows.length - failed.length}/${rows.length} OK · ${out}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error('ERROR', e.message);
  process.exit(2);
});
