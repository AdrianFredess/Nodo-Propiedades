import { useEffect, useRef, useState } from 'react';

type Msg =
  | { de: 'cliente' | 'matias'; texto: string; hora: string }
  | { de: 'ficha'; titulo: string; precio: string; detalle: string; foto: string; hora: string }
  | { de: 'link'; texto: string; boton: string; hora: string };

/** La conversación real de la demo (mismos textos que manda el bot). */
const CHARLA: Msg[] = [
  { de: 'cliente', texto: 'hola', hora: '23:14' },
  { de: 'cliente', texto: 'estoy buscando un depto', hora: '23:14' },
  { de: 'cliente', texto: 'para comprar en godoy cruz', hora: '23:14' },
  {
    de: 'matias',
    texto: 'Buenas, soy Matías de Nodo Propiedades. Tengo varias opciones que pueden interesarte en Godoy Cruz',
    hora: '23:14',
  },
  {
    de: 'ficha',
    titulo: 'Departamento 2 dorm. en Godoy Cruz',
    precio: 'USD 84.000',
    detalle: '68 m², balcón y cochera, a 3 cuadras del Palmares',
    foto: '/landing/depto-palmares.jpg',
    hora: '23:14',
  },
  {
    de: 'ficha',
    titulo: 'Departamento 2 dorm. en Godoy Cruz',
    precio: 'USD 89.500',
    detalle: '74 m², luminoso, con amenities y apto crédito',
    foto: '/landing/depto-amenities.jpg',
    hora: '23:14',
  },
  { de: 'matias', texto: 'Si querés te cuento más de alguna', hora: '23:14' },
  { de: 'cliente', texto: 'me gusta la primera, se puede ir a ver el sábado?', hora: '23:16' },
  {
    de: 'link',
    texto: 'Dale, buenísimo. Elegí el horario que te quede mejor (fijate los del sábado). Adrián te confirma por acá.',
    boton: 'Elegir horario',
    hora: '23:16',
  },
];

/** Cuánto tarda en aparecer cada mensaje (ms). Los de Matías van precedidos por "escribiendo…". */
const PAUSAS = [500, 700, 700, 1700, 900, 600, 700, 1500, 1800];

function sinMovimiento(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function HeroChat() {
  const [visibles, setVisibles] = useState(() => (sinMovimiento() ? CHARLA.length : 0));
  const cuerpo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (visibles >= CHARLA.length) return;
    const t = window.setTimeout(() => setVisibles((v) => v + 1), PAUSAS[visibles] ?? 800);
    return () => window.clearTimeout(t);
  }, [visibles]);

  useEffect(() => {
    const el = cuerpo.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visibles]);

  const siguiente = CHARLA[visibles];
  const escribiendo = visibles < CHARLA.length && siguiente && siguiente.de !== 'cliente';

  return (
    <figure className="lp-chat" aria-label="Conversación de ejemplo entre una clienta y Matías">
      <div className="lp-chat__bar">
        <span className="lp-chat__avatar" aria-hidden="true">
          M
        </span>
        <div>
          <strong>Matías</strong>
          <span>{escribiendo ? 'escribiendo…' : 'Nodo Propiedades'}</span>
        </div>
      </div>
      <div className="lp-chat__body" ref={cuerpo}>
        <p className="lp-chat__day">Hoy</p>
        {CHARLA.slice(0, visibles).map((m, i) => (
          <Mensaje key={i} m={m} />
        ))}
        {escribiendo ? (
          <div className="lp-msg lp-msg--matias lp-msg--typing" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        ) : null}
      </div>
      <figcaption className="lp-chat__cap">Así le contesta Matías a una clienta, un martes a la noche.</figcaption>
    </figure>
  );
}

function Mensaje({ m }: { m: Msg }) {
  if (m.de === 'ficha') {
    return (
      <div className="lp-msg lp-msg--matias lp-msg--ficha">
        <img src={m.foto} alt="" loading="lazy" width={640} height={360} />
        <div className="lp-ficha">
          <strong>{m.titulo}</strong>
          <span className="lp-ficha__precio">{m.precio}</span>
          <span>{m.detalle}</span>
          <span className="lp-ficha__link">Ver ficha</span>
        </div>
        <time>{m.hora}</time>
      </div>
    );
  }
  if (m.de === 'link') {
    return (
      <div className="lp-msg lp-msg--matias">
        <p>{m.texto}</p>
        <span className="lp-msg__btn">{m.boton}</span>
        <time>{m.hora}</time>
      </div>
    );
  }
  return (
    <div className={`lp-msg lp-msg--${m.de}`}>
      <p>{m.texto}</p>
      <time>{m.hora}</time>
    </div>
  );
}
