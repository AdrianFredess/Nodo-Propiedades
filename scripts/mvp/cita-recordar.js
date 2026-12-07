#!/usr/bin/env node
'use strict';
/** pnpm cita:recordar — corre ya el recordatorio de visitas (CITA-02), sin esperar los 15 minutos. */
const { loadEnv } = require('../lib/n8n-http-helper');

loadEnv();
const base = (process.env.N8N_LOCAL_URL || 'http://127.0.0.1:5678').replace(/\/$/, '');
fetch(base + '/webhook/cita-recordatorio-probar', { headers: { 'X-Panel-Token': process.env.PANEL_API_TOKEN || '' } })
  .then((r) => {
    console.log(r.ok ? 'Listo: si hay visitas confirmadas en las próximas 24 h, ya les llegó el recordatorio.' : `n8n respondió ${r.status}`);
    process.exit(r.ok ? 0 : 1);
  })
  .catch((e) => {
    console.error('No se pudo llamar a n8n:', e.message);
    process.exit(1);
  });
