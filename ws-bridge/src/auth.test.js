import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  almacenMemoria,
  asegurarSecreto,
  claveCorrecta,
  crearAlmacen,
  crearLimite,
  crearSesion,
  guardarEnEnv,
  hashearClave,
  intentarLogin,
  leerCredenciales,
  leerSesion,
  pedirCuenta,
  resolverCuenta,
  verCuenta,
  SESION_MS,
} from './auth.js';

const dueno = { email: 'ventas@nodo.com', hash: hashearClave('una clave larga'), secreto: 'secreto-de-prueba' };

test('la clave se guarda con scrypt y se verifica', () => {
  assert.match(dueno.hash, /^scrypt\$/);
  assert.ok(claveCorrecta('una clave larga', dueno.hash));
  assert.ok(!claveCorrecta('otra', dueno.hash));
  assert.ok(!claveCorrecta('una clave larga', 'texto plano'));
});

test('login del dueño (.env): bien, mal y sin secreto', () => {
  const lim = crearLimite();
  const [s1, b1] = intentarLogin({ email: 'VENTAS@nodo.com ', clave: 'una clave larga', ip: '1' }, dueno, lim);
  assert.strictEqual(s1, 200);
  assert.deepStrictEqual(leerSesion(b1.token, dueno), { email: 'ventas@nodo.com' });
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'mal', ip: '1' }, dueno, lim)[0], 401);
  assert.strictEqual(intentarLogin({ email: 'x', clave: 'y', ip: '1' }, { email: '', hash: '', secreto: '' }, lim)[0], 503);
});

test('después de 8 fallos, frena esa IP', () => {
  const lim = crearLimite({ max: 8 });
  for (let i = 0; i < 8; i++) intentarLogin({ email: 'ventas@nodo.com', clave: 'mal', ip: '9' }, dueno, lim);
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'una clave larga', ip: '9' }, dueno, lim)[0], 429);
  assert.strictEqual(intentarLogin({ email: 'ventas@nodo.com', clave: 'una clave larga', ip: '10' }, dueno, lim)[0], 200);
});

test('la sesión vence y no se puede falsificar', () => {
  const t = crearSesion(dueno.email, dueno.secreto, 1000);
  assert.ok(leerSesion(t, dueno, almacenMemoria(), 2000));
  assert.strictEqual(leerSesion(t, dueno, almacenMemoria(), 1000 + SESION_MS + 1), null);
  const [datos] = t.split('.');
  assert.strictEqual(leerSesion(`${datos}.firmaFalsa`, dueno, almacenMemoria(), 2000), null);
  assert.strictEqual(leerSesion(t, { ...dueno, secreto: 'otro' }, almacenMemoria(), 2000), null);
});

test('pedir cuenta → pendiente → no entra → aprobada → entra', () => {
  const alm = almacenMemoria();
  const lim = crearLimite();
  const [s, b, token] = pedirCuenta({ email: 'Lucia@Inmo.com', clave: 'clave de lucia', nombre: 'Lucía', ip: '5' }, dueno, alm, crearLimite());
  assert.strictEqual(s, 202);
  assert.strictEqual(b.estado, 'pendiente');
  assert.ok(token && !JSON.stringify(alm.leer()).includes(token), 'el token no se guarda tal cual');
  assert.ok(!JSON.stringify(alm.leer()).includes('clave de lucia'), 'la contraseña no se guarda');
  assert.strictEqual(intentarLogin({ email: 'lucia@inmo.com', clave: 'clave de lucia', ip: '5' }, dueno, lim, alm)[1].error, 'pendiente');
  assert.strictEqual(intentarLogin({ email: 'lucia@inmo.com', clave: 'otra cosa', ip: '5' }, dueno, lim, alm)[1].error, 'credenciales');
  const r = resolverCuenta(token, 'aprobar', alm);
  assert.deepStrictEqual(r, { ok: true, accion: 'aprobada', email: 'lucia@inmo.com', nombre: 'Lucía' });
  const [s2, b2] = intentarLogin({ email: 'lucia@inmo.com', clave: 'clave de lucia', ip: '6' }, dueno, crearLimite(), alm);
  assert.strictEqual(s2, 200);
  assert.deepStrictEqual(leerSesion(b2.token, dueno, alm), { email: 'lucia@inmo.com' });
  assert.strictEqual(resolverCuenta(token, 'aprobar', alm).error, 'ya_resuelta', 'el link sirve una sola vez');
  assert.strictEqual(resolverCuenta('otro-token', 'aprobar', alm).error, 'link_invalido');
  assert.strictEqual(pedirCuenta({ email: 'lucia@inmo.com', clave: 'otra clave larga', ip: '7' }, dueno, alm, crearLimite())[1].error, 'ya_existe');
});

