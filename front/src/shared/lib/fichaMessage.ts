import propiedadMedia from '../../data/propiedadMedia.json';

type MediaEntry = {
  titulo?: string;
  caption?: string;
  zona?: string;
  precio?: string;
  linkFicha?: string;
  fotos?: string[];
};

const MEDIA = propiedadMedia as Record<string, MediaEntry>;

/** Mismo form de cita que usa el bot TG (webhook n8n). */
const publicBase = String(import.meta.env.VITE_PUBLIC_BASE_URL || 'http://localhost:5678').replace(
  /\/$/,
  '',
);
export const CITA_FORM_BASE = publicBase + '/webhook/cita-form';

export function buildAgendaLink(
  chatId: string,
  nombre = '',
  canal: 'telegram' | 'whatsapp' | string = 'telegram',
): string {
  const id = String(chatId || '').trim();
  if (!id) return CITA_FORM_BASE;
  return (
    CITA_FORM_BASE +
    '?chat_id=' +
    encodeURIComponent(id) +
    '&nombre=' +
    encodeURIComponent(String(nombre || '')) +
    '&canal=' +
    encodeURIComponent(String(canal || 'telegram'))
  );
}

/** Arma mensaje listo para Telegram/WA con fichas (texto + links públicos). */
export function buildFichasMessage(propIds: string[]): string {
  const ids = propIds
    .map((id) => String(id || '').trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 3);
  if (!ids.length) return 'Te paso las opciones que veníamos mirando.';

  const blocks = ids.map((id) => {
    const m = MEDIA[id];
    if (!m) return `· ${id}`;
    const head = m.titulo || m.caption || id;
    const zona = m.zona ? ` (${m.zona})` : '';
    const precio = m.precio ? ` — ${m.precio}` : '';
    const link = m.linkFicha ? `\n${m.linkFicha}` : '';
    return `· ${head}${zona}${precio}${link}`;
  });

  return `Te paso las fichas:\n\n${blocks.join('\n\n')}\n\nCuál te gustó más?`;
}

export function buildAgendaMessage(
  link: string,
  opts?: { chatId?: string; nombre?: string; canal?: string },
): string {
  let url = String(link || '').trim();
  if (!url && opts?.chatId) {
    url = buildAgendaLink(opts.chatId, opts.nombre, opts.canal);
  }
  if (!url) {
    return 'Dale, coordinamos la visita. Te confirmo el día y la hora por acá.';
  }
  return `Dale, coordinamos. Elegí el día y la hora que te queden mejor acá:\n${url}\n\nApenas lo completes te confirmo.`;
}

export function primaryPhotoUrl(propId: string): string | null {
  const m = MEDIA[String(propId || '').trim().toUpperCase()];
  const foto = m?.fotos?.[0];
  return foto ? String(foto) : null;
}
