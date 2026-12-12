'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('./matias-pulir');

test('pone tildes en palabras frecuentes', () => {
  assert.strictEqual(
    P.acentuarChat('Buenas, soy Matias de Nodo Propiedades. En que puedo ayudarte?'),
    'Buenas, soy Matías de Nodo Propiedades. En qué puedo ayudarte?',
  );
  assert.strictEqual(
    P.acentuarChat('Tenes algo pensado de zona o presupuesto aca o preferis que te muestre opciones?'),
    'Tenés algo pensado de zona o presupuesto acá o preferís que te muestre opciones?',
  );
  assert.strictEqual(P.acentuarChat('Decime cual te interesa'), 'Decime cuál te interesa');
  assert.strictEqual(P.acentuarChat('Mira estas'), 'Mirá estas');
  assert.strictEqual(P.acentuarChat('Que zona te queda mejor?'), 'Qué zona te queda mejor?');
  assert.strictEqual(P.acentuarChat('Cuantos dormitorios necesitas?'), 'Cuántos dormitorios necesitás?');
});

test('no rompe lo que ya está bien ni casos ambiguos', () => {
  assert.strictEqual(P.acentuarChat('Mirá, ¿tenés zona?'), 'Mirá, ¿tenés zona?');
  assert.strictEqual(P.acentuarChat('Te paso las que mejor encajan'), 'Te paso las que mejor encajan');
  assert.strictEqual(P.acentuarChat('Es la casa que estas buscando'), 'Es la casa que estas buscando');
  assert.strictEqual(P.acentuarChat('la cual tiene pileta'), 'la cual tiene pileta');
});

test('no toca links ni ids', () => {
  const s = 'Mira MZA-031: https://x.ngrok.dev/webhook/cita-form?nombre=Matias&zona=aca';
  assert.strictEqual(P.acentuarChat(s), 'Mirá MZA-031: https://x.ngrok.dev/webhook/cita-form?nombre=Matias&zona=aca');
});

test('no se presenta de nuevo a mitad de la charla', () => {
  assert.strictEqual(
    P.sinPresentacionRepetida(
      'Buenas, soy Matias de Nodo Propiedades. En que puedo ayudarte? Eso de Buenos Aires no es nuestro foco, trabajamos solo en Mendoza.',
      true,
    ),
    'Eso de Buenos Aires no es nuestro foco, trabajamos solo en Mendoza.',
  );
});

test('primer mensaje: presentación sí, "en qué puedo ayudarte" antes de la respuesta no', () => {
  assert.strictEqual(
    P.sinPresentacionRepetida('Hola, soy Matías de Nodo Propiedades. En qué puedo ayudarte? Trabajamos solo en Mendoza.', false),
    'Hola, soy Matías de Nodo Propiedades. Trabajamos solo en Mendoza.',
  );
  assert.strictEqual(
    P.sinPresentacionRepetida('Hola, soy Matías de Nodo Propiedades. En qué puedo ayudarte?', false),
    'Hola, soy Matías de Nodo Propiedades. En qué puedo ayudarte?',
  );
});

test('si sacar la presentación deja vacío, queda el original', () => {
  assert.strictEqual(P.sinPresentacionRepetida('Hola, soy Matias de Nodo Propiedades.', true), 'Hola, soy Matias de Nodo Propiedades.');
});

test('frases de plantilla raras', () => {
  assert.strictEqual(P.pulirSalidaMatias('Mira, estas te pueden cerrar', {}), 'Mirá, estas te pueden interesar');
  assert.strictEqual(P.pulirSalidaMatias('Decime cual te interesa y vemos visita', {}), 'Decime cuál te interesa y coordinamos una visita');
  assert.strictEqual(P.pulirSalidaMatias('Lo siento, solo trabajamos en Mendoza.', {}), 'Solo trabajamos en Mendoza.');
  assert.strictEqual(P.pulirSalidaMatias('Perdon, se corto un toque. Me repetis que necesitas?', {}), 'Perdón, se cortó un momento. Me repetís qué necesitás?');
});

test('fichas del último turno', () => {
  const h = [
    { role: 'user', content: 'mandame opciones' },
    { role: 'assistant', content: 'Mirá estas', fichas: ['MZA-017', 'MZA-020'] },
    { role: 'user', content: 'a ver' },
  ];
  assert.deepStrictEqual(P.fichasUltimoTurno(h), ['MZA-017', 'MZA-020']);
  assert.ok(P.mismasFichas(['MZA-020', 'mza-017'], ['MZA-017', 'MZA-020']));
  assert.ok(!P.mismasFichas(['MZA-020'], ['MZA-017', 'MZA-020']));
  assert.deepStrictEqual(P.fichasUltimoTurno([{ role: 'assistant', content: 'hola' }]), []);
});

