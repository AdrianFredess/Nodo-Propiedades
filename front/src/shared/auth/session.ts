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

export type ErrorLogin = 'credenciales' | 'demasiados_intentos' | 'sin_configurar' | 'sin_conexion';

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
  const error = body.error === 'demasiados_intentos' || body.error === 'sin_configurar' ? body.error : 'credenciales';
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

export const MENSAJE_ERROR: Record<ErrorLogin, string> = {
  credenciales: 'El email o la contraseña no coinciden.',
  demasiados_intentos: 'Hubo muchos intentos seguidos. Esperá 10 minutos y probá de nuevo.',
  sin_configurar: 'Todavía no hay un usuario para el panel. En la PC, corré pnpm panel:usuario y volvé a intentar.',
  sin_conexion: 'No se pudo conectar con el panel. Revisá que esté corriendo ARRANQUE.bat en la PC.',
};

/** Después de entrar, solo se vuelve a una ruta del panel (nunca a otro sitio). */
export function destinoSeguro(v: string | null): string {
  return v && /^\/app(\/|$|\?)/.test(v) ? v : '/app';
}
