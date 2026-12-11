/**
 * Sesión del panel. El ws-bridge valida email y contraseña (scrypt) y firma un token que
 * vence a los 7 días; acá solo se guarda y se manda. Ver ws-bridge/src/auth.js.
 */

const KEY = 'np.sesion';

export interface Sesion {
  token: string;
  email: string;
  vence: number;
}

export type ErrorLogin = 'credenciales' | 'pendiente' | 'demasiados_intentos' | 'sin_configurar' | 'sin_conexion';

export type ErrorCuenta = 'email_invalido' | 'clave_corta' | 'ya_existe' | 'demasiados_intentos' | 'sin_conexion' | 'error';

export function bridgeUrl(): string {
  const fromEnv = String(import.meta.env.VITE_WS_BRIDGE_HTTP || '').trim();
  return (fromEnv || 'http://127.0.0.1:3099').replace(/\/$/, '');
}

export function leerSesionGuardada(ahora = Date.now()): Sesion | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Sesion>;
    if (!s.token || !s.email || typeof s.vence !== 'number' || s.vence <= ahora) return null;
    return { token: s.token, email: s.email, vence: s.vence };
  } catch {
    return null;
  }
}

function guardar(s: Sesion | null): void {
  try {
    if (s) window.localStorage.setItem(KEY, JSON.stringify(s));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* modo privado: la sesión dura lo que la pestaña */
  }
}

export async function iniciarSesion(email: string, clave: string): Promise<{ ok: true; sesion: Sesion } | { ok: false; error: ErrorLogin }> {
  let r: Response;
  try {
    r = await fetch(`${bridgeUrl()}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, clave }),
    });
  } catch {
    return { ok: false, error: 'sin_conexion' };
  }
  const body = (await r.json().catch(() => ({}))) as { ok?: boolean; token?: string; email?: string; vence?: number; error?: string };
  if (r.ok && body.ok && body.token && body.email && body.vence) {
    const sesion = { token: body.token, email: body.email, vence: body.vence };
    guardar(sesion);
    return { ok: true, sesion };
  }
  const conocidos: ErrorLogin[] = ['pendiente', 'demasiados_intentos', 'sin_configurar'];
  const error = conocidos.includes(body.error as ErrorLogin) ? (body.error as ErrorLogin) : 'credenciales';
  return { ok: false, error };
}

/** true si el bridge reconoce la sesión; false si la rechaza. Sin conexión, confía en la guardada. */
export async function sesionValida(s: Sesion): Promise<boolean> {
  try {
    const r = await fetch(`${bridgeUrl()}/auth/me`, { headers: { Authorization: `Bearer ${s.token}` } });
    if (r.status === 401) {
      guardar(null);
      return false;
    }
    return true;
  } catch {
    return true;
  }
}

export function cerrarSesion(): void {
  guardar(null);
}

/** Pide una cuenta: queda pendiente hasta que el dueño la aprueba desde el mail. */
export async function pedirCuenta(
  nombre: string,
  email: string,
  clave: string,
): Promise<{ ok: true; email: string; aviso: boolean } | { ok: false; error: ErrorCuenta }> {
  let r: Response;
  try {
    r = await fetch(`${bridgeUrl()}/auth/registro`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nombre, email, clave }),
    });
  } catch {
    return { ok: false, error: 'sin_conexion' };
  }
  const body = (await r.json().catch(() => ({}))) as { ok?: boolean; email?: string; aviso?: boolean; error?: string };
  if (r.ok && body.ok && body.email) return { ok: true, email: body.email, aviso: body.aviso !== false };
  const conocidos: ErrorCuenta[] = ['email_invalido', 'clave_corta', 'ya_existe', 'demasiados_intentos'];
  return { ok: false, error: conocidos.includes(body.error as ErrorCuenta) ? (body.error as ErrorCuenta) : 'error' };
}

export const MENSAJE_ERROR_CUENTA: Record<ErrorCuenta, string> = {
  email_invalido: 'Revisá el email: le falta algo.',
  clave_corta: 'La contraseña tiene que tener al menos 10 caracteres.',
  ya_existe: 'Ese email ya tiene una cuenta. Iniciá sesión.',
  demasiados_intentos: 'Se pidieron muchas cuentas seguidas. Esperá una hora y probá de nuevo.',
  sin_conexion: 'No se pudo conectar con el panel. Revisá que esté corriendo ARRANQUE.bat en la PC.',
  error: 'No se pudo pedir la cuenta. Probá de nuevo en un rato.',
};

export const MENSAJE_ERROR: Record<ErrorLogin, string> = {
  credenciales: 'El email o la contraseña no coinciden.',
  pendiente: 'Tu cuenta todavía no fue aprobada. Te llega un mail cuando esté lista.',
  demasiados_intentos: 'Hubo muchos intentos seguidos. Esperá 10 minutos y probá de nuevo.',
  sin_configurar: 'Todavía no hay cuentas en este panel. Creá la primera desde Crear cuenta.',
  sin_conexion: 'No se pudo conectar con el panel. Revisá que esté corriendo ARRANQUE.bat en la PC.',
};

/** Después de entrar, solo se vuelve a una ruta del panel (nunca a otro sitio). */
export function destinoSeguro(v: string | null): string {
  return v && /^\/app(\/|$|\?)/.test(v) ? v : '/app';
}