test('está y él', () => {
  assert.strictEqual(P.acentuarChat('Esa ya no esta disponible.'), 'Esa ya no está disponible.');
  assert.strictEqual(P.acentuarChat('El te escribe por aca.'), 'Él te escribe por acá.');
  assert.strictEqual(P.acentuarChat('Cualquier duda escribi y te atiende el.'), 'Cualquier duda escribí y te atiende él.');
  assert.strictEqual(P.acentuarChat('Mirá esta casa'), 'Mirá esta casa');
});

test('fichas: ignora la respuesta de este mismo turno', () => {
  const h = [
    { role: 'user', content: 'hola' },
    { role: 'assistant', content: 'Hola, soy Matías' },
    { role: 'user', content: 'mandame opciones' },
    { role: 'assistant', content: 'Mirá estas', fichas: ['MZA-017'] },
  ];
  // segunda pasada del mismo mensaje: el turno anterior no tenía fichas
  assert.deepStrictEqual(P.fichasUltimoTurno(h, 'mandame opciones'), []);
  // mensaje nuevo "a ver" (todavía no está en el historial): el anterior sí tenía
  assert.deepStrictEqual(P.fichasUltimoTurno(h, 'a ver'), ['MZA-017']);
  // "a ver" ya agregado al historial
  assert.deepStrictEqual(P.fichasUltimoTurno([...h, { role: 'user', content: 'a ver' }], 'a ver'), ['MZA-017']);
});

test('separadores y zona fuera de Mendoza', () => {
  assert.strictEqual(P.pulirSalidaMatias('Tenés algo pensado? ---', {}), 'Tenés algo pensado?');
  assert.strictEqual(
    P.pulirSalidaMatias('Tenés algo pensado de zona?', { textoUsuario: 'hola, tenes deptos por buenos aires?', yaSePresento: true }),
    'Por ahora trabajamos solo en el Gran Mendoza, no tenemos propiedades en Buenos Aires. Tenés algo pensado de zona?',
  );
  assert.strictEqual(
    P.pulirSalidaMatias('Trabajamos solo en Mendoza. Te muestro?', { textoUsuario: 'algo en cordoba?' }),
    'Trabajamos solo en Mendoza. Te muestro?',
  );
  assert.strictEqual(P.aclararZonaFuera('Dale', 'busco en godoy cruz'), 'Dale');
});

test('aviso de zona después de la presentación', () => {
  assert.strictEqual(
    P.aclararZonaFuera('Buenas, soy Matías de Nodo Propiedades. Tenés algo pensado?', 'hola, tenes deptos por buenos aires?'),
    'Buenas, soy Matías de Nodo Propiedades. Por ahora trabajamos solo en el Gran Mendoza, no tenemos propiedades en Buenos Aires. Tenés algo pensado?',
  );
});

test('intro del modelo', () => {
  assert.strictEqual(
    P.introDelModelo('¡Genial! Tengo varias opciones en Godoy Cruz que pueden interesarte. ###MOSTRAR_PROPIEDADES### ["MZA-017"] ###FIN### Cual te copa más?'),
    'Genial, tengo varias opciones en Godoy Cruz que pueden interesarte.',
  );
  assert.strictEqual(P.introDelModelo('Tengo una a USD 139.000 ###MOSTRAR_PROPIEDADES###'), '');
  assert.strictEqual(P.introDelModelo('Cual te gusta? ###MOSTRAR_PROPIEDADES###'), '');
  assert.strictEqual(P.introDelModelo('Hola, sin fichas'), '');
  assert.strictEqual(
    P.introDelModelo('Te paso tres opciones que encajan con lo que buscás. ###MOSTRAR_PROPIEDADES###', 'Te paso tres opciones que encajan con lo que buscás.'),
    '',
  );
});

test('fichas dentro del presupuesto', () => {
  const rows = [
    { id: 'MZA-033', precio: '84000 USD' },
    { id: 'MZA-034', precio: 'USD 89.500' },
    { id: 'MZA-004', precio: '98500 USD' },
  ];
  assert.deepStrictEqual(P.filtrarPorPresupuesto(['MZA-034', 'MZA-033', 'MZA-004'], rows, '90000'), ['MZA-034', 'MZA-033']);
  assert.deepStrictEqual(P.filtrarPorPresupuesto(['MZA-034', 'MZA-033', 'MZA-004'], rows, '90 mil'), ['MZA-034', 'MZA-033']);
  assert.deepStrictEqual(P.filtrarPorPresupuesto(['MZA-004'], rows, '50000'), ['MZA-004']);
  assert.deepStrictEqual(P.filtrarPorPresupuesto(['MZA-004'], rows, ''), ['MZA-004']);
  assert.deepStrictEqual(P.filtrarPorPresupuesto(['MZA-004'], rows, 'ARS 650.000/mes'), ['MZA-004']);
});

