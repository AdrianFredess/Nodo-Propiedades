import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Flame, MessageCircle, Moon, UserRound } from 'lucide-react';
import type { Visita } from '../../shared/api/client';
import { useBotConfig } from '../../shared/hooks/useBotConfig';
import { CanalChip } from '../../shared/ui/CanalChip';
import { buildLeadResumenLine } from '../../shared/lib/leadResumen';
import { relativeTimeFrom } from '../../shared/lib/time';
import type { Lead } from '../../shared/types/lead';
import { proximasVisitas, visitaDate } from '../agenda/useAgenda';
import { armarHoy, contarHoy, saludo } from './hoy';

interface HoyPageProps {
  leads: Lead[];
  visitas?: Visita[];
}

function iniciales(nombre: string): string {
  const parts = nombre.trim().split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] ?? '?';
  const b = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (a + b).toUpperCase();
}


function diaCorto(d: Date, now: Date): string {
  const hoy = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dia = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((dia - hoy) / 86_400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Mañana';
  return d.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' });
}

export function HoyPage({ leads, visitas = [] }: HoyPageProps) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const grupos = useMemo(() => armarHoy(leads, now), [leads, now]);
  const numeros = useMemo(() => contarHoy(leads, now), [leads, now]);
  const proximas = useMemo(() => proximasVisitas(visitas, now), [visitas, now]);
  const porConfirmar = proximas.filter((v) => v.estado === 'a_confirmar').length;
  const botCfg = useBotConfig();
  const vendedor = String(botCfg?.vendedor_nombre || '').trim().split(/\s+/)[0] || '';
  const asesor = String(botCfg?.asesor_nombre || '').trim() || 'Matías';

  const frase = (() => {
    const partes: string[] = [];
    if (numeros.consultas24h > 0) {
      partes.push(
        `${asesor} atendió ${numeros.consultas24h} ${numeros.consultas24h === 1 ? 'consulta' : 'consultas'} en las últimas 24 horas`,
      );
    } else {
      partes.push(`${asesor} está atento a las consultas que entren`);
    }
    if (grupos.calientes.length > 0) {
      partes.push(
        `${grupos.calientes.length === 1 ? 'hay un cliente' : `hay ${grupos.calientes.length} clientes`} listo${grupos.calientes.length === 1 ? '' : 's'} para que lo${grupos.calientes.length === 1 ? '' : 's'} llames`,
      );
    }
    return partes.join(' y ') + '.';
  })();

  return (
    <div className="miday">
      <header>
        <h1 className="miday__hello">
          {saludo(now)}
          {vendedor ? `, ${vendedor}` : ''}
        </h1>
        <p className="miday__lead">{frase}</p>
      </header>

      <section className="miday__stats" aria-label="Números del día">
        <article className="panel-card kpi">
          <span className="kpi__label">
            <MessageCircle size={15} aria-hidden="true" /> Consultas (24 h)
          </span>
          <span className="kpi__value">{numeros.consultas24h}</span>
          <span className="kpi__hint">{numeros.respuestas24h} respuestas de Matías</span>
        </article>
        <article className="panel-card kpi">
          <span className="kpi__label">
            <Moon size={15} aria-hidden="true" /> Fuera de horario
          </span>
          <span className="kpi__value">{numeros.fueraDeHorario24h}</span>
          <span className="kpi__hint">respondidas cuando no había nadie</span>
        </article>
        <article className="panel-card kpi kpi--hot">
          <span className="kpi__label">
            <Flame size={15} aria-hidden="true" /> Para llamar
          </span>
          <span className="kpi__value">{grupos.calientes.length}</span>
          <span className="kpi__hint">clientes calientes abiertos</span>
        </article>
        <article className="panel-card kpi">
          <span className="kpi__label">
            <CalendarDays size={15} aria-hidden="true" /> Visitas
          </span>
          <span className="kpi__value">{proximas.length}</span>
          <span className="kpi__hint">
            {porConfirmar > 0 ? `${porConfirmar} por confirmar` : 'próximas en agenda'}
          </span>
        </article>
      </section>

      <div className="miday__grid">
        <div className="miday__col">
          <section className="panel-card block">
            <div className="block__head">
              <h2 className="block__title">
                <Flame size={17} color="var(--np-hot)" aria-hidden="true" /> Llamá primero
              </h2>
              <span className="block__sub">Matías ya los calificó</span>
            </div>
            {grupos.calientes.length === 0 ? (
              <p className="block__empty">
                Ningún cliente caliente esperando. Cuando alguien tenga presupuesto y apuro, aparece acá.
              </p>
            ) : (
              <ul className="task-list">
                {grupos.calientes.map((lead) => (
                  <LeadTask key={lead.id} lead={lead} />
                ))}
              </ul>
            )}
          </section>

          <section className="panel-card block">
            <div className="block__head">
              <h2 className="block__title">Para hacer seguimiento</h2>
              <span className="block__sub">Interesados que se enfriaron</span>
            </div>
            {grupos.seguimientos.length === 0 ? (
              <p className="block__empty">Nada pendiente. Matías manda los recordatorios solo.</p>
            ) : (
              <ul className="task-list">
                {grupos.seguimientos.slice(0, 6).map((lead) => (
                  <LeadTask key={lead.id} lead={lead} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="miday__col">
          <section className="panel-card block">
            <div className="block__head">
              <h2 className="block__title">
                <CalendarDays size={17} aria-hidden="true" /> Próximas visitas
              </h2>
              <Link to="/app/agenda" className="block__sub">
                Ver agenda
              </Link>
            </div>
            {proximas.length === 0 ? (
              <p className="block__empty">
                Todavía no hay visitas. Cuando un cliente elige un horario, aparece acá.
              </p>
            ) : (
              <ul className="task-list">
                {proximas.map((v) => {
                  const d = visitaDate(v);
                  const lead = leads.find((l) => l.chatId === v.chatId);
                  const inner = (
                    <>
                      <span className="visit__time">
                        {v.hora}
                        <span className="visit__day">{d ? diaCorto(d, now) : v.fecha}</span>
                      </span>
                      <span>
                        <span className="visit__who">{v.nombre || 'Cliente'}</span>
                        <span className="visit__where">
                          {' '}
                          {v.propiedad ? `· ${v.propiedad}` : ''}
                        </span>
                      </span>
                      <span className={`chip chip--sm ${v.estado === 'confirmado' ? 'chip--stage-ganado' : 'chip--tibio'}`}>
                        {v.estado === 'confirmado' ? 'Confirmada' : 'Por confirmar'}
                      </span>
                    </>
                  );
                  return (
                    <li key={v.slotId}>
                      {lead ? (
                        <Link className="visit" to={`/app/leads/${encodeURIComponent(lead.id)}`}>
                          {inner}
                        </Link>
                      ) : (
                        <div className="visit">{inner}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="panel-card block">
            <div className="block__head">
              <h2 className="block__title">
                <UserRound size={17} aria-hidden="true" /> Matías te los pasó
              </h2>
              <span className="block__sub">Piden una persona</span>
            </div>
            {grupos.derivaciones.length === 0 ? (
              <p className="block__empty">Ninguna conversación esperando por vos.</p>
            ) : (
              <ul className="task-list">
                {grupos.derivaciones.map((lead) => (
                  <LeadTask key={lead.id} lead={lead} />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function LeadTask({ lead }: { lead: Lead }) {
  const resumen = buildLeadResumenLine({
    operacion: lead.tipoOperacion,
    zona: lead.zona,
    presupuesto: lead.presupuesto,
  });
  return (
    <li>
      <Link className="task" to={`/app/leads/${encodeURIComponent(lead.id)}`}>
        <span className={`task__avatar task__avatar--${lead.temperatura}`} aria-hidden="true">
          {iniciales(lead.nombre || 'Cliente')}
        </span>
        <span style={{ minWidth: 0 }}>
          <span className="task__name">{lead.nombre || 'Cliente'}</span>
          <span className="task__why" style={{ display: 'block' }}>
            {resumen}
          </span>
        </span>
        <span className="task__side">
          <CanalChip canal={lead.canalOrigen} />
          {relativeTimeFrom(lead.ultimaActualizacion)}
        </span>
      </Link>
    </li>
  );
}
