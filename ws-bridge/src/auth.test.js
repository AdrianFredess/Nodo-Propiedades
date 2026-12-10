import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { claveCorrecta, crearLimite, crearSesion, hashearClave, intentarLogin, leerCredenciales, leerSesion, SESION_MS } from './auth.js';

const cred = { email: 'ventas@nodo.com', hash: hashearClave('una clave larga'), secreto: 'secreto-de-prueba' };

test('la clave se guarda con scrypt y se verifica', () => {
  assert.match(cred.hash, /^scrypt\$/);
  assert.ok(claveCorrecta('una clave larga', cred.hash));
  assert.ok(!claveCorrecta('otra', cred.hash));
  assert.ok(!claveCorrecta('una clave larga', 'texto plano'));
});

test('login bien, mal y sin configurar', () => {
  const lim = crearLimite();
  const [s1, b1] = intentarLogin({ email: 'VENTAS@nodo.com ', clave: 'una clave larga', ip: '1' }, cred, lim);
  assert.strictEqual(s1, 200);
  assert.deepStrictEqual(leerSesion(b1.token, cred), { email: 'ventas@nodo.com' });
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'mal', ip: '1' }, cred, lim)[0], 401);
  assert.strictEqual(intentarLogin({ email: 'x', clave: 'y', ip: '1' }, { email: '', hash: '', secreto: '' }, lim)[0], 503);
});

test('después de 8 fallos, frena esa IP', () => {
  const lim = crearLimite({ max: 8 });
  for (let i = 0; i < 8; i++) intentarLogin({ email: 'ventas@nodo.com', clave: 'mal', ip: '9' }, cred, lim);
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'una clave larga', ip: '9' }, cred, lim)[0], 429);
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'una clave larga', ip: '10' }, cred, lim)[0], 200);
});

test('la sesión vence, no se puede falsificar y muere si cambia la cuenta', () => {
  const t = crearSesion(cred.email, cred.secreto, 1000);
  assert.ok(leerSesion(t, cred, 2000));
  assert.strictEqual(leerSesion(t, cred, 1000 + SESION_MS + 1), null);
  const [datos] = t.split('.');
  assert.strictEqual(leerSesion(`${datos}.firmaFalsa`, cred, 2000), null);
  assert.strictEqual(leerSesion(t, { ...cred, secreto: 'otro' }, 2000), null);
  assert.strictEqual(leerSesion(t, { ...cred, email: 'otra@nodo.com' }, 2000), null);
});

test('lee las credenciales del .env', () => {
  const dir = mkdtempSync(join(tmpdir(), 'np-auth-'));
  const f = join(dir, '.env');
  writeFileSync(f, 'OTRA=1\r\nPANEL_LOGIN_EMAIL=Ventas@Nodo.com\r\nPANEL_LOGIN_HASH=scrypt$a$b\r\nPANEL_SESSION_SECRET="xyz"\r\n');
  assert.deepStrictEqual(leerCredenciales(f, {}), { email: 'ventas@nodo.com', hash: 'scrypt$a$b', secreto: 'xyz' });
  assert.deepStrictEqual(leerCredenciales(join(dir, 'no-existe'), {}), { email: '', hash: '', secreto: '' });
});
