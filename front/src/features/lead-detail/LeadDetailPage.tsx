import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  BellOff,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  Flame,
  Images,
  MessageCircle,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  emitRealtime,
  sendTelegramBroadcast,
  sendWhatsAppMessage,
  updateLeadSeguimiento,
  type Visita,
} from '../../shared/api/client';
import {
  buildAgendaMessage,
  buildFichasMessage,
  primaryPhotoUrl,
} from '../../shared/lib/fichaMessage';
import { CANAL_LABEL, TEMPERATURA_LABEL } from '../../shared/lib/labels';
import { ETAPAS, normalizeEtapa, seguimientoParaEtapa, type Etapa } from '../../shared/lib/etapas';
import { CanalChip } from '../../shared/ui/CanalChip';
import { buildLeadResumenLine, formatPresupuesto } from '../../shared/lib/leadResumen';
import { siguientePaso } from '../../shared/lib/siguientePaso';
import { relativeTimeFrom } from '../../shared/lib/time';
import type { AppendChatMessageInput } from '../../shared/hooks/useLeads';
import type { Lead, Propiedad } from '../../shared/types/lead';
import { ChatMessages } from './ChatMessages';
import { armarActividad, type Actividad } from './actividad';

interface LeadDetailPageProps {
  lead: Lead | undefined;
  loading?: boolean;
  highlightKeys?: Set<string>;
  onClearHighlight?: () => void;
  appendChatMessage?: (input: AppendChatMessageInput) => boolean;
  onLeadPatch?: (leadId: string, patch: Partial<Lead>) => void;
  propiedades?: Propiedad[];
  visitas?: Visita[];
}

const PROP_ID_RE = /\b(MZA-\d{3})\b/gi;

function extractPropiedadesVistas(lead: Lead): string[] {
  const ids = new Set<string>();
  if (lead.propiedadId) ids.add(lead.propiedadId.toUpperCase());
  const ref = lead.propiedadReferencia || '';
  const refMatch = ref.match(/\b(MZA-\d{3})\b/i);
  if (refMatch) ids.add(refMatch[0].toUpperCase());
  try {
    const parsed = JSON.parse(ref);
    if (parsed?.id) ids.add(String(parsed.id).toUpperCase());
  } catch {
    /* no es JSON */
  }
  for (const h of lead.historial) {
    const blob = `${h.mensajeCliente} ${h.respuestaBot}`;
    const re = new RegExp(PROP_ID_RE.source, PROP_ID_RE.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(blob)) !== null) ids.add(m[0].toUpperCase());
  }
  return [...ids];
}

function operacionLabel(op: string): string {
  const o = op.trim().toLowerCase();
  if (!o) return 'Sin definir';
  if (o.includes('alquil')) return 'Alquiler';
  if (o.includes('compr') || o.includes('venta')) return 'Compra';
  return op;
}

function precioCorto(p: Propiedad | undefined, id: string): string {
  if (p?.precioUsd) {
    return 'USD ' + new Intl.NumberFormat('es-AR').format(p.precioUsd);
  }
  return p?.precio || id;
}

function ActividadIcon({ tipo }: { tipo: Actividad['tipo'] }) {
  if (tipo === 'temperatura') return <Flame size={12} />;
  if (tipo === 'fichas') return <Images size={12} />;
  if (tipo === 'visita') return <CalendarDays size={12} />;
  if (tipo === 'visita_ok') return <CalendarCheck size={12} />;
  if (tipo === 'panel') return <Send size={12} />;
  return <MessageCircle size={12} />;
}

