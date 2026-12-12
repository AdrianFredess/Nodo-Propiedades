# Prompt para Cursor — MVP video, Fase 7: que Matías escriba como una persona y que todo se vea profesional

> Va **después** de la Fase 6 de `Prompt_Cursor_MVP_Video.md`. Misma rama `mvp/video`. Mismos boundaries.
> Las ideas salen de NODO OMNICRM (PHASE 74b): `packages/ai/src/orchestrator/humanize.ts`, `split-reply.ts`, `style.ts` y `packages/delivery/src/send-typing.ts`. Se **copian las reglas**, no el paquete: Nodo Propiedades no importa nada de OmniCRM.

## Rol
Implementás este documento tal cual. No re-planificás. Si algo choca con el código o con el workflow real, **parás y avisás** con la evidencia.

## Boundaries (los mismos de siempre)
- No tocar los tags `tesis-evaluacion-3f132c3` / `tesis-evaluacion-v1.1` ni `docs/validacion/campana-*`, `docs/validacion/v1.1/`, `docs/tesis/`.
- El clasificador (`SYSTEM_MIN`, `HTTP Groq Clasificador`, `Parsear Respuesta`) **no se toca**: ni prompt, ni temperatura, ni campos.
- Secretos solo en `.env`. Nunca en el código, en el chat ni en el commit.
- Sin dependencias nuevas. Sin force push.
- Todo cambio de n8n por un script idempotente `scripts/patch-mvp-07-*.js` (correrlo dos veces deja lo mismo). Backup del workflow antes (`docs/ops/backup-workflows-<fecha>/`, gitignored).
- Nada técnico en pantalla: ni ids, ni nombres de nodos, ni "n8n", ni "Groq", ni `chat_id`.
- **No se construye login** si el panel no lo tiene (ver 7.6).

---

## 7.1 — Limpiar cómo escribe Matías (copiado de `humanizeReply`)

Un paso fijo de código entre el modelo y Telegram. **No depende del prompt: se garantiza en el código.**

- Dónde: la fuente única es `scripts/lib/humanize-reply.js` (con tests en `scripts/lib/humanize-reply.test.js`, corridos con `node --test`, sin dependencias). El script de patch la inyecta como función dentro del Code node `Parsear Respuesta Base`.
- Qué hace, en este orden (igual que OmniCRM):
  1. Saca markdown de chat: `**x**`, `__x__`, títulos `#`, viñetas `-`/`*`/`1.` al inicio de línea.
  2. **Protege** antes de tocar nada: links, mails, montos (`USD 150.000`, `$ 90.000`, `US$`), fechas, números con separador. Copiar `PROTECT_RE` de `humanize.ts` tal cual.
  3. Saca `¡` y `¿`.
  4. `!!` → `!`, `??` → `?`, `!?`/`?!` → `!`. Como mucho **un** `!` por mensaje.
  5. `—` → coma.
  6. Restaura lo protegido.
  7. Borra frases de bot **solo si están solas al principio o al final** del mensaje. Lista: la de `BOT_PHRASES.es` de `style.ts` (copiarla entera) + `soy matías, tu asistente virtual`.
  8. Si después de limpiar queda vacío, se manda el texto del paso 6 (regla 74b-1-1 H2: nunca se manda vacío).
- **Antes de implementar, verificar** qué `parse_mode` usa `Telegram Responder`. Si usa Markdown/HTML para las fichas de propiedades (negritas en precio, links), **parar y avisar**: el paso 1 rompería el formato.
- Tests obligatorios (uno por regla): `"¡Hola! ¿Buscás para comprar?"` → `"Hola! Buscás para comprar?"`; `"USD 150.000"` y `"https://..."` intactos; `"¡¡Genial!! Te paso dos opciones!"` → un solo `!`; `"Claro! Tengo dos casas."` → `"Tengo dos casas."`; `"Claro!"` solo → `"Claro!"`.

## 7.2 — Prompt de asesor, no de robot (copiado de D4)

En `Construir Prompt`, **agregar** un bloque `CÓMO ESCRIBÍS` al prompt de respuesta. **No sacar ninguna regla actual** (no inventar precios, stock ni disponibilidad; catálogo; derivaciones).

