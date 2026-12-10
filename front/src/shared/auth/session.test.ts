import { afterEach, describe, expect, it } from 'vitest';
import { destinoSeguro, leerSesionGuardada } from './session';

describe('destinoSeguro', () => {
  it('vuelve solo a rutas del panel', () => {
    expect(destinoSeguro('/app/agenda')).toBe('/app/agenda');
    expect(destinoSeguro('/app')).toBe('/app');
    expect(destinoSeguro('/app/leads/telegram%3A1?x=1')).toBe('/app/leads/telegram%3A1?x=1');
    expect(destinoSeguro('//otro.sitio/app')).toBe('/app');
    expect(destinoSeguro('https://otro.sitio')).toBe('/app');
    expect(destinoSeguro('/applicacion')).toBe('/app');
    expect(destinoSeguro(null)).toBe('/app');
  });
});

describe('leerSesionGuardada', () => {
  const store = new Map<string, string>();
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  };
  afterEach(() => store.clear());

  it('ignora sesiones vencidas o rotas', () => {
    store.set('np.sesion', JSON.stringify({ token: 't', email: 'a@b.com', vence: 2000 }));
    expect(leerSesionGuardada(1000)).toEqual({ token: 't', email: 'a@b.com', vence: 2000 });
    expect(leerSesionGuardada(3000)).toBeNull();
    store.set('np.sesion', '{roto');
    expect(leerSesionGuardada(1000)).toBeNull();
  });
});
