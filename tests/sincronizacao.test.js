const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');

function ambiente({ falhar = false, contas = [{ id: 'c1', name: 'platinum', type: 'CREDIT' }] } = {}) {
  const abas = {};
  const aba = nome => ({
    getDataRange: () => ({ getValues: () => abas[nome].length ? abas[nome] : [['']] }),
    getRange: () => ({ setNumberFormat() { return this; }, setValues(v) { abas[nome] = v.map(l => l.slice()); } }),
    clearContents() { abas[nome] = []; }, setFrozenRows() {}, getLastRow: () => abas[nome].length,
  });
  const planilha = {
    getSheetByName: n => (n in abas ? aba(n) : null),
    insertSheet: n => { abas[n] = []; return aba(n); },
  };
  const api = carregar(['Config.js', 'Dinheiro.js', 'Faturas.js', 'Importacao.js', 'Sincronizacao.js'], ['atualizar'], {
    SpreadsheetApp: { getActive: () => planilha },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: d => d.toISOString().slice(0, 10) },
    textoSeguro: v => v,
    propriedade_: () => 'item1',
    pluggyAutenticar: () => 'k',
    pluggyContas: () => contas.concat({ id: 'b', name: 'conta', type: 'BANK' }),
    pluggyTransacoes: () => {
      if (falhar) throw new Error('Pluggy respondeu 500');
      return [{ id: 't1', date: '2026-12-28T12:00:00Z', description: 'Uber', amount: 25.5, category: 'Taxi and ride-hailing' }];
    },
    pluggyFaturas: () => [],
  });
  return { api, abas };
}

test('grava lançamentos e resumo em reais', () => {
  const { api, abas } = ambiente();
  api.atualizar();
  assert.equal(abas.Lancamentos.length, 2);
  assert.deepEqual(abas.Resumo[1], ['2027-02', 'Nubank', 25.5]);
});
test('rodar duas vezes não duplica', () => {
  const { api, abas } = ambiente();
  api.atualizar();
  api.atualizar();
  assert.equal(abas.Lancamentos.length, 2);
});
test('falha na leitura não apaga o que existe', () => {
  const { api, abas } = ambiente({ falhar: true });
  abas.Lancamentos = [['id'], ['guardado']];
  assert.throws(() => api.atualizar(), /500/);
  assert.equal(abas.Lancamentos[1][0], 'guardado');
});

test('cartão ainda não cadastrado aparece em Contas e não trava os outros', () => {
  const { api, abas } = ambiente({ contas: [{ id: 'c1', name: 'platinum', type: 'CREDIT' }, { id: 'c2', name: 'gold', type: 'CREDIT' }] });
  api.atualizar();
  assert.equal(abas.Lancamentos.length, 2);
  assert.deepEqual(abas.Contas.slice(1), [['platinum', 'c1', 'Nubank'], ['gold', 'c2', 'CADASTRAR em Cartoes']]);
});
test('fixa o código da conta, e outro cartão de mesmo nome não se mistura', () => {
  const contas = [{ id: 'c1', name: 'platinum', type: 'CREDIT' }];
  const { api, abas } = ambiente({ contas });
  api.atualizar();
  assert.equal(abas.Cartoes[1][1], 'c1');
  contas.push({ id: 'c9', name: 'platinum', type: 'CREDIT' });
  api.atualizar();
  assert.deepEqual(abas.Contas.slice(1).map(l => l[2]), ['Nubank', 'CADASTRAR em Cartoes']);
});