Texto (en castellano rioplatense, porque es lo que usa hoy el prompt; si hoy está en inglés, traducir el bloque al inglés y dejar la respuesta en el idioma del cliente):

```text
CÓMO ESCRIBÍS
- Sos parte del equipo de {inmobiliaria_nombre}. No anunciás que sos un bot ni usás frases de bot.
- Si el cliente pregunta en serio si sos una persona o un bot, no mentís: decís que sos el asistente de la inmobiliaria y que, si prefiere, lo pasás con alguien del equipo.
- Respondé primero lo que preguntó. Si falta un dato, hacé UNA sola pregunta, la más útil.
- Terminá llevando la charla al paso siguiente (coordinar una visita, pedir zona o presupuesto) sin presionar.
- Escribí como en un chat: 1 a 3 frases cortas. Sin listas, títulos ni negritas.
- No saludes de nuevo si ya saludaste. No empieces todos los mensajes igual. Usá el nombre del cliente a veces, no siempre.
- Copiá el registro del cliente (vos, tú o usted). Emojis solo si el cliente los usa, y pocos.
- Si vas a mandar la respuesta y una pregunta, separalas con una línea en blanco.
```

- `{inmobiliaria_nombre}` sale de la config de la Fase 3/4 (fallback: "la inmobiliaria").
- La regla "no mentir si pregunta" **no se puede apagar** desde la config (en OmniCRM tampoco: ley de IA de la UE art. 50 y SB 1001 de California).
- Medir el largo del prompt antes y después. Si el bloque empuja el pedido por encima del límite de la `Cola Tokens Groq`, **parar y avisar** con los números.

## 7.3 — "Escribiendo…" mientras piensa (copiado de `send-typing.ts`)

- Nodo HTTP nuevo `Mostrar escribiendo`: `POST https://api.telegram.org/bot<token>/sendChatAction` con `{chat_id, action: "typing"}`. Token con la misma credencial/variable que ya usa el workflow.
- Va **antes** del llamado a Groq de respuesta, en paralelo lógico: si falla, **no frena nada** (`onError: continueRegularOutput`, timeout 3 s).
- Solo para chats reales de Telegram, no para el `Bot Prueba Panel` de la Fase 5.
- Telegram lo muestra 5 s o hasta que llega el mensaje. Si la respuesta tarda más de 5 s, no se repite (simple).

## 7.4 — Mandar en 2 o 3 mensajes, como una persona (copiado de `split-reply.ts`)

- Función `splitReplyParts(text)` en `scripts/lib/split-reply.js` (copiar la de OmniCRM): corta por línea en blanco, máximo 3 partes (la 3.ª junta el resto). Si hay una sola parte, un solo mensaje.
- Pausa entre partes: `min(4, max(1, largo/40))` segundos, con "escribiendo…" antes de cada parte que no sea la primera.
- **No se parte** cuando la respuesta incluye fichas o fotos de propiedades: ahí sale como hoy.
- Interruptor en la config del bot: `mandar_en_partes` (por defecto `true`). Con `false`, todo como hoy.
- Implementación en n8n: el Code node devuelve un item por parte con su `pausa_ms`; `Loop Over Items` (lote 1) → `Wait` → `Telegram Responder`. Si `Telegram Responder` hoy tiene lógica que depende de ser un solo item (guardar historial, `orden_nodos`), **guardar el historial con el texto completo una sola vez**, no una vez por parte.
- La métrica de tiempo de respuesta sigue tomando el `startTime` del **primer** envío.

## 7.5 — Resumen del cliente en la ficha (idea de D3, sin IA extra)

- En la ficha del lead del panel, arriba de todo, una línea armada **con código, no con IA**, de los campos que ya existen: operación + tipo + zona + presupuesto + urgencia.
  Ejemplo: *"Quiere comprar una casa en Chacras. Hasta USD 150.000. Se muda este mes."*
- Si falta un campo, se omite esa parte (nunca "undefined", "null", "—" ni "Sin datos" en medio de la frase). Si faltan todos: *"Todavía no contó qué busca."*
- Montos con formato `USD 150.000` (`Intl.NumberFormat('es-AR')`).

