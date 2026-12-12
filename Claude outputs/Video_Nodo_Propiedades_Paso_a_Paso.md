# Video de Nodo Propiedades: paso a paso

**Qué tiene que mostrar el video:** el sistema funcionando como si se lo vendieras a un dueño de inmobiliaria. No explicás cómo está hecho: no se ven n8n, ni código, ni planillas.
**Duración:** 4 a 5 minutos. **Formato:** 1920×1080 (Full HD).

---

## A. El día antes (o a la mañana)

| # | Qué | Cómo | Listo |
|---|---|---|---|
| 1 | Foto del bot | @BotFather → `/setuserpic` → tu bot → mandás la foto | ☐ |
| 2 | Fotos de las casas | Doble clic en `D:\Dev\Nodo-Propiedades\demo-fotos\indice.html`. Las 4 fotos de cada casa tienen que parecer de la misma casa. Si alguna no, avisá | ☐ |
| 3 | Entrevista | Panel → `http://localhost:5173/config` → **Configurar con una entrevista**. Respondés con las respuestas de la sección E → **Guardar** | ☐ |
| 4 | Ensayo completo | Hacés las escenas 2, 3 y 6 sin grabar (sección D). Si algo falla, **no grabes**: mandame captura | ☐ |

---

## B. Antes de cada grabación (10 minutos)

**La PC**
1. Corrés `ARRANQUE.bat` y esperás a que levante todo.
2. Activás **No molestar** en Windows (Configuración → Sistema → Notificaciones). Que no salte WhatsApp ni ningún mail.
3. Cerrás todo lo que no uses: Cursor, n8n, la terminal (minimizada), el resto de las pestañas.
4. En el navegador ocultás la barra de favoritos (Ctrl + Shift + B).

**Dos ventanas, una al lado de la otra** (Windows + ← y Windows + →):

```text
┌──────────────────────────┬──────────────────────────┐
│  TELEGRAM WEB            │  PANEL                   │
│  web.telegram.org        │  localhost:5173          │
│  (vos sos el cliente)    │  (vos sos el dueño)      │
└──────────────────────────┴──────────────────────────┘
```

- Zoom del navegador al **125 %** en las dos (Ctrl + +), para que se lea en el video.
- En el panel, arriba tiene que decir **"En vivo"**. Si dice "Sin conexión en vivo", recargá la página (F5). Si sigue igual, volvé a correr `ARRANQUE.bat`.

**OBS**
- Fuente: **Captura de pantalla**, toda la pantalla.
- Salida: 1920×1080, 30 fps, formato MP4.
- Grabá **sin hablar**: la voz la grabás después, en la edición. Es mucho más fácil.

**Antes de cada escena con Telegram**
1. Te cambiás el nombre en Telegram: Ajustes → Mi cuenta → nombre (Lucía Gómez / Martín Sosa).
2. En la terminal: `pnpm demo:reset` → escribís `BORRAR DEMO` → Enter.
3. Recargás el panel (F5) y esperás a ver "En vivo".
4. Abrís el chat con Matías. Tiene que estar vacío o con el chat borrado (en Telegram: ⋮ → Borrar historial).
5. Recién ahí: **REC** en OBS.

---

## C. Las escenas

Grabá **cada escena como un video aparte**. Si una sale mal, repetís solo esa.

### Escena 1: El problema (20 s)
**Pantalla:** el Resumen del panel, quieto. O una imagen de un celular con mensajes sin leer.
**Voz:** "En una inmobiliaria, la mitad de las consultas llegan de noche o el fin de semana. Si nadie contesta en minutos, el cliente le escribe a otra. Nodo Propiedades responde por vos, al instante, y te dice a quién llamar primero."

### Escena 2: Lucía escribe a las 11 de la noche (40 s)
**Nombre en Telegram:** Lucía Gómez. Hacés `pnpm demo:reset` antes.
**Escribís en Telegram, uno por uno, esperando la respuesta de Matías:**
1. `hola, buenas noches`
2. `estoy buscando un depto para comprar en godoy cruz`
3. `hasta 90 mil dólares, de 2 dormitorios`

**Qué se tiene que ver:** "escribiendo…" arriba del chat, Matías respondiendo en 2 mensajes cortos y después las fichas con fotos del depto de Godoy Cruz (MZA-033 / MZA-034). A la derecha, Lucía aparece sola en el panel.
**Voz:** "Lucía escribe a las once de la noche. Matías le contesta en segundos, como lo haría un asesor: le pregunta lo justo y le manda las propiedades que entran en su presupuesto."

### Escena 3: Martín, el cliente que hay que llamar ya (60 s). La más importante
**Nombre en Telegram:** Martín Sosa. Hacés `pnpm demo:reset` antes.
**Escribís:**
> Hola, soy Martín. Quiero comprar una casa en Chacras, tengo 150 mil en efectivo y me tengo que mudar este mes. Qué tienen para ver esta semana?

**Qué se tiene que ver, en este orden:**
1. Matías responde y manda las 2 casas de Chacras (MZA-031 y MZA-032) con fotos. No manda la de USD 198.000.
2. En el panel, Martín pasa solo a la columna **Caliente**. No toques nada, que se vea que cambia solo.
3. Hacés clic en el grupo **Ventas · Nodo Propiedades**: está el aviso 🔥 con los datos de Martín.
4. Opcional: tocás **"Ver ficha"** en una de las casas y se abre la ficha.

