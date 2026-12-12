# Prompt para Cursor — MVP listo para el video de Nodo Propiedades

## Rol
- Sos el implementador. Este spec es la fuente de verdad: lo ejecutás tal cual.
- Si choca con el código o con la instancia, **parás y avisás**. En los puntos **⛔ STOP** esperás a Adrián.
- Trabajás una fase por vez: implementás, probás, hacés un commit y seguís.

## Objetivo
La tesis está aprobada. Falta el video de operación: el sistema funcionando como si se le vendiera a un dueño de inmobiliaria. Para eso el MVP tiene que:
1. **No perder datos.** El diagnóstico del 11/11 encontró pestañas y columnas inexistentes en las planillas de producción.
2. **Clasificar como la v1.1 validada** (26/30), no como la versión de producción.
3. **Hacer que la Configuración del panel funcione de verdad.** Hoy `POST /bot-config` guarda el archivo, pero el bot usa `BOT_CONFIG_EMBED` incrustado en el código. El cambio no llega hasta que alguien vuelve a correr el patch.
4. **Dejar que el dueño configure a Matías con una entrevista** y lo pruebe desde el panel, sin escribirle por Telegram. La idea viene de NODO OmniCRM: la entrevista guiada de la fase 52 y las guías y el "Probar" de la 74b.
5. **Tener datos de demo prolijos** y un reinicio de la demo con un solo comando.

## Boundaries
1. **No tocar:**
   - los tags `tesis-evaluacion-3f132c3` y `tesis-evaluacion-v1.1`;
   - las carpetas `docs/validacion/campana-*`, `docs/validacion/v1.1/` y `docs/tesis/`;
   - la sección "Tesis" del README.
2. **Secretos:**
   - solo en `.env` o en credenciales de n8n; nada de tokens en JSON, código ni chat;
   - `check-secrets` en verde antes de cada push.
3. **Sin dependencias nuevas** (ni en el front, ni en ws-bridge, ni en scripts) y sin force push. Caches y temporales en `D:`.
4. **n8n:**
   - antes de cada cambio, exportar el JSON del workflow a `workflows/` y commitearlo;
   - todo cambio va por script `scripts/patch-mvp-*.js` (idempotente: correrlo dos veces no duplica nodos). No se edita a mano en la UI;
   - hay que mantener `Cola Tokens Groq`, `Idempotencia update_id`, el rescate 429 y la firma de Meta.
5. **Planillas:**
   - nunca borrar filas ni columnas de producción;
   - antes de tocar una hoja, exportarla a `docs/ops/backup-planillas-<fecha>/` (carpeta en `.gitignore`: tiene datos personales).
6. **Git:** rama `mvp/video`, un commit por fase y push sin merge (merge después de la auditoría del revisor).

---

## Fase 1 — Planillas de producción (que no se pierda ningún dato)
Base: `docs/validacion/diagnostico-planillas-produccion-2026-11-11.md`.

⛔ **STOP 1.** Antes de escribir nada, mandale a Adrián la lista exacta de cambios por hoja: qué pestaña se crea, qué encabezados se agregan y al final de qué columna. Esperá su OK.

**Cambios** (sin reordenar ni borrar columnas existentes):
- **Guardar Lead:**
  - crear la pestaña `Leads_Completos` en la planilla que hoy usa el nodo, con las 8 columnas que mapea (`chat_id`, `fecha`, `nombre`, `presupuesto`, `resumen`, `temperatura`, `tipo_operacion`, `zona`);
  - cambiar `sheetName` del nodo a `Leads_Completos`;
  - no tocar `Hoja 1`.
- **Consultas:**
  - copiar la fila 1 actual a una pestaña `Consultas_encabezado_anterior`;
  - reemplazar la fila 1 de `Consultas` por las columnas que escribe `Registrar Consulta Telegram`.
