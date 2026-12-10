import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { actualizarVisita, type Visita } from '../../shared/api/client';
import type { Lead } from '../../shared/types/lead';
import { visitaDate } from './useAgenda';

interface AgendaPageProps {
  leads: Lead[];
  visitas: Visita[];
  loading: boolean;
  error: string | null;
  onPatch: (slotId: string, patch: Partial<Visita>) => void;
  onRefresh: () => void;
}

const DIAS_SEMANA = 6; // lunes a sábado

function lunesDe(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // 0 = lunes
  x.setDate(x.getDate() - dow);
  return x;
}

function mismaFecha(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function AgendaPage({ leads, visitas, loading, error, onPatch, onRefresh }: AgendaPageProps) {
  const [semana, setSemana] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const hoy = new Date();
  const lunes = useMemo(() => {
    const l = lunesDe(new Date());
    l.setDate(l.getDate() + semana * 7);
    return l;
  }, [semana]);

  const dias = useMemo(() => {
    return Array.from({ length: DIAS_SEMANA }, (_, i) => {
      const d = new Date(lunes);
      d.setDate(lunes.getDate() + i);
      const turnos = visitas
        .map((v) => ({ v, at: visitaDate(v) }))
        .filter((x): x is { v: Visita; at: Date } => x.at !== null && mismaFecha(x.at, d))
        .sort((a, b) => a.at.getTime() - b.at.getTime())
        .map((x) => x.v);
      return { d, turnos };
    });
  }, [lunes, visitas]);

  const pedidas = visitas.filter((v) => v.estado === 'a_confirmar').length;
  const rango = `${dias[0].d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })} al ${dias[DIAS_SEMANA - 1].d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })}`;

  async function accion(v: Visita, tipo: 'confirmar' | 'cancelar') {
    setBusy(v.slotId);
    setAviso(null);
    const res = await actualizarVisita({ slotId: v.slotId, accion: tipo });
    setBusy(null);
    if (!res.ok) {
      setAviso('No se pudo guardar el cambio. Probá de nuevo.');
      return;
    }
    if (tipo === 'confirmar') {
      onPatch(v.slotId, { estado: 'confirmado' });
      setAviso(`Visita de ${v.nombre || 'el cliente'} confirmada. Le avisamos por chat.`);
    } else {
      onPatch(v.slotId, { estado: 'libre', nombre: '', chatId: '', telefono: '', propiedad: '' });
      setAviso('Turno liberado.');
    }
    window.setTimeout(() => setAviso(null), 3500);
    onRefresh();
  }

  return (
    <div className="agenda">
      <header className="page-head page-head--compact">
        <div>
          <h1>Agenda de visitas</h1>
          <p className="page-head__subtitle">
            Los clientes eligen el horario desde el chat con Matías. Vos confirmás acá.
            {pedidas > 0 ? ` Tenés ${pedidas} ${pedidas === 1 ? 'visita' : 'visitas'} por confirmar.` : ''}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-label="Semana anterior"
            onClick={() => setSemana((s) => s - 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontWeight: 600, fontSize: '0.9rem', minWidth: '13rem', textAlign: 'center' }}>
            {semana === 0 ? 'Esta semana' : semana === 1 ? 'La semana que viene' : rango}
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-label="Semana siguiente"
            onClick={() => setSemana((s) => s + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </header>

      {error ? <div className="notice-banner">{error}</div> : null}
      {aviso ? <div className="success-banner success-banner--compact" style={{ marginBottom: '0.7rem' }}>{aviso}</div> : null}

      <div className="agenda__legend" style={{ marginBottom: '0.7rem' }}>
        <span>
          <i style={{ background: 'var(--np-ok-bg)', border: '1px solid #bfe0cf' }} />
          Confirmada
        </span>
        <span>
          <i style={{ background: 'var(--np-warm-bg)', border: '1px solid var(--np-warm-line)' }} />
          Por confirmar
        </span>
        <span>
          <i style={{ border: '1px dashed var(--np-line-strong)' }} />
          Libre
        </span>
      </div>

      {loading && visitas.length === 0 ? (
        <div className="empty-state">Cargando agenda…</div>
      ) : (
        <div className="agenda__week">
          {dias.map(({ d, turnos }) => (
            <section
              key={d.toISOString()}
              className={`agenda__day${mismaFecha(d, hoy) ? ' is-today' : ''}`}
              aria-label={d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })}
            >
              <div className="agenda__day-head">
                <span className="agenda__day-name">
                  {mismaFecha(d, hoy) ? 'Hoy' : d.toLocaleDateString('es-AR', { weekday: 'long' })}
                </span>
                <span className="agenda__day-date">
                  {d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short' })}
                </span>
              </div>
              {turnos.length === 0 ? (
                <p className="block__empty" style={{ fontSize: '0.8rem' }}>
                  Sin turnos cargados.
                </p>
              ) : (
                turnos.map((v) => {
                  const lead = v.chatId ? leads.find((l) => l.chatId === v.chatId) : undefined;
                  return (
                    <div key={v.slotId} className={`slot slot--${v.estado}`}>
                      <span className="slot__time">{v.hora}</span>
                      {v.estado === 'libre' ? (
                        <span> · Libre</span>
                      ) : (
                        <>
                          {lead ? (
                            <Link className="slot__who" to={`/app/leads/${encodeURIComponent(lead.id)}`}>
                              {v.nombre || lead.nombre || 'Cliente'}
                            </Link>
                          ) : (
                            <span className="slot__who">{v.nombre || 'Cliente'}</span>
                          )}
                          {v.propiedad ? <span>{v.propiedad}</span> : null}
                          <div className="slot__actions">
                            {v.estado === 'a_confirmar' ? (
                              <button
                                type="button"
                                className="btn btn--primary"
                                disabled={busy === v.slotId}
                                onClick={() => void accion(v, 'confirmar')}
                              >
                                Confirmar
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn--ghost"
                              disabled={busy === v.slotId}
                              onClick={() => void accion(v, 'cancelar')}
                            >
                              Liberar
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
