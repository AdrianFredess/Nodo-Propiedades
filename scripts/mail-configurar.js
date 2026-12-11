#!/usr/bin/env node
'use strict';

/**
 * pnpm mail:configurar — conecta tu Gmail para los avisos por mail (NOTIF-01 Mails).
 *
 * Usa una "contraseña de aplicación" de Google (16 letras), no tu contraseña de Gmail:
 *   https://myaccount.google.com/apppasswords  (pide tener la verificación en 2 pasos).
 * La contraseña se escribe acá, sin que se vea, y va directo a las credenciales de n8n
 * (cifradas). No queda en ningún archivo. Al final manda un mail de prueba.
 */
const readline = require('readline');
const { loadEnv, apiKey, request } = require('./lib/n8n-http-helper');

const NOMBRE_CRED = 'Gmail avisos (SMTP)';

function preguntar(texto, oculto) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      rl._writeToOutput = (s) => {
        if (s.includes(texto) || s === '\r\n' || s === '\n') rl.output.write(s);
        else rl.output.write('*'.repeat(s.length));
      };
    }
    rl.question(texto, (r) => {
      rl.close();
      resolve(String(r || '').trim());
    });
  });
}

async function main() {
  loadEnv();
  const key = apiKey();
  const list = (await request('GET', '/api/v1/workflows?limit=250', key)).json.data;
  const ref = list.find((w) => w.name === 'NOTIF-01 Mails');
  if (!ref) throw new Error('Falta NOTIF-01 Mails: corré primero node scripts/patch-mvp-24-mails.js --deploy');

  // Sin preguntar (para automatizar): MAIL_CONFIG_EMAIL y MAIL_CONFIG_CLAVE en el entorno del proceso.
  const email = (process.env.MAIL_CONFIG_EMAIL || (await preguntar('Tu Gmail (desde y hacia donde van los avisos): '))).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Ese mail no parece válido.');
  const clave = (process.env.MAIL_CONFIG_CLAVE || (await preguntar('Contraseña de aplicación de Google (16 letras): ', true))).replace(/\s+/g, '');
  if (clave.length < 16) throw new Error('La contraseña de aplicación tiene 16 letras. Creala en https://myaccount.google.com/apppasswords');

  const cred = await request('POST', '/api/v1/credentials', key, {
    name: NOMBRE_CRED,
    type: 'smtp',
    data: { user: email, password: clave, host: 'smtp.gmail.com', port: 465, secure: true, hostName: '' },
  });
  if (cred.status >= 400) throw new Error('n8n no aceptó la credencial: ' + cred.raw.slice(0, 300));

  const wf = (await request('GET', `/api/v1/workflows/${ref.id}`, key)).json;
  const armar = wf.nodes.find((n) => n.name === 'Armar Mail');
  armar.parameters.jsCode = armar.parameters.jsCode.replace(/^const DESTINO = "[^"]*";/, `const DESTINO = ${JSON.stringify(email)};`);
  const enviar = wf.nodes.find((n) => n.name === 'Enviar Mail');
  const viejo = enviar.credentials?.smtp?.id;
  enviar.credentials = { smtp: { id: cred.json.id, name: NOMBRE_CRED } };
  await request('POST', `/api/v1/workflows/${wf.id}/deactivate`, key);
  const put = await request('PUT', `/api/v1/workflows/${wf.id}`, key, {
    name: wf.name,
    nodes: wf.nodes,
    connections: wf.connections,
    settings: { executionOrder: 'v1', saveDataSuccessExecution: 'all', saveDataErrorExecution: 'all' },
  });
  await request('POST', `/api/v1/workflows/${wf.id}/activate`, key);
  if (put.status >= 400) throw new Error(put.raw.slice(0, 300));
  if (viejo && viejo !== cred.json.id) await request('DELETE', `/api/v1/credentials/${viejo}`, key);

  const base = (process.env.N8N_LOCAL_URL || 'http://127.0.0.1:5678').replace(/\/$/, '');
  await fetch(`${base}/webhook/notif-mail`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Panel-Token': process.env.PANEL_API_TOKEN || '' },
    body: JSON.stringify({ tipo: 'prueba' }),
  });
  await new Promise((r) => setTimeout(r, 6000));
  const ex = (await request('GET', `/api/v1/executions?workflowId=${wf.id}&limit=1&includeData=true`, key)).json.data[0];
  const envio = ex?.data?.resultData?.runData?.['Enviar Mail']?.[0];
  const error = envio?.error?.message || envio?.data?.main?.[0]?.[0]?.json?.error;
  if (!envio) console.log('Guardado. No se pudo confirmar el mail de prueba: revisá NOTIF-01 en n8n.');
  else if (error) console.log('Guardado, pero Gmail rechazó el envío: ' + (typeof error === 'string' ? error : JSON.stringify(error)).slice(0, 200));
  else console.log(`Listo: te mandé un mail de prueba a ${email}. Revisá la bandeja (y Spam la primera vez).`);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
