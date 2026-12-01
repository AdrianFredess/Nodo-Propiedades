import { useEffect, useMemo, useState } from 'react';
import { config } from '../../shared/api/client';
import { EntrevistaFlow } from './EntrevistaFlow';

type Tono = 'profesional_cercano' | 'formal' | 'distendido';
type GuiaTipo = 'estilo' | 'preguntar_antes' | 'derivar';
type Umbral = 'conservador' | 'normal' | 'agresivo';
type MsgDeriv = 'te_paso' | 'ya_aviso' | 'te_contacta';

export interface BotConfig {
  tono: Tono;
  umbral_derivacion: Umbral;
  horario_humano_desde: string;
  horario_humano_hasta: string;
  mensaje_derivacion: MsgDeriv;
  vendedor_nombre: string;
  panel_base_url: string;
  inmobiliaria_nombre?: string;
  asesor_nombre?: string;
  zonas?: string[];
  operaciones?: string[];
  guias?: { tipo: GuiaTipo; texto: string }[];
  ejemplo_estilo?: string;
}

const DEFAULTS: BotConfig = {
  tono: 'profesional_cercano',
  umbral_derivacion: 'normal',
  horario_humano_desde: '09:00',
  horario_humano_hasta: '18:00',
  mensaje_derivacion: 'te_paso',
  vendedor_nombre: 'Adrian',
  panel_base_url: 'http://localhost:5173',
};

function formatVersion(id: string): string {
  // ids del historial: 2026-12-01T13-05-22-123Z.json (hora UTC)
  const m = id.match(/(\d{4})-(\d{2})-(\d{2})T(\d{2})-(\d{2})/);
  if (!m) return id.replace('.json', '');
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
  return `${d.getDate()}/${d.getMonth() + 1} a las ${d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}`;
}

function previewText(c: BotConfig): string {
  const tonoLabel =
    c.tono === 'formal'
      ? 'Formal: frases completas y trato de usted.'
      : c.tono === 'distendido'
        ? 'Distendido: corto y relajado, como un chat entre conocidos.'
        : 'Profesional y cercano: amable, claro y sin vueltas.';
  const umbralLabel =
    c.umbral_derivacion === 'conservador'
      ? 'Te pasa la charla solo cuando hace falta.'
      : c.umbral_derivacion === 'agresivo'
        ? 'Ante la menor duda, te avisa a vos.'
        : 'Te pasa los clientes listos y los casos delicados.';
  const msg =
    c.mensaje_derivacion === 'ya_aviso'
      ? `Dale, ya le aviso a ${c.vendedor_nombre} y te escribe por acá.`
      : c.mensaje_derivacion === 'te_contacta'
        ? `${c.vendedor_nombre} te va a escribir en un rato para seguir con esto.`
        : `Te paso con ${c.vendedor_nombre}, en un momento te escribe.`;
  return [
    `Cómo habla: ${tonoLabel}`,
    `Cuándo te pasa la charla: ${umbralLabel}`,
    `Tu horario de atención: ${c.horario_humano_desde} a ${c.horario_humano_hasta}`,
    `Cuando te pasa un cliente, le dice: “${msg}”`,
  ].join('\n');
}

function bridgeBase(): string {
  const fromEnv = String(import.meta.env.VITE_WS_BRIDGE_HTTP || '').trim();
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  return 'http://127.0.0.1:3099';
}

function panelHeaders(json = false): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  const token = String(import.meta.env.VITE_PANEL_API_TOKEN || '').trim();
  if (token) headers['X-Panel-Token'] = token;
  return headers;
}