test('zonas con mayúscula y sin cantidades en la intro', () => {
  assert.strictEqual(P.acentuarChat('En godoy cruz mira estas'), 'En Godoy Cruz mirá estas');
  assert.strictEqual(P.acentuarChat('casa en chacras de coria y lujan de cuyo'), 'casa en Chacras de Coria y Luján de Cuyo');
  assert.strictEqual(P.introDelModelo('Te paso tres opciones que encajan. ###MOSTRAR_PROPIEDADES###'), '');
});

test('intro: exclamación en el medio', () => {
  assert.strictEqual(
    P.introDelModelo('¡Listo! Acá tenés algunas opciones que encajan con lo que buscás. ###MOSTRAR_PROPIEDADES###'),
    'Listo, acá tenés algunas opciones que encajan con lo que buscás.',
  );
});

test('"unas estas" de la librería vieja', () => {
  assert.strictEqual(P.pulirSalidaMatias('Genial, te paso unas estas en Godoy Cruz', {}), 'Genial, te paso unas opciones en Godoy Cruz');
});

test('no reenvía fichas aunque en el medio haya una respuesta sin fichas', () => {
  const h = [
    { role: 'user', content: 'depto en godoy cruz' },
    { role: 'assistant', content: 'Mirá estas', fichas: ['MZA-021', 'MZA-033'] },
    { role: 'user', content: 'hasta 90 mil' },
    { role: 'assistant', content: 'Esas entran justo' },
  ];
  assert.deepStrictEqual(P.fichasUltimoTurno(h, 'a ver'), ['MZA-021', 'MZA-033']);
});

test('sin negritas de markdown', () => {
  assert.strictEqual(P.pulirSalidaMatias('Tengo un **depto** lindo', {}), 'Tengo un depto lindo');
});

test('voseo y Chacras de Coria', () => {
  assert.strictEqual(
    P.pulirSalidaMatias('Tenés algún rango o prefieres que te muestre opciones en Chacras de Coría?', {}),
    'Tenés algún rango o preferís que te muestre opciones en Chacras de Coria?',
  );
  assert.strictEqual(P.pulirSalidaMatias('Quieres verla?', {}), 'Querés verla?');
});

test('respeta los párrafos', () => {
  // mvp-36: el link pasa a su propia línea; el párrafo (otra burbuja) se mantiene.
  assert.strictEqual(P.pulirSalidaMatias('Elegí el horario acá: https://x.dev/a\n\nAdrián te confirma por acá.', {}), 'Elegí el horario acá:\nhttps://x.dev/a\n\nAdrián te confirma por acá.');
});

test('"Soy Matías, el asesor" a mitad de charla no deja "El asesor." suelto', () => {
  assert.strictEqual(
    P.sinPresentacionRepetida('Soy Matías, el asesor. ¿Tenés un rango de precio?', true),
    '¿Tenés un rango de precio?',
  );
});

test('primer mensaje con "¿En qué puedo ayudarte?" y después la pregunta', () => {
  assert.strictEqual(
    P.sinPresentacionRepetida('Buenas, soy Matías de Nodo Propiedades. ¿En qué puedo ayudarte? Tenés algo pensado de presupuesto?', false),
    'Buenas, soy Matías de Nodo Propiedades. Tenés algo pensado de presupuesto?',
  );
});

test('se lee como un chat de celular', () => {
  assert.strictEqual(P.humanizarChat('¡Hola! ¿Buscás para comprar?'), 'Hola! Buscás para comprar?');
  assert.strictEqual(P.humanizarChat('Genial!! Te paso estas! Dale!'), 'Genial! Te paso estas. Dale.');
  assert.strictEqual(P.humanizarChat('Tengo dos — una en Godoy Cruz; otra en Capital'), 'Tengo dos, una en Godoy Cruz, otra en Capital');
  assert.strictEqual(P.humanizarChat('¡Claro! Te paso las opciones.'), 'Te paso las opciones.');
  assert.strictEqual(P.humanizarChat('Te paso las opciones. ¿Hay algo más en lo que pueda ayudarte?'), 'Te paso las opciones.');
  assert.strictEqual(P.humanizarChat('Claro, te paso las opciones'), 'Claro, te paso las opciones');
  assert.strictEqual(P.humanizarChat('Elegí acá: https://x.dev/cita-form?chat_id=1&n=a!!'), 'Elegí acá: https://x.dev/cita-form?chat_id=1&n=a!!');
  assert.strictEqual(P.humanizarChat('Mirá estas\n\nAdrián te confirma por acá.'), 'Mirá estas\n\nAdrián te confirma por acá.');
  assert.strictEqual(P.humanizarChat('USD 89.500; 74 m²'), 'USD 89.500, 74 m²');
});

