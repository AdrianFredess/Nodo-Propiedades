#!/usr/bin/env node
'use strict';

/**
 * pnpm wa:conectar — vincula un WhatsApp a Matías con Evolution API (sin la API de Meta).
 *
 * 1. Pide los números que pueden escribirle a Matías (los del video). A cualquier otro
 *    número Matías no le contesta: así no le responde a tus contactos.
 *    Para cambiarlos después: pnpm wa:conectar -- --numeros
 * 2. Pasa a n8n la dirección y la clave de Evolution (.env.evolution → .env) y, si cambió
 *    algo, reinicia el contenedor de n8n.
 * 3. Crea la instancia en Evolution, le pone el webhook y abre una página con el QR.
 *    En el celular de "la inmobiliaria": WhatsApp → Dispositivos vinculados → Vincular.
 *
 *    Si el celular no lee el QR: pnpm wa:conectar -- --codigo 2615551234 (el número del celular
 *    que se vincula) y en WhatsApp → Vincular con el número de teléfono, escribís el código.
 *
 * No es la API oficial: usalo con un número de prueba o con pocos mensajes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const readline = require('readline');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ENV = path.join(ROOT, '.env');
const ENV_EVO = path.join(ROOT, '.env.evolution');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function leer(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const l of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^"|"$/g, '');
  }
  return out;
}

function escribir(valores) {
  let txt = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  let cambio = false;
  for (const [k, v] of Object.entries(valores)) {
    const re = new RegExp(`^${k}=(.*)$`, 'm');
    const m = txt.match(re);
    if (m && m[1] === v) continue;
    cambio = true;
    if (m) txt = txt.replace(re, () => `${k}=${v}`);
    else txt += (txt && !txt.endsWith('\n') ? eol : '') + `${k}=${v}${eol}`;
  }
  if (cambio) fs.writeFileSync(ENV, txt);
  return cambio;
}

function preguntar(texto) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(texto, (r) => {
      rl.close();
      resolve(String(r || '').trim());
    });
  });
}

/** "261 555-1234, +54 9 261 4444444" → "5492615551234,5492614444444" */
function normalizarNumeros(txt) {
  return String(txt || '')
    .split(/[,;\n]+/)
    .map((x) => x.replace(/\D/g, ''))
    .filter((x) => x.length >= 8)
    .map((x) => (x.startsWith('549') ? x : x.startsWith('54') ? '549' + x.slice(2) : x.startsWith('0') ? '549' + x.slice(1) : '549' + x))
    .join(',');
}

