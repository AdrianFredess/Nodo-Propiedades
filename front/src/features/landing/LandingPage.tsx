import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from '../../shared/ui/BrandMark';
import { usePaginaPublica } from '../../shared/hooks/usePaginaPublica';
import { HeroChat } from './HeroChat';
import { FAQS, INCLUYE, NOCHE, TELEGRAM_BOT_URL } from './landing-copy';
import './landing.css';

export function LandingPage() {
  usePaginaPublica('Nodo Propiedades · Asistente comercial para inmobiliarias');

  useEffect(() => {
    // Si se entra con #preguntas (u otra sección), ir ahí después de pintar.
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div className="lp">
      <a className="lp-skip" href="#contenido">
        Ir al contenido
      </a>
      <header className="lp-top">
        <div className="lp-wrap lp-top__row">
          <Link to="/" className="lp-brand" aria-label="Nodo Propiedades, inicio">
            <BrandMark className="lp-brand__mark" />
            <span>Nodo Propiedades</span>
          </Link>
          <nav className="lp-top__nav" aria-label="Secciones">
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#panel">El panel</a>
            <a href="#incluye">Qué incluye</a>
            <a href="#preguntas">Preguntas</a>
          </nav>
          <div className="lp-top__cta">
            <Link to="/ingresar" className="lp-top__link">
              Ingresar
            </Link>
            <Link to="/crear-cuenta" className="lp-btn lp-btn--primary lp-top__login">
              Crear cuenta
            </Link>
          </div>
        </div>
      </header>

      <main id="contenido">
        <section className="lp-hero" aria-labelledby="hero-t">
          <div className="lp-wrap lp-hero__grid">
            <div className="lp-hero__text">
              <h1 id="hero-t">Tu inmobiliaria contesta a las 23:14.</h1>
              <p className="lp-lead">
                Matías es el asistente de Nodo Propiedades. Responde a cada interesado en segundos, le manda las
                propiedades que entran en su presupuesto y te deja la visita lista para confirmar a la mañana.
              </p>
              <div className="lp-actions">
                <a className="lp-btn lp-btn--primary" href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer">
                  Escribirle a Matías por Telegram
                </a>
                <Link className="lp-btn lp-btn--ghost" to="/crear-cuenta">
                  Crear cuenta
                </Link>
              </div>
              <p className="lp-hero__note">Probalo como si fueras un cliente: preguntá por un depto en Godoy Cruz.</p>
            </div>
            <HeroChat />
          </div>
        </section>

        <section id="como-funciona" className="lp-night" aria-labelledby="noche-t">
          <div className="lp-wrap">
            <h2 id="noche-t" className="lp-h2">
              Una consulta, de la primera pregunta a la visita
            </h2>
            <p className="lp-sub">Lo que pasa mientras la oficina está cerrada, contado con la hora de cada mensaje.</p>
            <ol className="lp-clock">
              {NOCHE.map((paso) => (
                <li key={paso.titulo} className="lp-clock__item">
                  <time className="lp-clock__time">{paso.hora}</time>
                  <div>
                    <h3>{paso.titulo}</h3>
                    <p>{paso.texto}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="panel" className="lp-panel" aria-labelledby="panel-t">
          <div className="lp-wrap lp-panel__grid">
            <div className="lp-panel__text">
              <h2 id="panel-t" className="lp-h2">
                A la mañana, cada cliente ya está ordenado
              </h2>
              <p>
                Cada conversación termina en una ficha: qué busca, cuánto tiene, en qué etapa está y qué hacer ahora.
                Los que están listos para comprar aparecen primero, y Matías te dice cuándo te toca a vos.
              </p>
              <p>
                Si un cliente pide negociar o dejar una seña, Matías te avisa en el grupo de Ventas y deja la charla en
                tus manos.
              </p>
            </div>
            <PanelMock />
          </div>
        </section>

        <section id="incluye" className="lp-incl" aria-labelledby="incluye-t">
          <div className="lp-wrap">
            <h2 id="incluye-t" className="lp-h2">
              Qué incluye
            </h2>
            <div className="lp-incl__grid">
              {INCLUYE.map((g) => (
                <div key={g.titulo} className="lp-incl__group">
                  <h3>{g.titulo}</h3>
                  <ul>
                    {g.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="preguntas" className="lp-faq" aria-labelledby="faq-t">
          <div className="lp-wrap lp-faq__grid">
            <h2 id="faq-t" className="lp-h2">
              Preguntas frecuentes
            </h2>
            <div className="lp-faq__list">
              {FAQS.map((f) => (
                <details key={f.p}>
                  <summary>{f.p}</summary>
                  <p>{f.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-end" aria-labelledby="fin-t">
          <div className="lp-wrap lp-end__row">
            <h2 id="fin-t">Escribile a Matías como si fueras un cliente.</h2>
            <div className="lp-actions">
              <a className="lp-btn lp-btn--sand" href={TELEGRAM_BOT_URL} target="_blank" rel="noreferrer">
                Abrir Telegram
              </a>
              <Link className="lp-btn lp-btn--onDark" to="/crear-cuenta">
                Crear cuenta
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot__row">
          <span className="lp-brand lp-brand--small">
            <BrandMark className="lp-brand__mark" />
            Nodo Propiedades
          </span>
          <span>Hecho en Mendoza, {new Date().getFullYear()}.</span>
          <Link to="/ingresar">Iniciar sesión</Link>
        </div>
      </footer>
    </div>
  );
}

/** Versión chica de "Mi día" del panel, con los mismos colores y textos. */
function PanelMock() {
  return (
    <figure className="lp-mock" aria-label="Así se ve Mi día en el panel">
      <div className="lp-mock__side" aria-hidden="true">
        <BrandMark className="lp-mock__logo" />
        <span className="is-on">Mi día</span>
        <span>Clientes</span>
        <span>Agenda</span>
        <span>Propiedades</span>
        <span>Resultados</span>
      </div>
      <div className="lp-mock__main">
        <p className="lp-mock__hello">Buen día, Adrián</p>
        <p className="lp-mock__sum">Anoche entraron 4 consultas. Una quiere ver una casa esta semana.</p>
        <div className="lp-mock__card">
          <div className="lp-mock__head">
            <strong>Martín Sosa</strong>
            <span className="lp-chip lp-chip--hot">Caliente</span>
          </div>
          <p>Quiere comprar en Chacras de Coria. Hasta USD 150.000.</p>
          <p className="lp-mock__next">
            <b>Te toca</b> Confirmá la visita del sábado a las 10:00.
          </p>
        </div>
        <div className="lp-mock__card">
          <div className="lp-mock__head">
            <strong>Lucía Gómez</strong>
            <span className="lp-chip lp-chip--warm">Tibio</span>
          </div>
          <p>Busca un depto de 2 dormitorios en Godoy Cruz. Hasta USD 90.000.</p>
          <p className="lp-mock__next lp-mock__next--bot">
            <b>Siguiente paso</b> Matías le mandó 2 opciones.
          </p>
        </div>
      </div>
    </figure>
  );
}