test('rechazada o vencida no entra; datos inválidos no se guardan', () => {
  const alm = almacenMemoria();
  const [, , t1] = pedirCuenta({ email: 'a@b.com', clave: 'una clave larga', ip: '1' }, dueno, alm, crearLimite());
  assert.strictEqual(resolverCuenta(t1, 'rechazar', alm).accion, 'rechazada');
  assert.strictEqual(intentarLogin({ email: 'a@b.com', clave: 'una clave larga', ip: '1' }, dueno, crearLimite(), alm)[0], 401);
  const [, , t2] = pedirCuenta({ email: 'c@d.com', clave: 'una clave larga', ip: '1' }, dueno, alm, crearLimite(), 0);
  assert.strictEqual(resolverCuenta(t2, 'aprobar', alm, 49 * 3600 * 1000).error, 'vencido');
  assert.strictEqual(pedirCuenta({ email: 'mal', clave: 'una clave larga', ip: '1' }, dueno, alm, crearLimite())[1].error, 'email_invalido');
  assert.strictEqual(pedirCuenta({ email: 'e@f.com', clave: 'corta', ip: '1' }, dueno, alm, crearLimite())[1].error, 'clave_corta');
  assert.strictEqual(pedirCuenta({ email: 'ventas@nodo.com', clave: 'una clave larga', ip: '1' }, dueno, alm, crearLimite())[1].error, 'ya_existe');
});

test('frena pedidos de cuenta en serie', () => {
  const lim = crearLimite({ max: 2 });
  const alm = almacenMemoria();
  pedirCuenta({ email: 'a1@b.com', clave: 'una clave larga', ip: '3' }, dueno, alm, lim);
  pedirCuenta({ email: 'a2@b.com', clave: 'una clave larga', ip: '3' }, dueno, alm, lim);
  assert.strictEqual(pedirCuenta({ email: 'a3@b.com', clave: 'una clave larga', ip: '3' }, dueno, alm, lim)[0], 429);
});

test('archivos: .env, secreto y almacén de cuentas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'np-auth-'));
  const env = join(dir, '.env');
  writeFileSync(env, 'A=1\r\nPANEL_LOGIN_EMAIL=Viejo@x.com\r\n');
  guardarEnEnv({ PANEL_LOGIN_HASH: 'h' }, env);
  assert.strictEqual(readFileSync(env, 'utf8'), 'A=1\r\nPANEL_LOGIN_EMAIL=Viejo@x.com\r\nPANEL_LOGIN_HASH=h\r\n');
  const s = asegurarSecreto(env);
  assert.ok(s.length > 20);
  assert.strictEqual(asegurarSecreto(env), s, 'no lo cambia si ya existe');
  assert.deepStrictEqual(leerCredenciales(env, {}), { email: 'viejo@x.com', hash: 'h', secreto: s });
  const alm = crearAlmacen(join(dir, '.panel-cuentas.json'));
  assert.deepStrictEqual(alm.leer(), []);
  alm.guardar([{ email: 'a@b.com', estado: 'pendiente' }]);
  assert.deepStrictEqual(alm.leer(), [{ email: 'a@b.com', estado: 'pendiente' }]);
});

test('abrir el link no aprueba: solo muestra el pedido', () => {
  const alm = almacenMemoria();
  const [, , token] = pedirCuenta({ email: 'b@x.com', clave: 'una clave larga', nombre: 'B', ip: '9' }, dueno, alm, crearLimite());
  const v = verCuenta(token, alm);
  assert.ok(v.ok && v.pendiente);
  assert.strictEqual(v.email, 'b@x.com');
  assert.strictEqual(alm.leer()[0].estado, 'pendiente');
});