- **Conversaciones_Revision:** crear la pestaña con las columnas que escribe su nodo.
- **Historial y `Leads_Bot`:** agregar **al final** de la fila 1 las columnas que mapean los nodos y no existen. Según el diagnóstico:
  - historial: `ultima_actualizacion`, `propiedad_seguimiento` y `bot_paused`;
  - `Leads_Bot`: `bot_paused`, `handoff` y `senales_json`.
- **Revisión de los otros workflows:** revisar con el mismo criterio los nodos de escritura de SIMPLE-02, SIMPLE-03, SIMPLE-04 y PANEL-01 a PANEL-06, y agregarlos al reporte.

**Alerta ante errores de escritura** (todos los nodos de Sheets tienen `continueRegularOutput`, así que hoy un error pasa sin que nadie se entere):
- Después de cada nodo de escritura del bot de Telegram, agregar un nodo Code `Detectar Error Escritura` que mire si la salida trae `error`.
- Los errores se acumulan en static data y llegan **una alerta por hora** al dueño, por Telegram, con:
  - el nodo;
  - la hoja;
  - el mensaje de error;
  - los `chat_id` afectados.
- Usar el mismo patrón que la alerta `sheets_error` de lectura (P1/V1).

**Check:**
- Tres mensajes de prueba con un lead completo (`chat_id` de prueba 893000001–893000003). Las filas aparecen en `Leads_Completos`, historial, `Leads_Bot` y `Consultas`, sin `error` en ningún nodo.
- Con un `documentId` roto a propósito en una copia: 1 sola alerta con los 3 chats.
- Salida: `docs/ops/planillas-produccion-arregladas-<fecha>.md`, con el antes y el después de los encabezados por hoja.

## Fase 2 — Clasificador v1.1 en producción
Llevar a `Bot Telegram Inmobiliaria` (producción) **el mismo diseño auditado de la v1.1**: `Preparar Clasificación` → `HTTP Groq Clasificador` → aplicar la temperatura.
- **Mismo prompt:** `SYSTEM_MIN` byte a byte del Anexo F. Comprobar el SHA-256 con un test.
- **Mismos parámetros:** `openai/gpt-oss-120b`, 0.7, 1200, `reasoning_effort: low`.
- **Mismo parser:** bloque LEAD, minúscula y sin tildes.
- **Entrada:** los últimos 6 mensajes **del cliente**, sin catálogo.
- **Orden:** corre **después** de que sale la respuesta al cliente (posición en el canvas, `executionOrder: v1`), así que no suma demora.
- **Temperatura final** = la del clasificador.
  - Si el clasificador falla, se usa la lógica actual (`lead-temperatura.js`) y se registra `clasificacion_fuente = fallback`.
- **Gate `temprano_sin_clasificar`:** se elimina cuando el clasificador responde, porque la v1.1 mostró que el primer mensaje se clasifica bien (26/30).
  - La columna "Conversando" del pipeline queda solo para leads cuyos mensajes son **todos** saludos o tienen menos de 4 palabras.
  - Esa regla se implementa en una función pura con test.
- **Tokens:** el clasificador suma unos 1.000 tokens por mensaje. Sumarlos a `Cola Tokens Groq` para que el control de tokens por minuto y por día los cuente.
- **Alcance:** primero Telegram. WhatsApp (SIMPLE-02) y Messenger (SIMPLE-03) solo si comparten la estructura de nodos; si no, dejar un issue en `docs/ops/pendientes.md` y no forzarlo.

**Check:**
- Tests del parser y de la regla "Conversando".
- Smoke con 6 mensajes del guion de la tesis (CAL-03, CAL-09, TIB-12, TIB-15, FRI-21 y "hola") en `chat_id` de prueba.
- La temperatura que muestra el panel tiene que coincidir con la del clasificador. Pegar la tabla.

## Fase 3 — Que la Configuración del panel funcione en vivo
- **Bot:** antes de `Construir Prompt`, agregar `Leer Config Bot`, un HTTP GET a ws-bridge `/bot-config` con `X-Panel-Token`.
  - Cache de 60 s en static data.
  - Si falla: usar el último valor bueno, o `BOT_CONFIG_EMBED` si no hay ninguno.
  - `Construir Prompt` usa ese objeto, no el incrustado.
