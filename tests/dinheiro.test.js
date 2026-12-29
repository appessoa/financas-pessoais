const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');
const { paraCentavos, formatarBRL, ratear } = carregar(['Config.js', 'Dinheiro.js'], ['paraCentavos', 'formatarBRL', 'ratear']);
const meio = [{ pessoa: 'Eu', percentual: 50 }, { pessoa: 'Bia', percentual: 50 }];

test('converte reais em centavos', () => {
  assert.equal(paraCentavos('R$ 2.500,00'), 250000);
  assert.equal(paraCentavos('-R$ 12,30'), -1230);
  assert.equal(paraCentavos(50.47), 5047);
  assert.throws(() => paraCentavos(''), /inválido/i);
});
test('formata em reais', () => {
  assert.equal(formatarBRL(684461), 'R$ 6.844,61');
  assert.equal(formatarBRL(-1230), '-R$ 12,30');
});
test('sem rateio é tudo do dono', () => {
  assert.deepEqual(ratear(10000, []), [{ pessoa: 'Eu', valor: 10000 }]);
});
test('rateio por percentual, com o centavo que sobra na primeira pessoa', () => {
  assert.deepEqual(ratear(20000, [{ pessoa: 'Eu', percentual: 60 }, { pessoa: 'Bia', percentual: 40 }]).map(p => p.valor), [12000, 8000]);
  assert.deepEqual(ratear(1001, meio).map(p => p.valor), [501, 500]);
  assert.deepEqual(ratear(-1001, meio).map(p => p.valor), [-501, -500]);
});
test('recusa rateio que não fecha com o total', () => {
  assert.throws(() => ratear(10000, [{ pessoa: 'Bia', valor: 4000 }]), /soma/i);
  assert.throws(() => ratear(10000, [{ pessoa: 'Bia', percentual: 40 }]), /soma/i);
});