**Voz:** "Martín tiene presupuesto, tiene apuro y quiere ver esta semana. Matías lo detecta solo: le manda lo que entra en su presupuesto y le avisa al equipo de ventas al instante. El vendedor ya sabe a quién llamar primero."

### Escena 4: El panel del dueño (50 s)
**Pantalla:** solo el panel, a pantalla completa.
**Hacés:**
1. **Pipeline:** mostrás las columnas (Caliente / Tibio / Frío / Conversando).
2. Clic en **Martín**: la ficha muestra arriba el resumen ("Quiere comprar una casa en Chacras. Hasta USD 150.000. Se muda este mes.") y abajo toda la charla.
3. Desde la ficha, le mandás un mensaje a Martín: `Hola Martín, soy Adrián de Nodo Propiedades. Te llamo en 10 minutos para coordinar las visitas.` Cortás a Telegram Web: le llegó.
4. **Resumen:** las métricas del día.

**Voz:** "Todo queda ordenado en un solo lugar: quién escribió, qué busca, cuánto tiene y qué tan listo está para comprar. Y desde acá mismo el vendedor sigue la conversación."

### Escena 5: Le enseñás a Matías cómo trabajás vos (50 s)
**Pantalla:** panel → Configuración → **Configurar con una entrevista**.
**Hacés:** respondés 3 o 4 preguntas (sección E) y en la edición acelerás el resto. Al final se ve el borrador que armó Matías → **Guardar**.
**Voz:** "No hace falta saber de tecnología para configurarlo. Matías te entrevista: cómo hablás con tus clientes, qué no tiene que prometer nunca, cuándo te tiene que pasar la charla. Con eso aprende a responder como tu inmobiliaria."

### Escena 6: Probar antes de que le llegue a un cliente (30 s)
**Pantalla:** panel → **Probar a Matías**.
**Escribís:** `quiero hacer una contraoferta por la casa de chacras`
**Qué se tiene que ver:** Matías no negocia el precio. Dice que eso lo ve una persona del equipo y lo deriva.
**Voz:** "Antes de prenderlo, el dueño lo prueba. Y lo que es delicado, como negociar un precio, Matías no lo inventa: se lo pasa a una persona."

### Escena 7: Cierre (20 s)
**Pantalla:** el pipeline con Lucía y Martín, o una placa con el logo.
**Voz:** "Nodo Propiedades: responde al instante, de día y de noche, ordena a cada cliente según qué tan listo está para comprar y le avisa al vendedor cuándo llamar. Menos consultas perdidas, más visitas."

---

## D. Si algo falla mientras grabás

| Pasa esto | Hacé esto |
|---|---|
| Matías no responde en 30 s | Pará la grabación. Mirá que esté todo prendido (`ARRANQUE.bat`), `pnpm demo:reset` y repetí la escena |
| El panel no se mueve solo | Arriba tiene que decir "En vivo". F5 y repetí |
| Matías responde algo raro | Repetí la escena después de `pnpm demo:reset`. Es IA: cada vez responde un poco distinto |
| No llega el 🔥 a Ventas | Repetí la escena 3. Si vuelve a pasar, mandame captura |
| Matías te saluda como si ya te conociera | Te olvidaste el `pnpm demo:reset` o borrar el historial del chat |
| Se te ve el número o el nombre real en algún lado | Cortalo en la edición |

---

## E. Respuestas para la entrevista

1. **Nombre:** Nodo Propiedades. Que se presente como Matías.
2. **Zonas y propiedades:** Gran Mendoza: Capital, Godoy Cruz, Chacras de Coria, Luján, Maipú, Guaymallén y Las Heras. Casas, departamentos, PH, lotes y locales.
3. **Operaciones:** venta y alquiler. Temporario no.
4. **Cómo hablás:** "Hola! Cómo estás? Te paso las opciones que tengo en esa zona. Si alguna te gusta, coordinamos para que la veas esta semana."
5. **Qué preguntar antes:** si es para comprar o alquilar, la zona y el presupuesto aproximado.
6. **Qué no prometer nunca:** descuentos, precios distintos a los publicados, que una propiedad está reservada o disponible sin confirmarlo, ni plazos de escritura.
7. **Cuándo derivar:** si quiere hacer una oferta o contraoferta, si pide hablar con una persona, si está enojado o si pregunta por financiación o temas legales.
8. **Horario:** lunes a viernes de 9 a 18 y sábados de 9 a 13. Las visitas se coordinan con un asesor, con 24 h de anticipación.

---

## F. Edición (CapCut o DaVinci, los dos gratis)

1. Ponés las 7 escenas en orden.
2. Cortás las esperas largas. Dejá **1 segundo** de "escribiendo…": que se vea que es real, pero sin aburrir.
3. En la escena 3, cuando Martín cambia a "Caliente", hacé zoom (×1,5) sobre esa parte del panel. Lo mismo con el aviso 🔥.
4. Grabás la voz leyendo los textos de cada escena, con auriculares con micrófono y en un lugar sin eco.
5. Música de fondo suave y bajita (en CapCut hay música libre).
6. Al principio, una placa de 3 s con el logo; al final, el cierre.
7. Exportás en 1080p, MP4.
