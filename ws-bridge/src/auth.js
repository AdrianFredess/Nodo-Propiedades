/**
 * Cuentas del panel.
 *
 * - Cualquiera puede pedir una cuenta desde "Crear cuenta" (email + contraseña). Queda
 *   pendiente y al dueño le llega un mail (NOTIF-01) con "Aprobar" y "Rechazar".
 * - Solo las cuentas aprobadas entran. Al aprobar, a la persona le llega un mail.
 * - Las cuentas viven en .panel-cuentas.json en la raíz del repo (fuera de git): email, hash
 *   scrypt de la contraseña (nunca la contraseña), estado y el hash del link de aprobación.
 * - La cuenta del .env (PANEL_LOGIN_EMAIL/HASH, la de `pnpm panel:usuario`) sigue valiendo:
 *   es la del dueño y sirve para recuperar el acceso.
 * - La sesión es un token firmado (HMAC-SHA256, PANEL_SESSION_SECRET) que vence a los 7 días.
 */
import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV_PATH = resolve(RAIZ, '.env');
const CUENTAS_PATH = resolve(RAIZ, '.panel-cuentas.json');
export const SESION_MS = 7 * 24 * 60 * 60 * 1000;
export const APROBACION_MS = 48 * 60 * 60 * 1000;

/* ---------- .env ---------- */

export function leerEnv(path = ENV_PATH) {
  const out = {};
  try {
    for (const linea of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = linea.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^"|"$/g, '');
    }
  } catch {
    /* sin .env */
  }
  return out;
}

/** Solo las claves del login (el entorno del proceso las pisa). */
export function leerCredenciales(path = ENV_PATH, env = process.env) {
  const f = leerEnv(path);
  const v = (k) => String(env[k] || f[k] || '').trim();
  return { email: v('PANEL_LOGIN_EMAIL').toLowerCase(), hash: v('PANEL_LOGIN_HASH'), secreto: v('PANEL_SESSION_SECRET') };
}

/** Escribe (o reemplaza) claves en el .env, respetando el fin de línea del archivo. */
export function guardarEnEnv(valores, path = ENV_PATH) {
  let txt = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  for (const [k, v] of Object.entries(valores)) {
    const re = new RegExp(`^${k}=.*$`, 'm');
    if (re.test(txt)) txt = txt.replace(re, () => `${k}=${v}`);
    else txt += (txt && !txt.endsWith('\n') ? eol : '') + `${k}=${v}${eol}`;
  }
  writeFileSync(path, txt);
}

/** El secreto de las sesiones: si no existe, se crea una vez. */
export function asegurarSecreto(path = ENV_PATH) {
  const cred = leerCredenciales(path, {});
  if (cred.secreto) return cred.secreto;
  const secreto = randomBytes(32).toString('base64url');
  guardarEnEnv({ PANEL_SESSION_SECRET: secreto }, path);
  return secreto;
}

/* ---------- contraseñas y sesiones ---------- */

