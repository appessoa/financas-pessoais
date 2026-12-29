const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');

function fetchFalso(respostas, chamadas) {
  return { fetch(url, opts) {
    chamadas.push({ url, opts });
    const r = respostas.shift();
    return { getResponseCode: () => r[0], getContentText: () => JSON.stringify(r[1]) };
  } };
}
const usar = (respostas, chamadas = []) =>
  carregar(['Pluggy.js'], ['pluggyAutenticar', 'pluggyTransacoes', 'textoSeguro'], {
    UrlFetchApp: fetchFalso(respostas, chamadas),
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => ({ PLUGGY_CLIENT_ID: 'id', PLUGGY_CLIENT_SECRET: 'segredo' })[k] }) },
  });

test('autentica e devolve a apiKey', () => {
  assert.equal(usar([[200, { apiKey: 'k' }]]).pluggyAutenticar(), 'k');
});
test('transações seguem o campo next', () => {
  const chamadas = [];
  const api = usar([[200, { results: [{ id: 1 }], next: '?accountId=a&after=1' }], [200, { results: [{ id: 2 }], next: null }]], chamadas);
  assert.deepEqual(api.pluggyTransacoes('k', 'a', '2026-10-01').map(t => t.id), [1, 2]);
  assert.equal(chamadas[1].url, 'https://api.pluggy.ai/v2/transactions?accountId=a&after=1');
});
test('erro HTTP não expõe as chaves', () => {
  assert.throws(() => usar([[401, { message: 'segredo' }]]).pluggyAutenticar(),
    e => /401/.test(e.message) && !/segredo/.test(e.message));
});
test('texto que parece fórmula é neutralizado', () => {
  assert.equal(usar([]).textoSeguro('=1+1'), "'=1+1");
  assert.equal(usar([]).textoSeguro(-12.5), -12.5);
});
