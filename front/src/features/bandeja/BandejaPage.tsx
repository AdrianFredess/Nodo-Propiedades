import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bot,
  Inbox,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Search,
  Send,
} from 'lucide-react';
import { CanalIcon } from '../../shared/ui/CanalIcon';
import { CANAL_LABEL, TEMPERATURA_LABEL } from '../../shared/lib/labels';
import { etapaLabel } from '../../shared/lib/etapas';
import { formatPresupuesto } from '../../shared/lib/leadResumen';
import { siguientePaso } from '../../shared/lib/siguientePaso';
import { formatChatDayLabel, formatChatTime, isSameDay, parseDate } from '../../shared/lib/time';
import type { Lead } from '../../shared/types/lead';
import { filtrar, iniciales, teToca, ultimoMensaje, type Conversacion, type FiltroBandeja } from './model';
import type { Bandeja } from './useBandeja';
import './bandeja.css';

const FILTROS: { id: FiltroBandeja; label: string }[] = [
  { id: 'todas', label: 'Todas' },
  { id: 'te_toca', label: 'Te toca' },
  { id: 'con_ia', label: 'Con IA' },
];

const PANEL_KEY = 'np:bandeja:datos';

function horaLista(ts: string): string {
  const d = parseDate(ts);
  if (!d) return '';
  const hoy = new Date();
  if (isSameDay(d, hoy)) return formatChatTime(ts);
  const ayer = new Date(hoy);
  ayer.setDate(hoy.getDate() - 1);
  if (isSameDay(d, ayer)) return 'Ayer';
  return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });
}

function Avatar({ c, size = 'md' }: { c: Conversacion; size?: 'md' | 'lg' }) {
  return (
    <span className={`bj-avatar bj-avatar--${size} bj-avatar--${c.temperatura}`} aria-hidden="true">
      {iniciales(c.nombre || c.chatId)}
      <span className={`bj-avatar__canal bj-avatar__canal--${c.canal}`}>
        <CanalIcon canal={c.canal} size={size === 'lg' ? 12 : 10} />
      </span>
    </span>
  );
}

function nombreDe(c: Conversacion): string {
  return c.nombre || `Cliente ${c.chatId.slice(-4)}`;
}

