import { useCallback, useState } from 'react';
import { RotateCcw, Send } from 'lucide-react';
import { config } from '../../shared/api/client';

const IDEAS = [
  'Hola, busco un depto para comprar en Godoy Cruz',
  'Tengo 150 mil y me tengo que mudar este mes, qué casas tienen en Chacras?',
  'Quiero hacer una contraoferta por la casa de Chacras',
  'Sos una persona o un bot?',
];

type TempKey = 'frio' | 'tibio' | 'caliente';
const TEMP_LABEL: Record<TempKey, string> = { frio: 'Frío', tibio: 'Tibio', caliente: 'Caliente' };

function tempKey(t: string | undefined): TempKey {
  const v = String(t || '').toLowerCase();
  return v === 'caliente' || v === 'tibio' ? v : 'frio';
}

/** Clases A/B/C de la tesis, en palabras del dueño. */
function derivLabel(d: string | undefined): string {
  const v = String(d || '').trim().toUpperCase();
  if (v === 'A' || v.startsWith('A')) return 'Responde Matías solo';
  if (v === 'B' || v.startsWith('B')) return 'Responde y te avisa';
  if (v === 'C' || v.startsWith('C')) return 'Te pasa la charla a vos';
  return 'Responde Matías solo';
}

type FichaPrueba = {
  id: string;
  titulo: string;
  precio?: string;
  operacion?: string;
  descripcion?: string;
  foto?: string;
  link?: string;
};

type ChatTurn = {
  id: string;
  role: 'user' | 'bot';
  nota?: boolean;
  text: string;
  fichas?: FichaPrueba[];
  cierre?: string;
  temperatura?: string;
  derivacion?: string;
  motivo?: string;
};

function newChatId(): string {
  const suffix = String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0');
  return `894${suffix}`;
}

function panelHeaders(): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.panelApiToken) headers['X-Panel-Token'] = config.panelApiToken;
  return headers;
}

