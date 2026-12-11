import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../../shared/ui/BrandMark';
import { usePaginaPublica } from '../../shared/hooks/usePaginaPublica';
import { destinoSeguro, iniciarSesion, leerSesionGuardada, MENSAJE_ERROR } from '../../shared/auth/session';
import '../landing/landing.css';
import './login.css';

export function LoginPage() {
  usePaginaPublica('Iniciar sesión · Nodo Propiedades');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const volver = destinoSeguro(params.get('volver'));
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  if (leerSesionGuardada()) return <Navigate to={volver} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setError('');
    setEnviando(true);
    const r = await iniciarSesion(email.trim(), clave);
    setEnviando(false);
    if (r.ok) navigate(volver, { replace: true });
    else setError(MENSAJE_ERROR[r.error]);
  }

  return (
    <div className="lp lg">
      <aside className="lg__side">
        <Link to="/" className="lp-brand lg__brand">
          <BrandMark className="lp-brand__mark" />
          <span>Nodo Propiedades</span>
        </Link>
        <div className="lg__quote">
          <p className="lg__bubble">Buenas, soy Matías de Nodo Propiedades. Tengo varias opciones que pueden interesarte en Godoy Cruz</p>
          <p className="lg__caption">Mientras no estabas, Matías siguió atendiendo. Entrá para ver a quién llamar primero.</p>
        </div>
      </aside>

      <main className="lg__main">
        <form className="lg__form" onSubmit={onSubmit} noValidate>
          <h1>Iniciar sesión</h1>
          <p className="lg__help">Entrá al panel de tu inmobiliaria.</p>

          <label className="lg__field">
            <span>Email</span>
            <input
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>

          <label className="lg__field">
            <span>Contraseña</span>
            <div className="lg__pass">
              <input
                type={verClave ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={clave}
                onChange={(e) => setClave(e.target.value)}
              />
              <button type="button" className="lg__toggle" onClick={() => setVerClave((v) => !v)} aria-pressed={verClave}>
                {verClave ? 'Ocultar' : 'Mostrar'}
              </button>
            </div>
          </label>

          <p className="lg__error" role="alert" aria-live="polite">
            {error}
          </p>

          <button className="lp-btn lp-btn--primary lg__submit" type="submit" disabled={enviando || !email || !clave}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>

          <p className="lg__alt">
            ¿No tenés cuenta? <Link to="/crear-cuenta">Crear cuenta</Link>
          </p>

          <details className="lg__olvido">
            <summary>Me olvidé la contraseña</summary>
            <p>
              Pedile al dueño del panel que la cambie. En la PC donde corre el sistema se cambia con el comando{' '}
              <code>pnpm panel:usuario</code>.
            </p>
          </details>

          <Link to="/" className="lg__back">
            Volver a la portada
          </Link>
        </form>
      </main>
    </div>
  );
}
