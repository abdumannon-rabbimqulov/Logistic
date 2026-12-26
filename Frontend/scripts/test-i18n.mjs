import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { test } from 'node:test';

// Run the real locale module with mock browser storage and React subscription,
// without requiring a browser, server, or another npm dependency.
const dictionary = readFileSync(new URL('../src/i18n/messages.tsv', import.meta.url), 'utf8');
const source = readFileSync(new URL('../src/i18n/language.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
}}).outputText;
const local = new Map();
const storage = { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value) };
const doc = { documentElement: { lang: '' } };
function load() {
  const module = { exports: {} };
  new Function('exports', 'module', 'require', 'localStorage', 'document', 'window', code)(
    module.exports, module, id => id === 'react' ? { useSyncExternalStore: (_, get) => get() } : dictionary,
    storage, doc, {},
  );
  return module.exports;
}
test('all three locales persist and use the actual translated UI', () => {
  const i18n = load();
  assert.equal(i18n.getLanguage(), 'uz');
  assert.equal(i18n.translate('Buyurtmalar'), 'Buyurtmalar');
  i18n.setLanguage('ru');
  assert.equal(doc.documentElement.lang, 'ru');
  assert.equal(i18n.translate('Buyurtmalar'), 'Заказы');
  assert.equal(load().getLanguage(), 'ru');
  i18n.setLanguage('uz_cyrl');
  assert.equal(doc.documentElement.lang, 'uz-Cyrl');
  assert.equal(i18n.translate('Buyurtmalar'), 'Буюртмалар');
  assert.equal(i18n.translate('Yo‘lda'), 'Йўлда');
  assert.equal(i18n.translate('GPS faol'), 'GPS фаол');
  i18n.setLanguage('uz');
  assert.equal(i18n.translate('Buyurtmalar'), 'Buyurtmalar');
});
test('interpolation retains dynamic values and does not translate unknown content', () => {
  const i18n = load();
  i18n.setLanguage('ru');
  assert.equal(i18n.interpolate('{0} manzilini o‘chirish', 'Uy, Toshkent'), 'Удалить адрес Uy, Toshkent');
  assert.equal(i18n.translate('Xabar foydalanuvchidan 123'), 'Xabar foydalanuvchidan 123');
  assert.equal(i18n.isLanguage('en'), false);
});