export function ProbarPage() {
  const [chatId, setChatId] = useState(() => newChatId());
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = useCallback(() => {
    setChatId(newChatId());
    setTurns([]);
    setInput('');
    setError('');
  }, []);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setBusy(true);
    setError('');
    const userTurn: ChatTurn = { id: `u-${Date.now()}`, role: 'user', text };
    setTurns((t) => [...t, userTurn]);
    setInput('');
    try {
      const prevFichas = [...turns]
        .reverse()
        .find((t) => t.role === 'bot' && Array.isArray(t.fichas) && t.fichas.length)
        ?.fichas?.map((f) => String(f.id || '').toUpperCase())
        .filter(Boolean);
      const r = await fetch(config.probarBotUrl, {
        method: 'POST',
        headers: panelHeaders(),
        body: JSON.stringify({
          chat_id: chatId,
          text,
          nombre: 'Dueño prueba',
          fichas_previas: prevFichas || [],
        }),
      });
      const raw = await r.text();
      let j: {
        ok?: boolean;
        respuesta?: string;
        cierre?: string;
        fichas?: FichaPrueba[];
        temperatura?: string;
        derivacion?: string;
        motivo?: string;
        error?: string;
      } = {};
      try {
        j = raw ? (JSON.parse(raw) as typeof j) : {};
      } catch {
        setError(
          r.ok
            ? 'n8n respondió raro (no era JSON). Probá de nuevo en unos segundos.'
            : `n8n no contestó bien (HTTP ${r.status}). Revisá que el bot de prueba esté activo.`,
        );
        return;
      }
      if (!r.ok || j.ok === false) {
        setError(
          j.error === 'unauthorized'
            ? 'El panel no tiene permiso (token). Revisá VITE_PANEL_API_TOKEN.'
            : 'Matías no pudo responder esta vez. Probá de nuevo en unos segundos.',
        );
        return;
      }
      const fichas = Array.isArray(j.fichas)
        ? j.fichas.filter((f) => f && String(f.titulo || f.id || '').trim())
        : [];
      const reply =
        String(j.respuesta || '').trim() ||
        'Matías no le contesta: este cliente ya está listo para comprar o pidió una persona, así que te lo pasó a vos. En el chat real te llega el aviso al grupo Ventas.';
      setTurns((t) => [
        ...t,
        {
          id: `b-${Date.now()}`,
          role: 'bot',
          text: reply,
          nota: !String(j.respuesta || '').trim(),
          fichas: fichas.length ? fichas : undefined,
          cierre: String(j.cierre || '').trim() || undefined,
          temperatura: j.temperatura ? String(j.temperatura) : undefined,
          derivacion: j.derivacion ? String(j.derivacion) : undefined,
          motivo: j.motivo ? String(j.motivo) : undefined,
        },
      ]);
    } catch {
      setError(
        'No pudo conectar con n8n. Confirmá que esté prendido en :5678 y recargá esta página.',
      );
    } finally {
      setBusy(false);
    }
  }

  const ultimo = [...turns].reverse().find((t) => t.role === 'bot');

  return (
    <div className="probar2">
      <header className="page-head page-head--compact">
        <div>
          <h1>Probar a Matías</h1>
          <p className="page-head__subtitle">
            Escribile como si fueras un cliente y mirá cómo responde y qué entiende. Nada de esto le
            llega a un cliente real.
          </p>
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
          <RotateCcw size={15} /> Empezar de nuevo
        </button>
      </header>
      <div className="probar2__body">
        <section className="panel-card probar2__chat">
          <div className="probar2__thread" aria-live="polite">
            {turns.length === 0 ? (
              <div className="probar2__empty">
                <p>Probá con alguno de estos mensajes:</p>
                <div className="probar2__ideas">
                  {IDEAS.map((idea) => (
                    <button key={idea} type="button" className="probar2__idea" onClick={() => setInput(idea)}>
                      {idea}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((t) => (
                <div key={t.id} className={`probar2__bubble-wrap probar2__bubble-wrap--${t.role}`}>
                  <div className={`probar2__msg probar2__msg--${t.role}${t.nota ? ' probar2__msg--nota' : ''}`}>
                    {t.text}
                  </div>
                  {t.fichas?.length ? (
                    <div className="probar2__fichas">
                      {t.fichas.map((f) => (
                        <article key={f.id} className="probar2__ficha">
                          {f.foto ? (
                            <img className="probar2__ficha-foto" src={f.foto} alt="" loading="lazy" />
                          ) : null}
                          <div className="probar2__ficha-body">
                            <strong>{f.titulo}</strong>
                            <span>
                              {[f.operacion || 'Venta', f.precio].filter(Boolean).join(': ')}
                            </span>
                            {f.descripcion ? <p>{f.descripcion}</p> : null}
                            {f.link ? (
                              <a href={f.link} target="_blank" rel="noreferrer">
                                Ver ficha
                              </a>
                            ) : null}
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : null}
                  {t.cierre ? (
                    <div className="probar2__msg probar2__msg--bot">{t.cierre}</div>
                  ) : null}
                </div>
              ))
            )}
            {busy ? (
              <div className="probar2__msg probar2__msg--bot probar2__typing" aria-label="Matías está escribiendo">
                <span />
                <span />
                <span />
              </div>
            ) : null}
          </div>
          {error ? <p className="error-banner error-banner--compact">{error}</p> : null}
          <div className="composer">
            <div style={{ flex: 1 }}>
              <textarea
                rows={2}
                value={input}
                disabled={busy}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Escribí como si fueras un cliente…"
                aria-label="Mensaje de prueba"
              />
            </div>
            <button type="button" className="btn btn--primary" disabled={busy || !input.trim()} onClick={() => void send()}>
              <Send size={15} /> Enviar
            </button>
          </div>
        </section>
        <aside className="panel-card probar2__side">
          <h2 className="lead2__card-title">Qué entendió Matías</h2>
          {ultimo ? (
            <dl className="facts" style={{ gridTemplateColumns: '1fr' }}>
              <div>
                <dt>Qué tan listo está el cliente</dt>
                <dd>
                  <span className={`chip chip--sm chip--${tempKey(ultimo.temperatura)}`}>
                    {TEMP_LABEL[tempKey(ultimo.temperatura)]}
                  </span>
                </dd>
              </div>
              <div>
                <dt>Qué hace con la charla</dt>
                <dd>{derivLabel(ultimo.derivacion)}</dd>
              </div>
              {ultimo.motivo ? (
                <div>
                  <dt>Por qué</dt>
                  <dd style={{ fontWeight: 500 }}>{ultimo.motivo}</dd>
                </div>
              ) : null}
            </dl>
          ) : (
            <p className="block__empty">Cuando Matías responda, acá ves cómo lo clasificó.</p>
          )}
        </aside>
      </div>
    </div>
  );
}
