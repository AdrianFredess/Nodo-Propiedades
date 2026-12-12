# Prompt para Cursor — MVP video, Fase 6b: catálogo y fotos de la demo

> Va **entre la Fase 6 y la Fase 7**. Rama `mvp/video`. Mismos boundaries de `Prompt_Cursor_MVP_Video.md`.

## Por qué existe esta fase (verificado en el repo, 12/11)
1. **El guion no coincide con el catálogo.**
   - Martín busca "casa en Chacras, 150 mil". La única casa en Chacras es `MZA-016` (5 amb., USD 198.000), que queda fuera del presupuesto. El bot no tiene nada que ofrecerle.
   - Lucía busca "2 dormitorios en Godoy Cruz, hasta 90 mil". `MZA-021` tiene 2 ambientes (1 dormitorio) y `MZA-004` (PH 3 amb.) cuesta USD 98.500. Tampoco le sirve nada.
2. **Las fotos se repiten entre propiedades.**
   - `MZA-016` (Chacras) y `MZA-030` (Godoy Cruz) tienen las mismas 4 fotos.
   - También comparten fotos: `003/011/024`, `009/013/026`, `002/015/029`, `001/021`, `007/018`, `010/012/025/028`, `005/010`.
   - En cada propiedad, las 4 fotos no son de la misma casa.
3. **`linkFicha` apunta a `http://localhost:5173`**. Si un cliente lo toca en el celular, no abre.

## Rol y boundaries
- Implementás esto tal cual. Si algo choca con el código, **parás y avisás**.
- Backup antes: la hoja del catálogo de propiedades y `front/src/data/propiedadMedia.json` en `docs/ops/backup-planillas-<fecha>/` (está en gitignore).
- **No tocar** `docs/validacion/**` ni los tags. Las campañas ya están congeladas y no se recalculan.
- Los cambios a n8n van por el script idempotente `scripts/patch-mvp-06b-catalogo.js`, que vuelve a armar `PROP_MEDIA` en `Preparar Fotos Propiedad` (y en los nodos que la tengan copiada: `Construir Prompt`, `Parsear Respuesta`, `Override Fotos Reenvio RL`) desde **una sola fuente**: `front/src/data/propiedadMedia.json`.
- Sin dependencias nuevas. La descarga se hace con `fetch` de Node 22.

## 6b.1 — Propiedades que hacen funcionar el guion
Agregar al catálogo (la hoja que lee el bot **y** `propiedadMedia.json`) estas cuatro, con los mismos campos que las actuales:

| id | tipo | zona | operación | precio | detalle |
|---|---|---|---|---|---|
| MZA-031 | Casa 3 dorm. | Chacras de Coria | Venta | USD 139.000 | 180 m² cubiertos, lote 450 m², pileta, galería con parrilla, a 4 cuadras de la plaza |
| MZA-032 | Casa 3 dorm. | Chacras de Coria | Venta | USD 148.000 | 210 m², jardín con frutales, cochera doble, a estrenar |
| MZA-033 | Departamento 2 dorm. | Godoy Cruz | Venta | USD 84.000 | 68 m², balcón, cochera, a 3 cuadras del Palmares |
| MZA-034 | Departamento 2 dorm. | Godoy Cruz | Venta | USD 89.500 | 74 m², luminoso, amenities, apto crédito |

- `MZA-016` queda como está (sirve para mostrar que el bot **no** ofrece lo que se va del presupuesto).
- Verificar que el filtro del bot encuentre "chacras" → "Chacras de Coria" y "2 dormitorios" → estas fichas. Si el catálogo trabaja con "ambientes", cargar también el campo con el valor que corresponda (3 amb. = 2 dorm.) y decir en el REPORT cómo matchea.
- Antes de cargar los datos, mostrar la tabla final. **⛔ STOP 3: Adrián aprueba.**

