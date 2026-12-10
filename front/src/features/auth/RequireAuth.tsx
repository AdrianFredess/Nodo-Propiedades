import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { leerSesionGuardada, sesionValida } from '../../shared/auth/session';

/** Deja pasar al panel solo con una sesión vigente; si no, manda a /ingresar y vuelve después. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [sesion] = useState(() => leerSesionGuardada());
  const [estado, setEstado] = useState<'revisando' | 'ok' | 'no'>(sesion ? 'revisando' : 'no');

  useEffect(() => {
    if (!sesion) return;
    let vivo = true;
    void sesionValida(sesion).then((ok) => {
      if (vivo) setEstado(ok ? 'ok' : 'no');
    });
    return () => {
      vivo = false;
    };
  }, [sesion]);

  if (estado === 'no') {
    const volver = `${location.pathname}${location.search}`;
    return <Navigate to={`/ingresar?volver=${encodeURIComponent(volver)}`} replace />;
  }
  if (estado === 'revisando') return <div className="auth-loading">Abriendo el panel…</div>;
  return <>{children}</>;
}