export function ConfigBotPage() {
  const [cfg, setCfg] = useState<BotConfig>(DEFAULTS);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<{ id: string }[]>([]);
  const [entrevistaAbierta, setEntrevistaAbierta] = useState(false);
  const preview = useMemo(() => previewText(cfg), [cfg]);

  async function loadHistory() {
    try {
      const r = await fetch(`${bridgeBase()}/bot-config/history`, {
        headers: panelHeaders(),
      });
      const j = (await r.json()) as { items?: { id: string }[] };
      setHistory(j.items || []);
    } catch {
      setHistory([]);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`${bridgeBase()}/bot-config`, {
          headers: panelHeaders(),
        });
        const j = (await r.json()) as { config?: BotConfig };
        if (!cancelled && j.config) setCfg({ ...DEFAULTS, ...j.config });
      } catch {
        const raw = localStorage.getItem('nodo_bot_config');
        if (!cancelled && raw) {
          try {
            setCfg({ ...DEFAULTS, ...JSON.parse(raw) });
          } catch {
            /* ignore */
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
      if (!cancelled) void loadHistory();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    setStatus('Guardando…');
    localStorage.setItem('nodo_bot_config', JSON.stringify(cfg));
    try {
      const r = await fetch(`${bridgeBase()}/bot-config`, {
        method: 'POST',
        headers: panelHeaders(true),
        body: JSON.stringify(cfg),
      });
      const j = (await r.json()) as { ok?: boolean; note?: string; error?: string };
      if (!r.ok || !j.ok) {
        setStatus(j.error || 'No se pudo guardar en el bridge');
        return;
      }
      setStatus('Listo. Matías responde así desde el próximo mensaje.');
      void loadHistory();
    } catch {
      setStatus('Se guardó en esta computadora, pero el sistema no respondió. Revisá que esté todo prendido.');
    }
  }

  async function restore(id: string) {
    setStatus('Restaurando…');
    try {
      const r = await fetch(`${bridgeBase()}/bot-config/restore`, {
        method: 'POST',
        headers: panelHeaders(true),
        body: JSON.stringify({ id }),
      });
      const j = (await r.json()) as { ok?: boolean; config?: BotConfig; error?: string };
      if (!r.ok || !j.ok || !j.config) {
        setStatus('No se pudo volver a esa versión.');
        return;
      }
      setCfg({ ...DEFAULTS, ...j.config });
      localStorage.setItem('nodo_bot_config', JSON.stringify(j.config));
      setStatus('Restaurado. Matías usa esta config desde el próximo mensaje.');
      void loadHistory();
    } catch {
      setStatus('El sistema no respondió. Revisá que esté todo prendido.');
    }
  }

  if (loading) return <p className="muted">Cargando…</p>;

  if (entrevistaAbierta) {
    return (
      <EntrevistaFlow
        bridgeBase={bridgeBase()}
        baseConfig={{ ...cfg }}
        onCancel={() => setEntrevistaAbierta(false)}
        onSaved={(msg) => {
          setStatus(msg);
          setEntrevistaAbierta(false);
          void loadHistory();
        }}
      />
    );
  }

  return (
    <div className="config-bot">
      <header className="config-bot__head">
        <h1>Configurar a Matías</h1>
        <p>
          Cómo atiende a tus clientes y cuándo te los pasa. Los precios y la disponibilidad
          salen siempre de tus propiedades: estas opciones no los cambian.
        </p>
        {config.useMock ? (
          <p className="muted">Modo demostración: los cambios se guardan igual.</p>
        ) : null}
        <button
          type="button"
          className="btn btn--accent"
          onClick={() => setEntrevistaAbierta(true)}
        >
          Enseñarle con una entrevista
        </button>
      </header>

      <div className="config-bot__grid">
        <section className="config-bot__form">
          <fieldset>
            <legend>Cómo habla</legend>
            {(
              [
                ['profesional_cercano', 'Profesional cercano'],
                ['formal', 'Formal'],
                ['distendido', 'Distendido'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="tono"
                  checked={cfg.tono === value}
                  onChange={() => setCfg((c) => ({ ...c, tono: value }))}
                />
                {label}
              </label>
            ))}
          </fieldset>

          <fieldset>
            <legend>Cuándo te pasa la charla</legend>
            {(
              [
                ['conservador', 'Solo cuando hace falta'],
                ['normal', 'Clientes listos y casos delicados'],
                ['agresivo', 'Ante cualquier duda'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="umbral"
                  checked={cfg.umbral_derivacion === value}
                  onChange={() =>
                    setCfg((c) => ({ ...c, umbral_derivacion: value }))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>

          <fieldset>
            <legend>Tu horario de atención</legend>
            <label>
              Desde
              <input
                type="time"
                value={cfg.horario_humano_desde}
                onChange={(e) =>
                  setCfg((c) => ({
                    ...c,
                    horario_humano_desde: e.target.value,
                  }))
                }
              />
            </label>
            <label>
              Hasta
              <input
                type="time"
                value={cfg.horario_humano_hasta}
                onChange={(e) =>
                  setCfg((c) => ({
                    ...c,
                    horario_humano_hasta: e.target.value,
                  }))
                }
              />
            </label>
          </fieldset>

          <fieldset>
            <legend>Qué le dice al cliente cuando te lo pasa</legend>
            {(
              [
                ['te_paso', 'Te paso con [nombre]…'],
                ['ya_aviso', 'Ya le aviso a [nombre]…'],
                ['te_contacta', '[nombre] te va a escribir…'],
              ] as const
            ).map(([value, label]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="msg"
                  checked={cfg.mensaje_derivacion === value}
                  onChange={() =>
                    setCfg((c) => ({ ...c, mensaje_derivacion: value }))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>

          <label>
            Tu nombre (así te nombra Matías)
            <input
              type="text"
              value={cfg.vendedor_nombre}
              onChange={(e) =>
                setCfg((c) => ({ ...c, vendedor_nombre: e.target.value }))
              }
            />
          </label>

          <button type="button" className="btn btn--primary" onClick={() => void save()}>
            Guardar cambios
          </button>
          {history.length > 0 ? (
            <div>
              <h2>Versiones anteriores (para volver atrás)</h2>
              <ul>
                {history.slice(0, 8).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => void restore(item.id)}
                    >
                      Volver a la del {formatVersion(item.id)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {status ? <p className="config-bot__status">{status}</p> : null}
        </section>

        <aside className="config-bot__preview">
          <h2>Así va a atender</h2>
          <pre>{preview}</pre>
        </aside>
      </div>
    </div>
  );
}