## 7.6 — Que se vea profesional

1. **Perfil del bot en Telegram.** Script `scripts/telegram-perfil.js` (idempotente, token de `.env`) que llama `setMyName` ("Matías · Nodo Propiedades"), `setMyShortDescription` ("Te ayudo a encontrar tu próxima propiedad en Mendoza") y `setMyDescription` (2–3 frases que escribe Cursor, sin palabras técnicas). La **foto de perfil no tiene API**: dejar en el REPORT el paso a paso de BotFather (`/setuserpic`) para que lo haga Adrián.
2. **/start.** Si hoy `/start` llega al modelo como un mensaje más, responder con un texto fijo: *"Hola! Soy Matías, de {inmobiliaria_nombre}. Contame qué estás buscando: comprar o alquilar, en qué zona y más o menos con qué presupuesto."* Sin pasar por Groq. Igual se registra en historial.
3. **Panel.**
   - Logo y nombre de la inmobiliaria arriba a la izquierda (de la config; fallback texto "Nodo Propiedades").
   - Cada pantalla con título claro en castellano y una frase debajo que dice para qué sirve.
   - Pantallas vacías con mensaje que orienta ("Todavía no hay consultas. Cuando alguien le escriba a Matías, aparece acá."), nunca "No data", tabla vacía o `[]`.
   - Una sola tipografía y una escala de tamaños en todo el panel. Fechas en formato humano ("hoy 23:04", "ayer").
   - Buscar en `front/` cualquier texto en inglés, enum, id o palabra técnica visible y reemplazarlo. Listar en el REPORT qué se cambió.
4. **Fotos del catálogo.** No inventar ni bajar fotos de internet. Listar en el REPORT las propiedades que aparecen en el guion (Godoy Cruz 2 dorm. hasta USD 90k; casas en Chacras hasta USD 150k) **sin foto o con foto vertical/chica**, para que Adrián cargue las suyas.
5. **Login.** Si el panel ya tiene ingreso, dejarlo prolijo (logo, un solo botón). Si **no** tiene, **no construirlo**: anotarlo en `docs/ops/pendientes.md`. El video arranca en el Resumen.

---

## Criterios de aceptación
- [ ] `node --test scripts/lib/*.test.js` verde (humanize y split).
- [ ] Los patches corren dos veces sin cambiar nada la segunda vez.
- [ ] Las 3 conversaciones del guion (Lucía, Martín, contraoferta) corridas de verdad por Telegram con chat ids de `DEMO_CHAT_IDS`, y en ninguna respuesta aparece `¡`, `¿`, `!!`, `—`, `**` ni una frase de la lista.
- [ ] Martín recibe la respuesta partida en 2 mensajes con "escribiendo…" entre medio, y las fichas de Chacras salen enteras.
- [ ] Le preguntás "sos un bot?" y Matías no lo niega.
- [ ] El clasificador da la misma temperatura que antes para las 3 conversaciones (comparar con una corrida previa al patch).
- [ ] `/start` responde el texto fijo sin llamar a Groq.
- [ ] Ficha de Martín muestra el resumen en una línea.
- [ ] `pnpm --filter front build` (o el build del front que use el repo) verde.
- [ ] Ningún texto técnico en el panel (lista en el REPORT).
- [ ] `pnpm demo:reset` deja todo limpio después de las pruebas.

## Qué devolver
`docs/ops/MVP_VIDEO_FASE7_REPORT.md` con: qué se hizo en cada punto, salida de los tests, capturas de las 3 conversaciones y de la ficha de Martín, lista de textos cambiados en el panel, propiedades sin foto, pasos de BotFather para la foto, y lo que quedó en `pendientes.md`. Commit en `mvp/video`, push, **STOP**.

## Fuera de alcance (backlog)
- Esperar a que el cliente termine de escribir (D1 debounce): en n8n choca con la idempotencia y la cola de tokens. Para el video, los mensajes se mandan de a uno.
- Resumen con IA de conversaciones largas (D3 completo).
- Aviso obligatorio de "soy un asistente" al empezar.
