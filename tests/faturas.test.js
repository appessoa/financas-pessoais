const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');
const { mesDaFatura, somarMes } = carregar(['Faturas.js'], ['mesDaFatura', 'somarMes']);
const nu = { diaFechamento: 28, diaVencimento: 4 };

test('compra antes do fechamento vence no mês seguinte', () => {
  assert.equal(mesDaFatura('2026-12-24', nu), '2027-01');
});
test('compra no dia do fechamento vai para a fatura seguinte', () => {
  assert.equal(mesDaFatura('2026-12-28', nu), '2027-02');
});
test('fechamento 31 em fevereiro usa o último dia', () => {
  const c = { diaFechamento: 31, diaVencimento: 10 };
  assert.equal(mesDaFatura('2027-02-27', c), '2027-03');
  assert.equal(mesDaFatura('2027-02-28', c), '2027-04');
});
test('soma de mês vira o ano', () => {
  assert.equal(somarMes('2026-12', 1), '2027-01');
  assert.equal(somarMes('2027-01', -2), '2026-11');
});