## 6b.2 — La carpeta de fotos
Script `scripts/demo-fotos.js` (idempotente: si la foto ya está, no la vuelve a bajar):
- Arma `D:\Dev\Nodo-Propiedades\demo-fotos\` (agregarla al `.gitignore`), con una carpeta por propiedad del guion:
  `MZA-031-casa-chacras\`, `MZA-032-casa-chacras\`, `MZA-033-depto-godoy-cruz\`, `MZA-034-depto-godoy-cruz\`, `MZA-016-casa-chacras\`
  y adentro `1-frente.jpg`, `2-living.jpg`, `3-cocina.jpg`, `4-dormitorio-o-patio.jpg`.
- Fuente: **Unsplash** (licencia libre para uso comercial). Las 4 fotos de cada propiedad salen de **la misma sesión de un mismo fotógrafo** (misma casa). Buscar sesiones de interiorismo o arquitectura que tengan frente, living, cocina y dormitorio.
- Cada foto tiene que ser horizontal y medir al menos 1600 × 1000. El script lo comprueba leyendo el ancho y el alto del archivo; si no cumple, la descarta.
- **Ninguna foto se repite** entre propiedades. El script lo controla por id de Unsplash.
- `demo-fotos\CREDITOS.md`: por cada foto, el fotógrafo y el link (Unsplash lo pide como buena práctica).
- `demo-fotos\indice.html`: una grilla con las 4 fotos de cada propiedad, para que Adrián revise en 1 minuto si parecen de la misma casa. Si alguna no, la cambia por otra de la misma sesión y vuelve a correr.
- Con la carpeta aprobada, `propiedadMedia.json` usa los links de Unsplash de esas fotos (Telegram las baja por URL, igual que hoy), con `w=1280&h=800&fit=crop`.
- Repeticiones en el resto del catálogo: reemplazar las fotos de las otras propiedades que tengan sets repetidos, con la misma regla (una sesión por propiedad, sin repetir). Si no se encuentran sesiones suficientes, priorizar las que aparecen en el video y listar el resto en `docs/ops/pendientes.md`.

## 6b.3 — Que la ficha se abra en el celular
- `linkFicha` sale de `panel_base_url` de la config, no está escrito en el código. Si el front ya está publicado por ngrok, usar esa URL. Si no, **parar y avisar**: el video se graba sin tocar el link.

## 6b.4 — Grabar con una sola cuenta de Telegram
Adrián va a grabar escribiéndole al bot desde su propia cuenta, sin celular.
- **Verificar en el n8n en vivo**, no en el JSON del repo, qué `chatId` tienen `Telegram Alerta Owner`, `Telegram Alerta Owner RL` y las `Telegram Alerta Escritura · *`. En el repo figuran con el placeholder `__SET_OWNER_TELEGRAM_CHAT_ID__`. Si en vivo también lo tienen, el aviso 🔥 nunca llegó: **parar y avisar**.
- El aviso al dueño tiene que poder ir a un **grupo** (chat_id negativo). Adrián crea el grupo "Ventas · Nodo Propiedades" con él y el bot. Cursor le deja en el REPORT cómo sacar el id del grupo (`getUpdates`) y lo pone como `OWNER_TELEGRAM_CHAT_ID` en `.env`. El patch inyecta ese valor en todos los nodos de alerta. Nada de ids escritos en el código.
- Agregar el chat_id de Adrián a `DEMO_CHAT_IDS`, para que `pnpm demo:reset` borre su historial, su lead y sus consultas entre una escena y otra (backup antes, como en la Fase 1).
- Verificar de dónde sale el nombre del lead en el panel. Si sale del nombre de perfil de Telegram (`first_name`), decirlo en el REPORT: Adrián se va a cambiar el nombre en Telegram entre escenas.

## Criterios de aceptación
- [ ] Con el chat del dueño en el grupo, el mensaje de Martín hace que llegue el 🔥 al grupo y no al chat con el bot.
- [ ] `pnpm demo:reset` → la cuenta de Adrián le escribe al bot y Matías lo trata como un cliente nuevo.
- [ ] Mensaje de Martín (el del guion) → Matías ofrece MZA-031 y MZA-032 con sus fotos, y no ofrece MZA-016.
- [ ] Lucía (3 mensajes del guion) → ofrece MZA-033 y/o MZA-034.
- [ ] `indice.html` muestra 5 propiedades × 4 fotos, todas horizontales y sin repetir.
- [ ] El patch corre dos veces sin cambios la segunda vez. `PROP_MEDIA` es igual en todos los nodos.
- [ ] `pnpm demo:reset` deja todo limpio después de probar.

## Qué devolver
`docs/ops/MVP_VIDEO_FASE6b_REPORT.md` con: la tabla aprobada, captura de `indice.html`, capturas de las dos conversaciones y la ruta de la carpeta. Commit, push y **STOP**.