test('nombrar Mendoza no alcanza para aclarar que no hay en otra provincia', () => {
  assert.strictEqual(
    P.aclararZonaFuera('Buenas, soy Matías de Nodo Propiedades. Tenés algo pensado de zona en Mendoza?', 'hola, tenes deptos por buenos aires?'),
    'Buenas, soy Matías de Nodo Propiedades. Por ahora trabajamos solo en el Gran Mendoza, no tenemos propiedades en Buenos Aires. Tenés algo pensado de zona en Mendoza?',
  );
  assert.strictEqual(
    P.aclararZonaFuera('En Buenos Aires no tenemos propiedades, trabajamos en Mendoza.', 'algo en buenos aires?'),
    'En Buenos Aires no tenemos propiedades, trabajamos en Mendoza.',
  );
});

test('frase que perdió el punto', () => {
  assert.strictEqual(P.humanizarChat('Qué lindo día Tenés algo pensado?'), 'Qué lindo día. Tenés algo pensado?');
  assert.strictEqual(P.humanizarChat('Buenas, soy Matías de Nodo Propiedades'), 'Buenas, soy Matías de Nodo Propiedades');
});

test('el que tiene las opciones es Matías', () => {
  assert.strictEqual(P.pulirSalidaMatias('Genial, tienes varias opciones en Godoy Cruz', {}), 'Genial, tengo varias opciones en Godoy Cruz');
  assert.strictEqual(P.pulirSalidaMatias('Tenés algo pensado?', {}), 'Tenés algo pensado?');
});

test('mvp-36: "gustaría que" no se vuelve "gustaría qué"', () => {
  assert.strictEqual(P.acentuarChat('Te gustaria que te pase la info completa?'), 'Te gustaría que te pase la info completa?');
  assert.strictEqual(P.acentuarChat('Necesitaria que me confirmes la zona?'), 'Necesitaría que me confirmes la zona?');
  assert.strictEqual(P.acentuarChat('En que zona buscas?'), 'En qué zona buscás?');
  assert.strictEqual(P.acentuarChat('A que hora te queda bien?'), 'A qué hora te queda bien?');
});

test('mvp-36: sin links a localhost ni códigos internos', () => {
  assert.strictEqual(P.limpiarParaCliente('Tiene cochera. Ficha: http://localhost:5173/p/MZA-033/02e1'), 'Tiene cochera.');
  assert.strictEqual(P.limpiarParaCliente('El depto de Godoy Cruz (MZA\u2011021) no tiene cochera'), 'El depto de Godoy Cruz no tiene cochera');
  assert.strictEqual(P.limpiarParaCliente('Mirá: http://127.0.0.1:5173/p/x y avisame'), 'Mirá y avisame');
});

test('mvp-36: el link de la agenda va en su propia línea', () => {
  assert.strictEqual(
    P.limpiarParaCliente('Elegí el horario (fijate los del sábado): https://x.ngrok-free.dev/webhook/cita-form?chat_id=1 Adrián te confirma por acá'),
    'Elegí el horario (fijate los del sábado):\nhttps://x.ngrok-free.dev/webhook/cita-form?chat_id=1\nAdrián te confirma por acá',
  );
  assert.strictEqual(P.pulirSalidaMatias('Dale. Elegí acá: https://x.dev/a?b=1', { yaSePresento: true }), 'Dale. Elegí acá:\nhttps://x.dev/a?b=1');
});

test('mvp-36: códigos sueltos en una frase', () => {
  assert.strictEqual(P.limpiarParaCliente('Sí, la casa MZA-016 tiene expensas'), 'Sí, la casa tiene expensas');
  assert.strictEqual(P.limpiarParaCliente('La MZA-016 tiene pileta'), 'La propiedad tiene pileta');
  assert.strictEqual(P.limpiarParaCliente('El MZA-003 está en Capital'), 'El inmueble está en Capital');
});

test('mvp-36: signos que se pierden y frases dobles', () => {
  assert.strictEqual(P.limpiarParaCliente('Genial Si tenés otra consulta, decime'), 'Genial. Si tenés otra consulta, decime');
  assert.strictEqual(P.limpiarParaCliente('En este momento ahora mismo no tengo nada'), 'Ahora mismo no tengo nada');
  assert.strictEqual(P.limpiarParaCliente('Dale, te paso'), 'Dale, te paso');
});
