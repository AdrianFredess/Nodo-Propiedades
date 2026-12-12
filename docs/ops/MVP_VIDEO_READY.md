# Video MVP — sistema listo (2026-12-12)

## Hecho
- Un solo envío por mensaje (Telegram + Bot Prueba) en vivo y en JSON.
- WebSocket: emits a `host.docker.internal:3099`, auth panel vacío = abierto, bridge lee `.env`.
- `bot-config` alineado al guion (estilo, zonas, derivar contraofertas).
- `pnpm demo:cero -- --si` corrido: Sheets/CRM vacíos, memoria bots en 0.
- Webhook Telegram realineado a ngrok.
- Tests: matias-pulir 27/27, ignore-owner 6/6, bandeja 7/7, rafaga 7/7.

## Antes de cada escena
1. Panel `http://localhost:5173` → badge **En vivo**.
2. `pnpm demo:reset` (o `demo:cero` si querés borrar todo) + borrar historial del chat en Telegram.
3. Nombre en Telegram: Lucía Gómez / Martín Sosa.

## Servicios
| Qué | URL |
|---|---|
| Panel | http://localhost:5173 |
| n8n | http://localhost:5678 |
| WS | http://localhost:3099/health · ws://127.0.0.1:3099/ws |
| ngrok | https://deranged-defile-comrade.ngrok-free.dev |

## Si se cae algo
`ARRANQUE.bat` — o a mano: docker compose up -d · ngrok · ws-bridge · front · `node scripts/set-telegram-webhook.js`