export function LeadDetailPage({
  lead,
  loading = false,
  highlightKeys,
  onClearHighlight,
  appendChatMessage,
  onLeadPatch,
  propiedades = [],
  visitas = [],
}: LeadDetailPageProps) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);

  const propiedadesVistas = useMemo(
    () => (lead ? extractPropiedadesVistas(lead) : []),
    [lead],
  );
  const actividad = useMemo(
    () => (lead ? armarActividad(lead, visitas) : []),
    [lead, visitas],
  );

  const clearHighlight = useCallback(() => {
    onClearHighlight?.();
  }, [onClearHighlight]);

  if (!lead && loading) {
    return <div className="empty-state">Cargando…</div>;
  }

  if (!lead) {
    return (
      <div className="page-frame page-frame--detail">
        <header className="page-head page-head--compact">
          <div>
            <h1>No encontramos a este cliente</h1>
            <p>Puede que lo hayan archivado. Volvé a la lista de clientes.</p>
          </div>
        </header>
        <Link className="btn btn--ghost btn--sm" to="/app/pipeline">
          Ver clientes
        </Link>
      </div>
    );
  }

  const canSendTelegram = lead.canalOrigen === 'telegram' && Boolean(lead.chatId);
  const canSendWhatsApp = lead.canalOrigen === 'whatsapp' && Boolean(lead.chatId);
  const canSend = canSendTelegram || canSendWhatsApp;
  const botPaused = Boolean(lead.botPaused || lead.temperatura === 'caliente');
  const etapa = normalizeEtapa(lead.status);
  const presupuesto = formatPresupuesto(lead.presupuesto);

  function flash(msg: string) {
    setOkMsg(msg);
    window.setTimeout(() => setOkMsg(null), 2600);
  }

  async function handleSend(overrideText?: string) {
    const body = (overrideText ?? text).trim();
    if (!body) {
      setError('Escribí un mensaje.');
      return;
    }
    if (!canSend || !lead) {
      setError('Desde el panel todavía no se puede escribir por este canal.');
      return;
    }
    setSending(true);
    setError(null);
    try {
      const result = canSendTelegram
        ? await sendTelegramBroadcast({ chat_ids: [lead.chatId], text: body })
        : await sendWhatsAppMessage({ chatId: lead.chatId, text: body });
      if (!result.ok) {
        setError('No se pudo enviar el mensaje. Probá de nuevo.');
        return;
      }
      appendChatMessage?.({
        leadId: lead.id,
        chatId: lead.chatId,
        text: body,
        side: 'bot',
        source: 'panel',
      });
      void emitRealtime('chat.message', {
        chatId: lead.chatId,
        leadId: lead.id,
        text: body,
        side: 'bot',
        source: canSendTelegram ? 'panel' : 'panel-wa',
      });
      flash('Mensaje enviado');
      if (!overrideText) setText('');
    } catch {
      setError('Sin conexión con el sistema. Probá de nuevo.');
    } finally {
      setSending(false);
    }
  }

  async function handleEtapa(next: Etapa) {
    if (!lead?.chatId || next === etapa) return;
    setSaving(true);
    setError(null);
    const seguimiento = seguimientoParaEtapa(next);
    try {
      const result = await updateLeadSeguimiento({
        chatId: lead.chatId,
        status: next,
        estadoSeguimiento: seguimiento,
      });
      if (!result.ok) {
        setError('No se pudo guardar la etapa. Probá de nuevo.');
        return;
      }
      onLeadPatch?.(lead.id, {
        status: next,
        ...(seguimiento ? { estadoSeguimiento: seguimiento } : {}),
      });
      flash(next === 'ganado' ? '¡Felicitaciones por la operación!' : 'Etapa actualizada');
    } catch {
      setError('Sin conexión con el sistema. Probá de nuevo.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePausarRecordatorios() {
    if (!lead?.chatId) return;
    setSaving(true);
    setError(null);
    try {
      const result = await updateLeadSeguimiento({
        chatId: lead.chatId,
        estadoSeguimiento: 'respondido',
      });
      if (!result.ok) {
        setError('No se pudo guardar. Probá de nuevo.');
        return;
      }
      onLeadPatch?.(lead.id, { estadoSeguimiento: 'respondido' });
      flash('Matías no le va a mandar más recordatorios');
    } finally {
      setSaving(false);
    }
  }

  const paso = siguientePaso({
    status: lead.status,
    tipoOperacion: lead.tipoOperacion,
    zona: lead.zona,
    presupuesto: lead.presupuesto,
    temperatura: lead.temperatura,
    botPaused: lead.botPaused,
    handoff: lead.handoff,
  });

  const recordatoriosActivos =
    lead.estadoSeguimiento === 'ninguno' || lead.estadoSeguimiento === 'enviado_1';

  return (
    <div className="lead2">
      <header className="lead2__head">
        <div style={{ minWidth: 0 }}>
          <Link to="/app/pipeline" className="lead2__back">
            <ArrowLeft size={15} aria-hidden="true" /> Clientes
          </Link>
          <h1 className="lead2__name">{lead.nombre || 'Cliente'}</h1>
          <p className="lead2__summary">
            {buildLeadResumenLine({
              operacion: lead.tipoOperacion,
              zona: lead.zona,
              presupuesto: lead.presupuesto,
            })}
          </p>
          <div className="lead2__chips">
            <CanalChip canal={lead.canalOrigen} />
            <span className={`chip chip--sm chip--${lead.temperatura}`}>
              {TEMPERATURA_LABEL[lead.temperatura]}
            </span>
            {etapa !== 'abierto' ? (
              <span
                className={`chip chip--sm chip--stage${etapa === 'ganado' ? ' chip--stage-ganado' : etapa === 'perdido' ? ' chip--stage-perdido' : ''}`}
              >
                {ETAPAS.find((e) => e.id === etapa)?.label}
              </span>
            ) : null}
            <span>Último mensaje {relativeTimeFrom(lead.ultimaActualizacion).toLowerCase()}</span>
          </div>
          {paso.paso && !(botPaused && etapa === 'abierto') ? (
            <p className={`lead2__next${paso.aVos ? ' is-you' : ''}`}>
              <span className="lead2__next-label">{paso.aVos ? 'Te toca' : 'Siguiente paso'}</span>
              {paso.paso}
            </p>
          ) : null}
        </div>
      </header>

      {botPaused && etapa === 'abierto' ? (
        <div className="handoff2" role="status">
          <div>
            <strong>Te toca a vos.</strong>
            <p>
              Matías detectó que este cliente está listo y te lo pasó. Escribile desde acá o llamalo.
            </p>
          </div>
          {canSend ? (
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={sending}
              onClick={() =>
                void handleSend(
                  buildAgendaMessage('', {
                    chatId: lead.chatId,
                    nombre: lead.nombre,
                    canal: lead.canalOrigen,
                  }),
                )
              }
            >
              <CalendarDays size={15} /> Mandarle horarios de visita
            </button>
          ) : null}
        </div>
      ) : null}

      {error ? <div className="error-banner error-banner--compact">{error}</div> : null}
      {okMsg ? <div className="success-banner success-banner--compact">{okMsg}</div> : null}

      <div className="lead2__body">
        <aside className="lead2__side">
          <section className="panel-card lead2__card">
            <h2 className="lead2__card-title">Lo que busca</h2>
            <dl className="facts">
              <div>
                <dt>Operación</dt>
                <dd>{operacionLabel(lead.tipoOperacion)}</dd>
              </div>
              <div>
                <dt>Zona</dt>
                <dd>{lead.zona || 'Sin definir'}</dd>
              </div>
              <div>
                <dt>Presupuesto</dt>
                <dd>{presupuesto || 'Sin definir'}</dd>
              </div>
              <div>
                <dt>Canal</dt>
                <dd>{CANAL_LABEL[lead.canalOrigen]}</dd>
              </div>
            </dl>
          </section>

          <section className="panel-card lead2__card">
            <h2 className="lead2__card-title">Etapa</h2>
            <div className="stages" role="group" aria-label="Etapa del cliente">
              {ETAPAS.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  className={`stage-btn${etapa === e.id ? ' is-active' : ''}${e.id === 'perdido' ? ' is-lost' : ''}`}
                  aria-pressed={etapa === e.id}
                  disabled={saving}
                  onClick={() => void handleEtapa(e.id)}
                >
                  {e.id === 'ganado' ? <CheckCircle2 size={15} aria-hidden="true" /> : null}
                  {e.label}
                </button>
              ))}
            </div>
          </section>

          <section className="panel-card lead2__card">
            <h2 className="lead2__card-title">Acciones rápidas</h2>
            <div className="quick-actions">
              {canSend && propiedadesVistas.length > 0 ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={sending}
                  onClick={() => void handleSend(buildFichasMessage(propiedadesVistas))}
                >
                  <Images size={15} /> Reenviar las fichas que vio
                </button>
              ) : null}
              {canSend ? (
                <button
                  type="button"
                  className="btn btn--sm"
                  disabled={sending}
                  onClick={() =>
                    void handleSend(
                      buildAgendaMessage('', {
                        chatId: lead.chatId,
                        nombre: lead.nombre,
                        canal: lead.canalOrigen,
                      }),
                    )
                  }
                >
                  <CalendarDays size={15} /> Mandarle horarios de visita
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn--sm"
                disabled={saving || !recordatoriosActivos}
                onClick={() => void handlePausarRecordatorios()}
              >
                <BellOff size={15} />
                {recordatoriosActivos ? 'Frenar recordatorios automáticos' : 'Recordatorios frenados'}
              </button>
            </div>
          </section>

          {propiedadesVistas.length > 0 ? (
            <section className="panel-card lead2__card">
              <h2 className="lead2__card-title">Propiedades que vio</h2>
              {propiedadesVistas.slice(0, 4).map((id) => {
                const p = propiedades.find((x) => x.id.toUpperCase() === id);
                const foto = primaryPhotoUrl(id);
                return (
                  <Link key={id} to={`/app/catalogo/${encodeURIComponent(id)}`} className="prop-mini">
                    {foto ? (
                      <img className="prop-mini__img" src={foto} alt="" loading="lazy" />
                    ) : (
                      <span className="prop-mini__img" />
                    )}
                    <span>
                      <span className="prop-mini__title" style={{ display: 'block' }}>
                        {p?.titulo || p?.tipo || id}
                      </span>
                      <span className="prop-mini__price">
                        {precioCorto(p, id)}
                        {p?.zona ? ` · ${p.zona}` : ''}
                      </span>
                    </span>
                  </Link>
                );
              })}
            </section>
          ) : null}

          {actividad.length > 0 ? (
            <section className="panel-card lead2__card">
              <h2 className="lead2__card-title">
                <Sparkles size={12} aria-hidden="true" /> Actividad
              </h2>
              <ol className="timeline">
                {actividad.map((a) => (
                  <li key={a.key} className="timeline__item">
                    <span
                      className={`timeline__dot${a.tipo === 'temperatura' ? ' timeline__dot--hot' : a.tipo === 'visita_ok' ? ' timeline__dot--ok' : ''}`}
                      aria-hidden="true"
                    >
                      <ActividadIcon tipo={a.tipo} />
                    </span>
                    <span>
                      <span className="timeline__text" style={{ display: 'block' }}>
                        {a.texto}
                      </span>
                      {a.fecha ? (
                        <span className="timeline__when">
                          {a.fecha.toLocaleString('es-AR', {
                            weekday: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </aside>

        <section className="panel-card lead2__chat detail-main--chat">
          <ChatMessages
            leadKey={lead.id}
            leadName={lead.nombre}
            canalLabel={CANAL_LABEL[lead.canalOrigen]}
            historial={lead.historial}
            fallbackMessage={lead.lastMessage}
            highlightKeys={highlightKeys}
            onConsumedHighlight={clearHighlight}
          />
          {canSend ? (
            <div className="composer">
              <div style={{ flex: 1 }}>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={`Escribile a ${lead.nombre || 'el cliente'} por ${CANAL_LABEL[lead.canalOrigen]}…`}
                  aria-label="Mensaje"
                  rows={2}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                />
                <p className="composer__hint">Enter para enviar · Shift + Enter para otra línea</p>
              </div>
              <button
                type="button"
                className="btn btn--primary"
                disabled={sending || !text.trim()}
                onClick={() => void handleSend()}
              >
                <Send size={15} /> {sending ? 'Enviando…' : 'Enviar'}
              </button>
            </div>
          ) : (
            <p className="composer__hint" style={{ padding: '0.7rem 1rem' }}>
              Desde el panel todavía no se puede escribir por {CANAL_LABEL[lead.canalOrigen]}.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
