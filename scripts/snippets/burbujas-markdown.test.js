'use strict';
const assert = require('assert');
const { describe, it } = require('node:test');

function parseBurbujasMarkdown(inner) {
  return String(inner || '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/^\s*[-*•]\s*/, '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/^(ubicaci[oó]n|detalle|precio|cta)\s*:\s*/i, '')
        .trim(),
    )
    .filter((l) => l && !/^#{2,}/.test(l) && l.length > 2)
    .slice(0, 4);
}

function stripPromesaTruncada(texto) {
  const PROMESA_ENTREGA_RE =
    /\b(te muestro|mir[aá] estas|te paso (estas|opciones|fichas|las|los|unos)|te mando|te env[ií]o|te dejo estas)\b/i;
  let respuestaBot = String(texto || '')
    .replace(PROMESA_ENTREGA_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (
    !respuestaBot ||
    /\bun poco m[aá]s y\s*$/i.test(respuestaBot) ||
    (respuestaBot.length < 28 && /\by\s*$/i.test(respuestaBot))
  ) {
    respuestaBot = 'Tenes algo pensado de zona o presupuesto, o preferis que te muestre opciones?';
  }
  return respuestaBot;
}

describe('burbujas markdown', () => {
  it('parsea lista con Ubicación/Detalle/Precio', () => {
    const inner = `- **Ubicación:** Godoy Cruz, a 3 cuadras del Palmares  
- **Detalle:** Departamento de 2 dormitorios, 68 m², balcón, cochera incluida  
- **Precio:** USD 84 000`;
    const out = parseBurbujasMarkdown(inner);
    assert.equal(out.length, 3);
    assert.match(out[0], /Godoy Cruz/);
    assert.match(out[1], /cochera/i);
    assert.match(out[2], /84/);
  });

  it('no deja "Contame un poco más y" tras strip de promesa', () => {
    assert.notEqual(
      stripPromesaTruncada('Contame un poco más y te paso opciones'),
      'Contame un poco más y',
    );
    assert.match(
      stripPromesaTruncada('Contame un poco más y te paso opciones'),
      /zona|presupuesto|opciones/i,
    );
  });
});