function Lista({
  bandeja,
  activo,
  asesor,
}: {
  bandeja: Bandeja;
  activo?: string;
  asesor: string;
}) {
  const [filtro, setFiltro] = useState<FiltroBandeja>('todas');
  const [q, setQ] = useState('');
  const lista = useMemo(() => filtrar(bandeja.conversaciones, filtro, q), [bandeja.conversaciones, filtro, q]);
  const cuenta = (f: FiltroBandeja) => filtrar(bandeja.conversaciones, f, '').length;

  return (
    <section className="bj-list" aria-label="Chats">
      <header className="bj-list__head">
        <h1>Bandeja</h1>
        <label className="bj-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre o mensaje"
            aria-label="Buscar chats"
          />
        </label>
        <div className="bj-filtros" role="group" aria-label="Mostrar">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`bj-filtro${filtro === f.id ? ' is-on' : ''}`}
              aria-pressed={filtro === f.id}
              onClick={() => setFiltro(f.id)}
            >
              {f.label}
              <span className="bj-filtro__n">{cuenta(f.id)}</span>
            </button>
          ))}
        </div>
      </header>

      {bandeja.error ? <p className="bj-list__aviso is-error">{bandeja.error}</p> : null}
      {bandeja.warning ? <p className="bj-list__aviso">{bandeja.warning}</p> : null}

      <ul className="bj-list__items">
        {bandeja.loading && !bandeja.conversaciones.length
          ? Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="bj-item bj-item--skeleton" aria-hidden="true">
                <span className="bj-avatar bj-avatar--md" />
                <span className="bj-skel" />
              </li>
            ))
          : null}
        {lista.map((c) => {
          const ultimo = ultimoMensaje(c);
          const quien = ultimo?.autor === 'asesor' ? 'Vos: ' : ultimo?.autor === 'ia' ? `${asesor}: ` : '';
          const toca = teToca(c);
          return (
            <li key={c.chatId}>
              <Link
                to={`/app/bandeja/${encodeURIComponent(c.chatId)}`}
                className={`bj-item${activo === c.chatId ? ' is-active' : ''}${toca ? ' is-toca' : ''}`}
                aria-current={activo === c.chatId ? 'page' : undefined}
              >
                <Avatar c={c} />
                <span className="bj-item__body">
                  <span className="bj-item__top">
                    <span className="bj-item__name">{nombreDe(c)}</span>
                    <time className="bj-item__time">{horaLista(c.ultimaActividad)}</time>
                  </span>
                  <span className="bj-item__bottom">
                    <span className="bj-item__preview">
                      {quien ? <span className="bj-item__who">{quien}</span> : null}
                      {ultimo?.texto ?? 'Sin mensajes todavía'}
                    </span>
                    {toca ? (
                      <span className="bj-pill bj-pill--toca">Te toca</span>
                    ) : c.ia === 'pausada' ? (
                      <span className="bj-pill">IA pausada</span>
                    ) : null}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
        {!bandeja.loading && !lista.length ? (
          <li className="bj-list__empty">
            {bandeja.conversaciones.length
              ? 'No hay chats con ese filtro.'
              : `Todavía no hay chats. Cuando un cliente le escriba a ${asesor} por Telegram o WhatsApp, aparece acá.`}
          </li>
        ) : null}
      </ul>
    </section>
  );
}

function IaToggle({
  c,
  asesor,
  onCambiar,
}: {
  c: Conversacion;
  asesor: string;
  onCambiar: (activa: boolean) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const activa = c.ia === 'activa';
  return (
    <div className={`bj-ia${activa ? ' is-on' : ''}`}>
      <Bot size={15} aria-hidden="true" />
      <span className="bj-ia__label">{activa ? `${asesor} responde` : 'IA pausada'}</span>
      <button
        type="button"
        className="bj-ia__btn"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await onCambiar(!activa);
          setBusy(false);
        }}
        aria-label={activa ? `Pausar a ${asesor} en este chat` : `Que ${asesor} vuelva a responder este chat`}
      >
        {activa ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
        {activa ? 'Pausar' : 'Activar'}
      </button>
    </div>
  );
}

type FilaHilo = { m: Conversacion['mensajes'][number]; dia: string | null };

function filasConDias(mensajes: Conversacion['mensajes']): FilaHilo[] {
  let anterior: Date | null = null;
  return mensajes.map((m) => {
    const d = parseDate(m.ts);
    const nuevoDia = d && (!anterior || !isSameDay(d, anterior));
    if (d) anterior = d;
    return { m, dia: nuevoDia ? formatChatDayLabel(m.ts) : null };
  });
}

function Hilo({ c, asesor }: { c: Conversacion; asesor: string }) {
  const fin = useRef<HTMLDivElement>(null);
  const filas = useMemo(() => filasConDias(c.mensajes), [c.mensajes]);
  const cantidad = filas.length;
  useEffect(() => {
    fin.current?.scrollIntoView({ block: 'end' });
  }, [c.chatId, cantidad]);

  return (
    <div className="bj-thread" role="log" aria-label={`Conversación con ${nombreDe(c)}`} aria-live="polite">
      {!cantidad ? <p className="bj-thread__empty">Todavía no hay mensajes en este chat.</p> : null}
      {filas.map(({ m, dia }) => (
        <div key={m.id} className="bj-row-wrap">
          {dia ? (
            <div className="bj-day">
              <span>{dia}</span>
            </div>
          ) : null}
          <div className={`bj-row bj-row--${m.autor}${m.pendiente && !m.enviado ? ' is-pending' : ''}`}>
            <div className="bj-bubble">
              {m.autor !== 'cliente' ? (
                <span className="bj-bubble__who">
                  {m.autor === 'ia' ? (
                    <>
                      <Bot size={12} aria-hidden="true" /> {asesor}, con IA
                    </>
                  ) : (
                    'Vos'
                  )}
                </span>
              ) : null}
              <p>{m.texto}</p>
              {m.fichas ? (
                <span className="bj-bubble__fichas">
                  Mandó {m.fichas === 1 ? 'una ficha' : `${m.fichas} fichas`} de propiedades
                </span>
              ) : null}
              <span className="bj-bubble__time">
                {m.pendiente && !m.enviado && m.autor === 'asesor' ? 'Enviando…' : formatChatTime(m.ts)}
              </span>
            </div>
          </div>
        </div>
      ))}
      <div ref={fin} />
    </div>
  );
}

function Composer({
  c,
  asesor,
  onEnviar,
  onActivar,
}: {
  c: Conversacion;
  asesor: string;
  onEnviar: (texto: string) => Promise<string | null>;
  onActivar: () => Promise<void>;
}) {
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [texto]);

  if (c.canal === 'messenger') {
    return <p className="bj-composer__off">Por Messenger todavía no se puede escribir desde el panel.</p>;
  }

  async function enviar(e?: FormEvent) {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    setTexto('');
    const err = await onEnviar(t);
    setBusy(false);
    if (err) {
      setError(err);
      setTexto(t);
    }
    area.current?.focus();
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void enviar();
    }
  }

  return (
    <div className="bj-composer-wrap">
      {c.ia === 'pausada' ? (
        <div className="bj-handoff" role="status">
          <p>
            {c.motivo === 'caliente'
              ? `${asesor} le pasó este chat al equipo: el cliente quiere avanzar. Respondé vos.`
              : `${asesor} no responde este chat. Lo atendés vos.`}
          </p>
          <button type="button" className="bj-link-btn" onClick={() => void onActivar()}>
            Que {asesor} vuelva a responder
          </button>
        </div>
      ) : null}
      <form className="bj-composer" onSubmit={enviar}>
        <textarea
          ref={area}
          value={texto}
          rows={1}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={onKey}
          placeholder={`Escribile a ${nombreDe(c)} por ${CANAL_LABEL[c.canal]}`}
          aria-label="Mensaje"
          maxLength={4000}
        />
        <button type="submit" className="bj-send" disabled={!texto.trim() || busy} aria-label="Enviar">
          <Send size={17} aria-hidden="true" />
        </button>
      </form>
      <p className={`bj-composer__hint${error ? ' is-error' : ''}`} role={error ? 'alert' : undefined}>
        {error ??
          (c.ia === 'activa'
            ? `Si le escribís vos, ${asesor} deja de responder este chat hasta que lo actives.`
            : 'Enter para enviar. Shift + Enter para otra línea.')}
      </p>
    </div>
  );
}

