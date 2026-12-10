/** Textos de la portada. Solo cosas que el sistema hace hoy. */

export const TELEGRAM_BOT_URL = 'https://t.me/nodoprop_bot';

export const NOCHE = [
  {
    hora: '23:14',
    titulo: 'Lucía escribe tres mensajes seguidos',
    texto: 'Matías espera a que termine, como haría una persona, y contesta una sola vez a todo.',
  },
  {
    hora: '23:14',
    titulo: 'Le manda las propiedades que entran',
    texto:
      'Solo las disponibles, del tipo y la zona que pidió y dentro de su presupuesto. Cada una con foto, precio y el link a la ficha.',
  },
  {
    hora: '23:16',
    titulo: 'Pide ir a ver una',
    texto: 'Matías le pasa un link con los horarios libres. Lucía elige el sábado a las 10 y el turno queda reservado.',
  },
  {
    hora: '09:02',
    titulo: 'Te enterás en el grupo de Ventas',
    texto: 'Con el nombre, la propiedad y el horario. Confirmás desde la Agenda y a Lucía le llega el aviso.',
  },
  {
    hora: 'Viernes 10:00',
    titulo: 'Le recuerda la visita',
    texto: 'Un día antes, Matías le escribe para recordarle la cita. Nadie de la oficina tiene que acordarse.',
  },
] as const;

export const INCLUYE = [
  {
    titulo: 'Atiende',
    items: [
      'Responde en segundos, de día y de noche',
      'Si le escriben varios mensajes seguidos, contesta una vez',
      'Pregunta lo justo: zona, presupuesto, compra o alquiler',
      'Si le preguntan, dice que es un asistente virtual',
    ],
  },
  {
    titulo: 'Muestra propiedades',
    items: [
      'Fichas con foto, precio y link para compartir',
      'Solo las disponibles y dentro del presupuesto',
      'Los precios salen de tu catálogo, nunca los inventa',
      'El catálogo se edita desde el panel',
    ],
  },
  {
    titulo: 'Agenda visitas',
    items: [
      'Formulario con tus horarios libres',
      'Confirmás con un clic y al cliente le llega el aviso',
      'Recordatorio automático el día anterior',
    ],
  },
  {
    titulo: 'Te pasa la charla',
    items: [
      'Aviso en el grupo de Ventas cuando alguien está listo',
      'Seña, contraoferta o reclamo: deja de responder y sigue tu equipo',
      'Seguimiento a quien dejó de contestar',
    ],
  },
  {
    titulo: 'Ordena tu día',
    items: [
      'Mi día: a quién llamar primero y qué visitas hay',
      'Clientes por etapa, de la consulta al cierre',
      'El siguiente paso de cada cliente',
      'Resultados: clientes activos, calientes y visitas pedidas',
    ],
  },
  {
    titulo: 'Habla como tu equipo',
    items: [
      'Lo configurás con una entrevista: tono, zonas y a quién derivar',
      'Lo probás desde el panel antes de que hable con clientes',
    ],
  },
] as const;

export const FAQS = [
  {
    p: '¿El cliente sabe que habla con un asistente?',
    r: 'Si lo pregunta, Matías le dice que es el asistente virtual de la inmobiliaria y le ofrece hablar con una persona del equipo. Nunca se hace pasar por alguien que no es.',
  },
  {
    p: '¿Puede dar un precio equivocado?',
    r: 'Los precios salen de tu catálogo, no de la inteligencia artificial. Si una propiedad está reservada o se pasa del presupuesto del cliente, no la ofrece.',
  },
  {
    p: '¿Qué pasa si el cliente quiere negociar o dejar una seña?',
    r: 'Matías avisa en el grupo de Ventas con un resumen de la charla y deja de responder en esa conversación, para que siga alguien del equipo.',
  },
  {
    p: '¿Por dónde atiende?',
    r: 'Hoy atiende por Telegram. WhatsApp es la próxima conexión.',
  },
  {
    p: '¿Dónde quedan las conversaciones?',
    r: 'En el panel y en las planillas de Google de tu inmobiliaria. Desde el panel podés leer cada charla y escribirle al cliente.',
  },
  {
    p: '¿Qué necesito para empezar?',
    r: 'Tu lista de propiedades, con fotos si las tenés, y unos minutos para la entrevista de configuración: cómo habla, qué zonas trabajás y a quién le pasa las consultas.',
  },
] as const;
