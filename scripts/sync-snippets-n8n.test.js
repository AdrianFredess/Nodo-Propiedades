'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { bloques, sincronizar } = require('./sync-snippets-n8n');

test('encuentra cada función y constante de las librerías', () => {
  const b = bloques(fs.readFileSync(path.join(__dirname, 'snippets', 'matias-pulir.js'), 'utf8'));
  for (const n of ['acentuarChat', 'humanizarChat', 'FRASES_BOT', 'FUERA_DE_MENDOZA', 'aclararZonaFuera', 'pulirSalidaMatias']) assert.ok(b.has(n), n);
  assert.ok(b.get('aclararZonaFuera').endsWith('\n}\n'));
  assert.ok(b.get('FUERA_DE_MENDOZA').endsWith(';\n'));
});

test('reemplaza solo lo que cambió y deja el resto del nodo', () => {
  const nodo = 'const x = 1;\nfunction a(t) {\n  return 1;\n}\nfunction b() {\n  return 2;\n}\nresto();\n';
  const libs = new Map([['a', 'function a(t) {\n  return 9;\n}\n'], ['b', 'function b() {\n  return 2;\n}\n'], ['zz', 'function zz() {\n}\n']]);
  const r = sincronizar(nodo, libs);
  assert.deepStrictEqual(r.cambios, ['a']);
  assert.strictEqual(r.code, 'const x = 1;\nfunction a(t) {\n  return 9;\n}\nfunction b() {\n  return 2;\n}\nresto();\n');
  assert.deepStrictEqual(sincronizar(r.code, libs).cambios, []);
});
