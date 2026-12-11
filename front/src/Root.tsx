import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PublicPropiedadPage } from './features/catalogo/PublicPropiedadPage';
import { LandingPage } from './features/landing/LandingPage';
import { LoginPage } from './features/auth/LoginPage';
import { RegisterPage } from './features/auth/RegisterPage';
import { RequireAuth } from './features/auth/RequireAuth';

/** El panel se carga recién al entrar: la portada queda liviana. */
const App = lazy(() => import('./App'));

/** Links viejos (alertas de Telegram, marcadores) al panel en /app. */
function AlPanel() {
  const { pathname, search } = useLocation();
  return <Navigate to={`/app${pathname}${search}`} replace />;
}

export default function Root() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/ingresar" element={<LoginPage />} />
      <Route path="/crear-cuenta" element={<RegisterPage />} />
      <Route path="/p/:propiedadId/:token" element={<PublicPropiedadPage />} />
      <Route
        path="/app/*"
        element={
          <RequireAuth>
            <Suspense fallback={<div className="auth-loading">Abriendo el panel…</div>}>
              <App />
            </Suspense>
          </RequireAuth>
        }
      />
      {['/pipeline', '/agenda', '/resumen', '/config', '/probar', '/catalogo/*', '/leads/*'].map((p) => (
        <Route key={p} path={p} element={<AlPanel />} />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
