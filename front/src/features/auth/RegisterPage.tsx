import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../shared/ui/BrandMark';
import { usePaginaPublica } from '../../shared/hooks/usePaginaPublica';
import { MENSAJE_ERROR_CUENTA, pedirCuenta } from '../../shared/auth/session';
import '../landing/landing.css';
import './login.css';

/** Pedido de cuenta: queda pendiente hasta que el dueño la aprueba desde su mail. */
export function RegisterPage() {
  usePaginaPublica('Crear cuenta · Nodo Propiedades');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [clave, setClave] = useState('');
  const [clave2, setClave2] = useState('');
  const [verClave, setVerClave] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [listo, setListo] = useState<{ email: string; aviso: boolean } | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (enviando) return;
    setError('');
    if (clave.length < 10) return setError(MENSAJE_ERROR_CUENTA.clave_corta);
    if (clave !== clave2) return setError('Las contraseñas no coinciden.');
    setEnviando(true);
    const r = await pedirCuenta(nombre.trim(), email.trim(), clave);
    setEnviando(false);
    if (r.ok) setListo({ email: r.email, aviso: r.aviso });
    else setError(MENSAJE_ERROR_CUENTA[r.error]);
  }

  return (
    <div className="lp lg">
      <aside className="lg__side">
        <Link to="/" className="lp-brand lg__brand">
          <BrandMark className="lp-brand__mark" />
          <span>Nodo Propiedades</span>
        </Link>
        <div className="lg__quote">
          <p className="lg__caption">Cada cuenta nueva la aprueba el dueño de la inmobiliaria desde su mail.</p>
        </div>
      </aside>

      <main className="lg__main">
        {listo ? (
          <div className="lg__form" role="status">
            <h1>Pedido enviado</h1>
            <p className="lg__help">
              {listo.aviso
                ? `Le mandamos un mail al dueño del panel para que apruebe tu cuenta. Cuando lo haga, te llega un aviso a ${listo.email}.`
                : 'Tu pedido quedó guardado, pero no pudimos mandarle el mail al dueño. Avisale vos para que lo apruebe.'}
            </p>
            <Link className="lp-btn lp-btn--primary lg__submit" to="/ingresar">
              Ir a iniciar sesión
            </Link>
            <Link to="/" className="lg__back">
              Volver a la portada
            </Link>
          </div>
        ) : (
          <form className="lg__form" onSubmit={onSubmit} noValidate>
            <h1>Crear cuenta</h1>
            <p className="lg__help">Pedí acceso al panel. El dueño lo aprueba desde su mail.</p>

            <label className="lg__field">
              <span>Nombre</span>
              <input autoComplete="name" value={nombre} onChange={(e) => setNombre(e.target.value)} />
            </label>

            <label className="lg__field">
              <span>Email</span>
              <input type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>

            <label className="lg__field">
              <span>Contraseña</span>
              <div className="lg__pass">
                <input
                  type={verClave ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={10}
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  aria-describedby="clave-ayuda"
                />
                <button type="button" className="lg__toggle" onClick={() => setVerClave((v) => !v)} aria-pressed={verClave}>
                  {verClave ? 'Ocultar' : 'Mostrar'}
                </button>
              </div>
              <small id="clave-ayuda" className="lg__hint">
                Mínimo 10 caracteres.
              </small>
            </label>

            <label className="lg__field">
              <span>Repetí la contraseña</span>
              <input
                type={verClave ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={clave2}
                onChange={(e) => setClave2(e.target.value)}
              />
            </label>

            <p className="lg__error" role="alert" aria-live="polite">
              {error}
            </p>

            <button className="lp-btn lp-btn--primary lg__submit" type="submit" disabled={enviando || !email || !clave || !clave2}>
              {enviando ? 'Enviando…' : 'Pedir cuenta'}
            </button>

            <p className="lg__alt">
              ¿Ya tenés cuenta? <Link to="/ingresar">Iniciar sesión</Link>
            </p>
          </form>
        )}
      </main>
    </div>
  );
}