async function evo(base, key, method, ruta, body) {
  const r = await fetch(base + ruta, {
    method,
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
}

function paginaQr(file, base64, estado) {
  const img = base64 ? `<img src="${base64}" alt="Código QR para vincular WhatsApp" width="320" height="320">` : '';
  fs.writeFileSync(
    file,
    `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>Vincular WhatsApp · Nodo Propiedades</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4f2ec;font-family:Segoe UI,Arial,sans-serif;color:#1b211e}
main{background:#fbfaf7;border:1px solid #e3e0d7;border-radius:16px;padding:32px;max-width:420px;text-align:center}
h1{font-family:Georgia,serif;color:#0b2b24;font-size:24px;margin:0 0 8px}p{color:#4a524d;line-height:1.5}ol{text-align:left;color:#4a524d;line-height:1.6}</style></head>
<body><main><h1>${estado === 'open' ? 'WhatsApp vinculado' : 'Vinculá el WhatsApp de la inmobiliaria'}</h1>
${estado === 'open' ? '<p>Listo. Ya podés cerrar esta página: Matías contesta por WhatsApp a los números permitidos.</p>' : `${img}<ol><li>En el celular, abrí WhatsApp.</li><li>Tocá <b>Dispositivos vinculados</b> → <b>Vincular un dispositivo</b>.</li><li>Escaneá este código. Se renueva solo cada unos segundos.</li></ol>`}
</main></body></html>`,
  );
}

async function main() {
  const evoEnv = leer(ENV_EVO);
  const key = evoEnv.EVOLUTION_API_KEY;
  const base = (evoEnv.EVOLUTION_SERVER_URL || 'http://localhost:8080').replace(/\/$/, '');
  const inst = evoEnv.EVOLUTION_INSTANCE_NAME || 'nodo-propiedades';
  const webhook = evoEnv.EVOLUTION_WEBHOOK_URL || 'http://host.docker.internal:5678/webhook/evolution-whatsapp';
  if (!key) throw new Error('Falta EVOLUTION_API_KEY en .env.evolution');

  const actual = leer(ENV);
  let numeros = actual.WA_DEMO_PERMITIDOS || '';
  if (!numeros || process.argv.includes('--numeros')) {
    numeros = normalizarNumeros(
      await preguntar('Números que pueden escribirle a Matías por WhatsApp (los del video), separados por coma: '),
    );
    if (!numeros) throw new Error('Necesito al menos un número. Ejemplo: 2615551234');
  }
  const cambio = escribir({
    EVOLUTION_API_URL: 'http://host.docker.internal:8080',
    EVOLUTION_API_KEY: key,
    EVOLUTION_INSTANCE: inst,
    WA_DEMO_PERMITIDOS: numeros,
  });
  console.log(`Números permitidos: ${numeros.split(',').join(', ')}`);

  if (cambio) {
    console.log('Reiniciando n8n para que tome la configuración (1 o 2 minutos)…');
    const r = spawnSync('docker', ['compose', 'up', '-d'], { cwd: ROOT, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) throw new Error('docker compose up -d falló');
    for (let i = 0; i < 90; i++) {
      const ok = await fetch('http://127.0.0.1:5678/healthz').then((x) => x.ok).catch(() => false);
      if (ok) break;
      await sleep(2000);
    }
  }

  const estado = async () => (await evo(base, key, 'GET', `/instance/connectionState/${inst}`)).json?.instance?.state;
  const lista = await evo(base, key, 'GET', `/instance/fetchInstances?instanceName=${encodeURIComponent(inst)}`);
  const existe = Array.isArray(lista.json) && lista.json.some((x) => (x.name || x.instance?.instanceName) === inst);
  if (existe && (await estado()) === 'open') {
    console.log('WhatsApp ya estaba vinculado. Listo.');
    return;
  }
  if (existe) {
    // Una instancia que quedó esperando junta intentos de QR y Evolution corta al llegar al
    // tope (QRCODE_LIMIT). Se borra y se crea de nuevo: arranca limpia.
    await evo(base, key, 'DELETE', `/instance/logout/${inst}`).catch(() => null);
    await evo(base, key, 'DELETE', `/instance/delete/${inst}`);
    await sleep(1500);
  }
  const c = await evo(base, key, 'POST', '/instance/create', { instanceName: inst, integration: 'WHATSAPP-BAILEYS', qrcode: true });
  if (c.status >= 400) throw new Error('Evolution no creó la instancia: ' + JSON.stringify(c.json).slice(0, 300));
  await evo(base, key, 'POST', `/webhook/set/${inst}`, {
    webhook: { enabled: true, url: webhook, byEvents: false, base64: false, events: ['MESSAGES_UPSERT', 'CONNECTION_UPDATE'] },
  });
  await evo(base, key, 'POST', `/settings/set/${inst}`, {
    rejectCall: false,
    groupsIgnore: true,
    alwaysOnline: false,
    readMessages: true,
    readStatus: false,
    syncFullHistory: false,
  });

  const file = path.join(os.tmpdir(), 'nodo-whatsapp-qr.html');
  const iCodigo = process.argv.indexOf('--codigo');
  if (iCodigo > 0) {
    const numero = normalizarNumeros(process.argv[iCodigo + 1] || '');
    if (!numero || numero.includes(',')) throw new Error('Pasá un solo número: pnpm wa:conectar -- --codigo 2615551234');
    const q = await evo(base, key, 'GET', `/instance/connect/${inst}?number=${numero}`);
    const codigo = q.json?.pairingCode;
    if (!codigo) throw new Error('Evolution no devolvió el código: ' + JSON.stringify(q.json).slice(0, 200));
    console.log(`\nCódigo para vincular: ${codigo}\n`);
    console.log('En el celular: WhatsApp → Dispositivos vinculados → Vincular un dispositivo →');
    console.log('"Vincular con el número de teléfono" y escribí el código. Tenés unos minutos.');
    const finCodigo = Date.now() + 4 * 60 * 1000;
    while (Date.now() < finCodigo) {
      if ((await estado()) === 'open') {
        console.log('WhatsApp vinculado. Matías ya contesta a los números permitidos.');
        return;
      }
      await sleep(3000);
    }
    throw new Error('No se vinculó en 4 minutos. Volvé a correr el comando para pedir otro código.');
  }
  let abierto = false;
  const fin = Date.now() + 4 * 60 * 1000;
  let ultimoQr = 0;
  while (Date.now() < fin) {
    if (Date.now() - ultimoQr > 20000) {
      const q = await evo(base, key, 'GET', `/instance/connect/${inst}`);
      paginaQr(file, q.json?.base64 || '', 'qr');
      ultimoQr = Date.now();
      if (!abierto) {
        spawnSync(process.platform === 'win32' ? 'cmd' : 'xdg-open', process.platform === 'win32' ? ['/c', 'start', '', file] : [file]);
        console.log('Abrí la página con el QR. Escanealo desde WhatsApp → Dispositivos vinculados.');
        abierto = true;
      }
    }
    if ((await estado()) === 'open') {
      paginaQr(file, '', 'open');
      console.log('WhatsApp vinculado. Matías ya contesta a los números permitidos.');
      return;
    }
    await sleep(3000);
  }
  throw new Error('No se vinculó en 4 minutos. Volvé a correr pnpm wa:conectar.');
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}

module.exports = { normalizarNumeros };