function Datos({ c, lead }: { c: Conversacion; lead?: Lead }) {
  const paso = lead
    ? siguientePaso({
        status: lead.status,
        tipoOperacion: lead.tipoOperacion,
        zona: lead.zona,
        presupuesto: lead.presupuesto,
        temperatura: lead.temperatura,
        botPaused: c.ia === 'pausada',
        handoff: lead.handoff,
      })
    : null;
  const filas: [string, string][] = [
    ['Canal', CANAL_LABEL[c.canal]],
    ['Temperatura', TEMPERATURA_LABEL[lead?.temperatura ?? c.temperatura]],
    ['Busca', lead?.tipoOperacion ? lead.tipoOperacion[0].toUpperCase() + lead.tipoOperacion.slice(1) : 'Todavía no lo dijo'],
    ['Zona', lead?.zona || 'Todavía no la dijo'],
    ['Presupuesto', lead?.presupuesto ? formatPresupuesto(lead.presupuesto) : 'Todavía no lo dijo'],
    ['Etapa', etapaLabel(lead?.status)],
  ];
  return (
    <aside className="bj-datos" aria-label="Datos del cliente">
      <div className="bj-datos__head">
        <Avatar c={c} size="lg" />
        <div>
          <strong>{nombreDe(c)}</strong>
          <span className={`chip chip--sm chip--${lead?.temperatura ?? c.temperatura}`}>
            {TEMPERATURA_LABEL[lead?.temperatura ?? c.temperatura]}
          </span>
        </div>
      </div>
      {paso?.paso ? (
        <p className={`bj-datos__paso${paso.aVos ? ' is-you' : ''}`}>
          <span>{paso.aVos ? 'Te toca' : 'Siguiente paso'}</span>
          {paso.paso}
        </p>
      ) : null}
      <dl className="bj-datos__dl">
        {filas.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {lead?.propiedadReferencia ? (
          <div>
            <dt>Le interesa</dt>
            <dd>{lead.propiedadReferencia}</dd>
          </div>
        ) : null}
      </dl>
      <Link className="btn btn--ghost bj-datos__ficha" to={`/app/leads/${encodeURIComponent(lead?.id ?? c.leadId)}`}>
        Abrir la ficha completa
      </Link>
    </aside>
  );
}

export function BandejaPage({
  bandeja,
  findLead,
  asesor,
}: {
  bandeja: Bandeja;
  findLead: (id: string) => Lead | undefined;
  asesor: string;
}) {
  const { chatId: param } = useParams();
  const navigate = useNavigate();
  const chatId = param ? decodeURIComponent(param) : undefined;
  const c = chatId ? bandeja.conversaciones.find((x) => x.chatId === chatId) : undefined;
  const lead = c ? findLead(c.leadId) ?? findLead(c.chatId) : undefined;
  const [verDatos, setVerDatos] = useState(() => {
    try {
      return window.localStorage.getItem(PANEL_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [avisoDe, setAvisoDe] = useState<{ chatId: string; texto: string } | null>(null);
  const aviso = avisoDe && avisoDe.chatId === chatId ? avisoDe.texto : null;

  function toggleDatos() {
    setVerDatos((v) => {
      try {
        window.localStorage.setItem(PANEL_KEY, v ? '0' : '1');
      } catch {
        /* sin almacenamiento: queda en memoria */
      }
      return !v;
    });
  }

  async function cambiarIa(activa: boolean) {
    if (!c) return;
    const err = await bandeja.setIa(c.chatId, activa);
    setAvisoDe(err ? { chatId: c.chatId, texto: err } : null);
  }

  return (
    <div className={`bj${c ? ' has-chat' : ''}${verDatos ? ' has-datos' : ''}`}>
      <Lista bandeja={bandeja} activo={chatId} asesor={asesor} />

      <section className="bj-chat" aria-label="Conversación">
        {c ? (
          <>
            <header className="bj-chat__head">
              <button type="button" className="bj-back" onClick={() => navigate('/app/bandeja')} aria-label="Volver a los chats">
                <ArrowLeft size={18} aria-hidden="true" />
              </button>
              <Avatar c={c} size="lg" />
              <div className="bj-chat__title">
                <h2>{nombreDe(c)}</h2>
                <span>
                  {CANAL_LABEL[c.canal]}, {TEMPERATURA_LABEL[lead?.temperatura ?? c.temperatura].toLowerCase()}
                </span>
              </div>
              <IaToggle c={c} asesor={asesor} onCambiar={cambiarIa} />
              <button
                type="button"
                className="bj-icon-btn"
                onClick={toggleDatos}
                aria-pressed={verDatos}
                aria-label={verDatos ? 'Ocultar los datos del cliente' : 'Ver los datos del cliente'}
                title={verDatos ? 'Ocultar datos' : 'Ver datos'}
              >
                {verDatos ? <PanelRightClose size={18} aria-hidden="true" /> : <PanelRightOpen size={18} aria-hidden="true" />}
              </button>
            </header>
            {aviso ? (
              <p className="bj-chat__aviso" role="alert">
                {aviso}
              </p>
            ) : null}
            <Hilo c={c} asesor={asesor} />
            <Composer
              key={c.chatId}
              c={c}
              asesor={asesor}
              onEnviar={(t) => bandeja.enviar(c.chatId, t)}
              onActivar={() => cambiarIa(true)}
            />
          </>
        ) : (
          <div className="bj-chat__none">
            <Inbox size={28} strokeWidth={1.5} aria-hidden="true" />
            <p>
              {chatId && !bandeja.loading
                ? 'Ese chat ya no está en la bandeja.'
                : 'Elegí un chat para ver la conversación.'}
            </p>
            <span>Ves lo que escribe cada cliente, lo que le contestó {asesor} y podés seguir vos.</span>
          </div>
        )}
      </section>

      {c && verDatos ? <Datos c={c} lead={lead} /> : null}
    </div>
  );
}
