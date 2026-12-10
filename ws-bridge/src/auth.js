/**
 * Inicio de sesión del panel (una cuenta: la de la inmobiliaria).
 *
 * Las credenciales viven en el .env de la raíz del repo, escritas por `pnpm panel:usuario`:
 *   PANEL_LOGIN_EMAIL, PANEL_LOGIN_HASH (scrypt) y PANEL_SESSION_SECRET.
 * Se leen en cada intento, así que cambiar la contraseña no pide reiniciar nada.
 * La sesión es un token firmado (HMAC-SHA256) que vence a los 7 días.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENV_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env');
export const SESION_MS = 7 * 24 * 60 * 60 * 1000;

/** Lee solo las claves del login del .env de la raíz (y deja que el entorno las pise). */
export function leerCredenciales(path = ENV_PATH, env = process.env) {
  const out = {};
  try {
    for (const linea of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const m = linea.match(/^(PANEL_LOGIN_EMAIL|PANEL_LOGIN_HASH|PANEL_SESSION_SECRET)=(.*)$/);
      if (m) out[m[1]] = m[2].trim().replace(/^"|"$/g, '');
    }
  } catch {
    /* sin .env: queda sin configurar */
  }
  for (const k of ['PANEL_LOGIN_EMAIL', 'PANEL_LOGIN_HASH', 'PANEL_SESSION_SECRET']) if (env[k]) out[k] = env[k];
  return {
    email: String(out.PANEL_LOGIN_EMAIL || '').trim().toLowerCase(),
    hash: String(out.PANEL_LOGIN_HASH || '').trim(),
    secreto: String(out.PANEL_SESSION_SECRET || '').trim(),
  };
}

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

/** Devuelve { email } si el token es válido, vigente y de la cuenta actual; si no, null. */
export function leerSesion(token, cred, ahora = Date.now()) {
  if (!cred.secreto || !cred.email) return null;
  const [datos, sig] = String(token || '').split('.');
  if (!datos || !sig) return null;
  const esperada = Buffer.from(firma(datos, cred.secreto));
  const recibida = Buffer.from(sig);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null;
  try {
    const { e, exp } = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8'));
    if (typeof exp !== 'number' || exp < ahora || e !== cred.email) return null;
    return { email: e };
  } catch {
    return null;
  }
}

/** Máximo `max` intentos fallidos por IP cada `ventanaMs`. */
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

/** Lógica del login, sin HTTP: devuelve [status, body]. */
export function intentarLogin({ email, clave, ip }, cred, limite, ahora = Date.now()) {
  if (!cred.email || !cred.hash || !cred.secreto) return [503, { ok: false, error: 'sin_configurar' }];
  if (limite.bloqueado(ip)) return [429, { ok: false, error: 'demasiados_intentos' }];
  const okEmail = String(email || '').trim().toLowerCase() === cred.email;
  const okClave = claveCorrecta(clave, cred.hash);
  if (!okEmail || !okClave) {
    limite.fallo(ip);
    return [401, { ok: false, error: 'credenciales' }];
  }
  limite.limpiar(ip);
  return [200, { ok: true, token: crearSesion(cred.email, cred.secreto, ahora), email: cred.email, vence: ahora + SESION_MS }];
}