export function hashearClave(clave, salt = randomBytes(16)) {
  const h = scryptSync(String(clave), salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}

export function claveCorrecta(clave, guardado) {
  const [tipo, saltB64, hashB64] = String(guardado || '').split('$');
  if (tipo !== 'scrypt' || !saltB64 || !hashB64) return false;
  const esperado = Buffer.from(hashB64, 'base64url');
  const h = scryptSync(String(clave), Buffer.from(saltB64, 'base64url'), esperado.length, { N: 16384, r: 8, p: 1 });
  return h.length === esperado.length && timingSafeEqual(h, esperado);
}

function firma(datos, secreto) {
  return createHmac('sha256', secreto).update(datos).digest('base64url');
}

export function crearSesion(email, secreto, ahora = Date.now()) {
  const datos = Buffer.from(JSON.stringify({ e: email, exp: ahora + SESION_MS })).toString('base64url');
  return `${datos}.${firma(datos, secreto)}`;
}

export function emailValido(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

/* ---------- cuentas ---------- */

/** Almacén de cuentas en un archivo JSON (escritura atómica). */
export function crearAlmacen(path = CUENTAS_PATH) {
  const leer = () => {
    try {
      const d = JSON.parse(readFileSync(path, 'utf8'));
      return Array.isArray(d.cuentas) ? d.cuentas : [];
    } catch {
      return [];
    }
  };
  const guardar = (cuentas) => {
    writeFileSync(path + '.tmp', JSON.stringify({ cuentas }, null, 2));
    renameSync(path + '.tmp', path);
  };
  return { leer, guardar };
}

/** Almacén en memoria (tests). */
export function almacenMemoria(inicial = []) {
  let c = JSON.parse(JSON.stringify(inicial));
  return { leer: () => JSON.parse(JSON.stringify(c)), guardar: (x) => (c = JSON.parse(JSON.stringify(x))) };
}

const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');

/** Busca una cuenta aprobada: primero la del .env (dueño), después las del archivo. */
function cuentaAprobada(email, cred, almacen) {
  const mail = String(email || '').trim().toLowerCase();
  if (cred.email && cred.hash && mail === cred.email) return { email: cred.email, hash: cred.hash, estado: 'aprobada' };
  return almacen.leer().find((c) => c.email === mail && c.estado === 'aprobada') || null;
}

/** Devuelve { email } si el token es válido, vigente y de una cuenta aprobada; si no, null. */
export function leerSesion(token, cred, almacen = almacenMemoria(), ahora = Date.now()) {
  if (!cred.secreto) return null;
  const [datos, sig] = String(token || '').split('.');
  if (!datos || !sig) return null;
  const esperada = Buffer.from(firma(datos, cred.secreto));
  const recibida = Buffer.from(sig);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const { e, exp } = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
    if (typeof exp !== 'number' || exp < ahora) return null;
    return cuentaAprobada(e, cred, almacen) ? { email: e } : null;
  } catch {
    return null;
  }
}

/** Máximo `max` intentos por IP cada `ventanaMs`. */
export function crearLimite({ max = 8, ventanaMs = 10 * 60 * 1000, ahora = () => Date.now() } = {}) {
  const fallos = new Map();
  return {
    bloqueado(ip) {
      const f = (fallos.get(ip) || []).filter((t) => ahora() - t < ventanaMs);
      fallos.set(ip, f);
      return f.length >= max;
    },
    fallo(ip) {
      fallos.set(ip, [...(fallos.get(ip) || []), ahora()]);
    },
    limpiar(ip) {
      fallos.delete(ip);
    },
  };
}

/** Login: [status, body]. */
export function intentarLogin({ email, clave, ip }, cred, limite, almacen = almacenMemoria(), ahora = Date.now()) {
  if (!cred.secreto) return [503, { ok: false, error: 'sin_configurar' }];
  if (limite.bloqueado(ip)) return [429, { ok: false, error: 'demasiados_intentos' }];
  const mail = String(email || '').trim().toLowerCase();
  const cuenta = cuentaAprobada(mail, cred, almacen);
  if (!cuenta || !claveCorrecta(clave, cuenta.hash)) {
    limite.fallo(ip);
    const pendiente = almacen.leer().find((c) => c.email === mail && c.estado === 'pendiente' && claveCorrecta(clave, c.hash));
    if (pendiente) return [403, { ok: false, error: 'pendiente' }];
    return [401, { ok: false, error: 'credenciales' }];
  }
  limite.limpiar(ip);
  return [200, { ok: true, token: crearSesion(cuenta.email, cred.secreto, ahora), email: cuenta.email, vence: ahora + SESION_MS }];
}

/**
 * Pedido de cuenta: queda pendiente. Devuelve [status, body, tokenAprobacion]; el token va
 * solo en el mail al dueño (acá se guarda su hash).
 */
export function pedirCuenta({ email, clave, nombre, ip }, cred, almacen, limite, ahora = Date.now()) {
  if (limite.bloqueado(ip)) return [429, { ok: false, error: 'demasiados_intentos' }, null];
  const mail = String(email || '').trim().toLowerCase();
  if (!emailValido(mail)) return [400, { ok: false, error: 'email_invalido' }, null];
  if (String(clave || '').length < 10) return [400, { ok: false, error: 'clave_corta' }, null];
  if (cuentaAprobada(mail, cred, almacen)) return [409, { ok: false, error: 'ya_existe' }, null];
  limite.fallo(ip); // cuenta como intento: frena a quien pide cuentas en serie
  const token = randomBytes(24).toString('base64url');
  const cuentas = almacen.leer().filter((c) => !(c.email === mail && c.estado !== 'aprobada'));
  cuentas.push({
    email: mail,
    nombre: String(nombre || '').trim().slice(0, 80),
    hash: hashearClave(clave),
    estado: 'pendiente',
    creada: new Date(ahora).toISOString(),
    vence: ahora + APROBACION_MS,
    token: hashToken(token),
  });
  almacen.guardar(cuentas);
  return [202, { ok: true, estado: 'pendiente', email: mail }, token];
}

function buscarPorToken(token, cuentas, ahora) {
  const h = hashToken(String(token || ''));
  const c = cuentas.find((x) => x.token && x.token === h);
  if (!c) return [null, { ok: false, error: 'link_invalido' }];
  if (c.estado !== 'pendiente') return [null, { ok: false, error: 'ya_resuelta', email: c.email, estado: c.estado }];
  if (c.vence < ahora) return [null, { ok: false, error: 'vencido', email: c.email }];
  return [c, null];
}

/**
 * Mira el pedido sin resolverlo: el link del mail abre primero una página con el botón,
 * así un antivirus o una vista previa que abre los links solos no aprueba nada.
 */
export function verCuenta(token, almacen, ahora = Date.now()) {
  const [c, error] = buscarPorToken(token, almacen.leer(), ahora);
  return error || { ok: true, pendiente: true, email: c.email, nombre: c.nombre };
}

/** Aprobar o rechazar desde el link del mail. Devuelve { ok, accion, email, error }. */
export function resolverCuenta(token, accion, almacen, ahora = Date.now()) {
  const cuentas = almacen.leer();
  const [c, error] = buscarPorToken(token, cuentas, ahora);
  if (error) return error;
  c.estado = accion === 'aprobar' ? 'aprobada' : 'rechazada';
  c.resuelta = new Date(ahora).toISOString();
  // El hash del token queda: si se vuelve a tocar el link, dice "ya estaba resuelto".
  almacen.guardar(cuentas);
  return { ok: true, accion: c.estado, email: c.email, nombre: c.nombre };
}
