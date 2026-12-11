#!/usr/bin/env node
'use strict';

/**
 * pnpm panel:usuario — cambia el email o la contraseña del panel (por si te la olvidás).
 * La cuenta se crea la primera vez desde la pantalla "Crear cuenta" del panel.
 *
 * Pide los datos en la terminal (la contraseña no se ve al escribirla) y los guarda en el
 * .env de la raíz: PANEL_LOGIN_EMAIL, PANEL_LOGIN_HASH (scrypt, nunca la contraseña) y un
 * PANEL_SESSION_SECRET nuevo, así que las sesiones abiertas se cierran. No hace falta
 * reiniciar nada: el ws-bridge lo lee en cada intento.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const ENV = path.join(__dirname, '..', '.env');

function preguntar(texto, oculto) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      rl._writeToOutput = (s) => {
        if (s.includes(texto)) rl.output.write(s);
        else if (s === '\r\n' || s === '\n') rl.output.write(s);
        else rl.output.write('*'.repeat(s.length));
      };
    }
    rl.question(texto, (r) => {
      rl.close();
      resolve(String(r || '').trim());
    });
  });
}

function guardar(valores) {
  let txt = fs.existsSync(ENV) ? fs.readFileSync(ENV, 'utf8') : '';
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  for (const [k, v] of Object.entries(valores)) {
    const re = new RegExp(`^${k}=.*$`, 'm');
    if (re.test(txt)) txt = txt.replace(re, () => `${k}=${v}`);
    else txt += (txt && !txt.endsWith('\n') ? eol : '') + `${k}=${v}${eol}`;
  }
  fs.writeFileSync(ENV, txt);
}

(async () => {
  const { hashearClave } = await import('../ws-bridge/src/auth.js');
  const email = (await preguntar('Email para entrar al panel: ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Ese email no parece válido.');
  const clave = await preguntar('Contraseña (mínimo 10 caracteres): ', true);
  if (clave.length < 10) throw new Error('La contraseña tiene que tener al menos 10 caracteres.');
  if ((await preguntar('Repetí la contraseña: ', true)) !== clave) throw new Error('Las contraseñas no coinciden.');
  guardar({
    PANEL_LOGIN_EMAIL: email,
    PANEL_LOGIN_HASH: hashearClave(clave),
    PANEL_SESSION_SECRET: crypto.randomBytes(32).toString('base64url'),
  });
  console.log(`Listo. Ya podés entrar al panel con ${email}. Las sesiones abiertas se cerraron.`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