- **ws-bridge:**
  - `GET /bot-config` exige el token del panel;
  - `POST /bot-config` valida el esquema (ver Fase 4) y responde `{ ok, config }`, sin la nota "Redeploy patch".
- **Panel:** al guardar muestra "Listo. Matías responde así desde el próximo mensaje."

**Check:** cambiar el tono a "formal" en el panel y mandar un mensaje de prueba sin reiniciar nada. La respuesta cambia de registro. Volver al tono anterior.

## Fase 4 — Entrevista al dueño (configurar a Matías conversando)
**Panel, `/config`:** botón **"Configurar con una entrevista"**. Abre un chat donde Matías hace **una pregunta por vez** y el dueño responde con texto libre.
- Barra de progreso "Pregunta N de 8".
- Botón "Saltear".
- Se puede volver atrás.
- Máximo 800 caracteres por respuesta.

**Preguntas** (fijas, en `front/src/features/config/entrevista-preguntas.ts`, cada una con un ejemplo de ayuda):
1. ¿Cómo se llama la inmobiliaria y con qué nombre querés que se presente el asesor?
2. ¿En qué zonas trabajan y qué tipo de propiedades tienen?
3. ¿Hacen venta, alquiler o las dos? ¿Alquiler temporario?
4. ¿Cómo le hablás vos a un cliente? Pegá un mensaje real tuyo de ejemplo.
5. ¿Qué tiene que preguntar siempre antes de mandar propiedades?
6. ¿Qué no tiene que decir ni prometer nunca?
7. ¿Cuándo querés que te pase la conversación a vos o a tu equipo?
8. ¿En qué horario atienden y cómo coordinan las visitas?

**Borrador:** workflow nuevo `PANEL-07 Entrevista Config`.
- Webhook con `X-Panel-Token`, igual que PANEL-06.
- Llama a Groq (temperatura 0.4, 1200 tokens) con un prompt de redactor adaptado de `packages/workers/src/interview-draft.ts` de OmniCRM:
  - devuelve **solo JSON**;
  - español rioplatense;
  - no inventa políticas, descuentos ni promesas que el dueño no dijo;
  - los precios, el stock y la disponibilidad salen siempre del catálogo, nunca de las guías.
- **Salida validada:**

  ```json
  { "inmobiliaria_nombre": "", "asesor_nombre": "", "tono": "profesional_cercano|formal|distendido",
    "zonas": [""], "operaciones": ["venta","alquiler","temporario"],
    "guias": [{"tipo":"estilo|preguntar_antes|derivar","texto":""}],
    "horario_humano_desde":"HH:MM", "horario_humano_hasta":"HH:MM",
    "ejemplo_estilo": "" }
  ```

  - Máximo 15 guías de hasta 300 caracteres.
  - `ejemplo_estilo` es la respuesta 4, recortada a 400 caracteres.
  - Si el JSON no valida, el panel ofrece "Regenerar" o "Completar a mano".

**Revisión:**
- El panel muestra el borrador en un formulario editable: nombres, tono, zonas, horario y la lista de guías (editar, borrar o agregar).
- Botón "Guardar". Guarda en `bot-config.json` con el historial de versiones que ya existe (P6), así que se puede volver atrás.

**Bot** (`Construir Prompt`): agrega una sección "Cómo trabaja esta inmobiliaria", con el nombre del asesor y de la inmobiliaria, las zonas, las guías agrupadas por tipo y el ejemplo de estilo.
- Va **después** de las reglas de no inventar, con la frase: "Estas guías son de estilo y de proceso: nunca cambian un precio, una disponibilidad ni una política del catálogo."
- Recorte total de la sección: 2.500 caracteres.

