import { useEffect, useState } from 'react';
import { config } from '../api/client';

export interface BotConfigLite {
  inmobiliaria_nombre?: string;
  asesor_nombre?: string;
  vendedor_nombre?: string;
}

let cache: BotConfigLite | null = null;
let inflight: Promise<BotConfigLite | null> | null = null;

function bridgeBase(): string {
  return String(config.wsEmitUrl || '')
    .replace(/\/emit\/?$/, '')
    .replace(/\/$/, '');
}

async function load(): Promise<BotConfigLite | null> {
  const base = bridgeBase();
  if (!base) return null;
  const headers: Record<string, string> = {};
  if (config.panelApiToken) headers['X-Panel-Token'] = config.panelApiToken;
  const r = await fetch(`${base}/bot-config`, { headers });
  if (!r.ok) return null;
  const j = (await r.json()) as { config?: BotConfigLite } & BotConfigLite;
  // ws-bridge responde { ok, config: {...} }
  return (j && typeof j.config === 'object' ? j.config : j) ?? null;
}

/** Config del asistente (nombre de la inmobiliaria, del vendedor…). Una sola lectura por carga. */
export function useBotConfig(): BotConfigLite | null {
  const [cfg, setCfg] = useState<BotConfigLite | null>(cache);
  useEffect(() => {
    if (cache) return;
    inflight ??= load().catch(() => null);
    let alive = true;
    void inflight.then((c) => {
      if (c) cache = c;
      if (alive) setCfg(c);
    });
    return () => {
      alive = false;
    };
  }, []);
  return cfg;
}
