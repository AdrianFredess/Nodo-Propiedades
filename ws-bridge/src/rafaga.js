/**
 * Ráfagas de mensajes (idea de NODO OMNICRM, PHASE 74b D1): si el cliente manda
 * "hola" / "busco depto" / "en godoy cruz" seguidos, Matías contesta UNA vez a todo.
 *
 * Cada mensaje de texto se registra; n8n espera unos segundos y pregunta si sigue
 * siendo el último del chat. Si llegó otro, esa ejecución no responde; la del último
 * recibe todos los textos juntos. Todo en memoria: si el bridge se reinicia, cada
 * mensaje se responde solo (falla abierta).
 */

const TTL_MS = 2 * 60 * 1000;
const MAX_TEXTOS = 8;

export function crearRafagas({ ttlMs = TTL_MS, ahora = () => Date.now() } = {}) {
  /** @type {Map<string, { ultimo: number, textos: { id: number, texto: string }[], ts: number }>} */
  const porChat = new Map();
  /** Ids ya respondidos (anti-doble webhook Evolution / carrera n8n). */
  /** @type {Map<number, number>} */
  const respondidos = new Map();

  function limpiar() {
    const t = ahora();
    for (const [chat, e] of porChat) if (t - e.ts > ttlMs) porChat.delete(chat);
    for (const [id, ts] of respondidos) if (t - ts > ttlMs) respondidos.delete(id);
  }

  return {
    /** Registra un mensaje de texto. Los mensajes sin texto (audio, foto) no cuentan. */
    registrar(chatId, updateId, texto) {
      limpiar();
      const chat = String(chatId || '').trim();
      const id = Number(updateId || 0);
      const txt = String(texto || '').trim();
      if (!chat || !id || !txt) return { registrado: false };
      if (respondidos.has(id)) return { registrado: false, ya_respondido: true };
      const e = porChat.get(chat) || { ultimo: 0, textos: [], ts: 0 };
      if (!e.textos.some((x) => x.id === id)) e.textos.push({ id, texto: txt });
      e.textos = e.textos.slice(-MAX_TEXTOS);
      e.ultimo = Math.max(e.ultimo, id);
      e.ts = ahora();
      porChat.set(chat, e);
      return { registrado: true, pendientes: e.textos.length };
    },
    /**
     * ¿Este mensaje es el último del chat? Si lo es, devuelve todos los textos
     * pendientes (en orden) y los da por respondidos.
     */
    resolver(chatId, updateId) {
      limpiar();
      const chat = String(chatId || '').trim();
      const id = Number(updateId || 0);
      // Mismo update dos veces (Evolution duplica upsert): no volver a contestar.
      if (id && respondidos.has(id)) return { ultimo: false, texto: '', razon: 'ya_respondido' };
      const e = porChat.get(chat);
      // Bridge reiniciado / sin registro: falla abierta UNA vez, y marca respondido.
      if (!e || !e.textos.some((x) => x.id === id)) {
        if (id) respondidos.set(id, ahora());
        return { ultimo: true, texto: '', razon: 'desconocido' };
      }
      if (e.ultimo !== id) return { ultimo: false, texto: '' };
      porChat.delete(chat);
      for (const t of e.textos) respondidos.set(t.id, ahora());
      const textos = e.textos.sort((a, b) => a.id - b.id).map((x) => x.texto);
      return { ultimo: true, texto: textos.join('\n'), juntados: textos.length };
    },
    tamanio() {
      return porChat.size;
    },
  };
}