**Check:**
- Test del validador: JSON válido, campos de más, guía de 301 caracteres, tipo inválido y JSON roto.
- Una entrevista completa de punta a punta con respuestas de una inmobiliaria de ejemplo. Guardar el resultado en `docs/ops/entrevista-ejemplo.json`, sin datos reales.
- Un mensaje de prueba en el que se note una guía. Por ejemplo, la guía "preguntá zona antes de mandar fichas" y el mensaje "qué tenés?": el bot pregunta la zona.

## Fase 5 — "Probar a Matías" en el panel
- **Pantalla `/probar`:** un chat de prueba dentro del panel. Cada mensaje muestra:
  - la respuesta;
  - la temperatura;
  - la clase de derivación A/B/C.
- **Workflow `Bot Prueba Panel`:** se genera **por script** desde el JSON de producción con el mismo patrón de `scripts/tesis/build-copia-3f132c3.js`:
  - trigger webhook con `X-Panel-Token`;
  - nodos de efecto deshabilitados (Telegram, fotos, alertas, email, emit);
  - escrituras a las planillas de prueba de la tesis;
  - `chat_id` `894xxxxxx`, uno por sesión de prueba.
- **Botón "Empezar de nuevo":** nueva sesión, con historial vacío.
- **Aviso permanente en la pantalla:** "Esto es una prueba: no le llega a ningún cliente".

**Check:** la misma conversación en `/probar` y por Telegram da el mismo tono y la misma temperatura. Es un LLM, así que el texto exacto puede variar.

## Fase 6 — Demo prolija para el video
- **`Politicas_Pago`:** reemplazar los placeholders por valores de demo creíbles y marcados como demo en la hoja: honorarios, seña, medios de pago y requisitos de alquiler.

  ⛔ **STOP 2:** mostrale a Adrián los valores antes de cargarlos.
- **Catálogo:** verificar que las 30 propiedades tengan foto, precio, zona y código. Listar las que no.
- **`pnpm demo:reset`:**
  - borra **solo** las filas de los `chat_id` que Adrián declare como demo en `.env` (`DEMO_CHAT_IDS`, separados por coma), en historial, `Leads_Bot`, `Consultas` y `Leads_Completos`;
  - pide confirmación escribiendo "BORRAR DEMO";
  - nunca toca otros `chat_id`.
- **Panel:**
  - `pnpm build` del front en verde y `pnpm install --frozen-lockfile` sin errores (los de C2);
  - sin datos técnicos a la vista: ni `chat_id`, ni ids de n8n, ni nombres de nodos, ni errores crudos.
- **`ARRANQUE.bat`:** sigue levantando todo con un clic, ahora incluye PANEL-07 y `Bot Prueba Panel`.

**Check:** `pnpm demo:reset` en los chats demo y después una conversación completa de demo (la de la escena 3 del guion del video). El lead aparece en el pipeline como Caliente y le llega la alerta al dueño.

---

## Criterios de aceptación (todos)
- [ ] Los `scripts/test-*.js` existentes y los nuevos en verde. `node --test` de ws-bridge en verde.
- [ ] `pnpm build` del front en verde.
- [ ] Planillas: cero nodos de escritura apuntando a pestañas o columnas inexistentes, y la alerta de escritura probada.
- [ ] Clasificador en producción con el mismo SHA-256 de `SYSTEM_MIN` y la tabla del smoke.
- [ ] La Configuración cambia el bot sin redeploy.
- [ ] Entrevista, revisión y guardado andan, con historial de versiones.
- [ ] `/probar` funciona y no escribe en planillas de producción.
- [ ] Demo reseteable y sin jerga técnica en el panel.
- [ ] `check-secrets` en verde. Sin dependencias nuevas.

## Qué devolver
1. La rama, un commit por fase y el resultado de cada check (tablas y salidas).
2. Capturas de `/config` (entrevista y revisión), `/probar` y el pipeline después de la demo.
3. Desvíos del spec, con el motivo.
4. Pendientes que no entraron. **Esperar a que el cliente termine de escribir** (la D1 de la 74b de OmniCRM) queda fuera de esta tarea: es una fase aparte por el riesgo de carreras en static data.
