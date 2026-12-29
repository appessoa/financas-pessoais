const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');
const api = carregar(['Dinheiro.js', 'Faturas.js', 'Importacao.js'], ['importarCartao', 'conciliar', 'resumirFaturas']);
const nu = { nome: 'Nubank', diaFechamento: 28, diaVencimento: 4 };
const tx = (o) => Object.assign({ id: 'x1', date: '2026-12-10T03:00:00.000Z', description: 'Uber', amount: 50, category: 'Taxi and ride-hailing' }, o);
const faturas = [{ id: 'jan', dueDate: '2027-01-04T00:00:00.000Z', totalAmount: 100 }];
const importar = (txs, f = faturas) => api.importarCartao(txs, f, nu, '2026-09-29', []);

test('converte compra em centavos, categoria e mês da fatura', () => {
  const [l] = importar([tx({ billId: undefined, creditCardMetadata: { billId: 'jan' } })]);
  assert.deepEqual([l.valor, l.categoria, l.mesFatura, l.cartao, l.revisar], [5000, 'Transporte', '2027-01', 'Nubank', '']);
});
test('guarda a data da compra no fuso de Recife', () => {
  const de = m => importar([tx({ creditCardMetadata: m })], [])[0].dataCompra;
  assert.equal(de({ installmentNumber: 2, totalInstallments: 5, purchaseDate: '2026-09-23T00:05:47.001Z' }), '2026-09-22');
  assert.equal(de({ purchaseDate: '2026-11-29T00:00:00.000Z' }), '2026-11-29');
  assert.equal(de({}), '2026-12-10');
  assert.equal(de({ installmentNumber: 2, totalInstallments: 5 }), '');
});
test('corrida à noite fica no dia de Recife, não no dia UTC', () => {
  const r = importar([tx({ id: 'a', date: '2026-12-25T01:27:31.396Z' }), tx({ id: 'b', date: '2026-12-19T00:00:00.001Z' }), tx({ id: 'c', date: '2026-12-28' })], []);
  assert.deepEqual(r.map(l => l.data), ['2026-12-24', '2026-12-19', '2026-12-28']);
});
test('pagamento de fatura não é despesa; estorno é negativo', () => {
  const r = importar([tx({ id: 'p', description: 'Pagamento recebido', amount: -90, category: 'Credit card payment' }), tx({ id: 'e', amount: -10 })], []);
  assert.deepEqual(r.map(l => l.valor), [-1000]);
});
test('sem billId não entra em fatura já fechada', () => {
  const r = importar([tx({ id: 'a', date: '2026-12-27' })]).filter(l => l.origem === 'banco');
  assert.equal(r[0].mesFatura, '2027-02');
});
test('fatura fechada ganha a linha da diferença até o total oficial', () => {
  const r = importar([tx({ creditCardMetadata: { billId: 'jan' } })]);
  const ajuste = r.find(l => l.origem === 'ajuste');
  assert.deepEqual([ajuste.valor, ajuste.mesFatura, ajuste.revisar], [5000, '2027-01', 'diferenca']);
});
test('categoria desconhecida vai para revisar; regra tem prioridade', () => {
  const t = tx({ category: 'Shopping', description: 'Pb*Revista' });
  assert.equal(importar([t], [])[0].revisar, 'categoria');
  const [l] = api.importarCartao([t], [], nu, '2026-09-29', [{ contem: 'revista', categoria: 'Lazer' }]);
  assert.deepEqual([l.categoria, l.revisar], ['Lazer', '']);
});
test('importar de novo não duplica e mantém a categoria corrigida', () => {
  const antigo = { ...importar([tx()], [])[0], categoria: 'Lazer' };
  const r = api.conciliar([antigo], importar([tx()], []), ['Nubank']);
  assert.deepEqual(r.map(l => [l.id, l.categoria]), [['x1', 'Lazer']]);
});
test('banco troca o id: continua uma linha, com o id interno antigo', () => {
  const r = api.conciliar(importar([tx()], []), importar([tx({ id: 'x2' })], []), ['Nubank']);
  assert.deepEqual(r.map(l => [l.id, l.idExterno]), [['x1', 'x2']]);
});
test('duas compras iguais continuam duas', () => {
  const duas = importar([tx(), tx({ id: 'x2' })], []);
  assert.equal(api.conciliar(duas, duas, ['Nubank']).length, 2);
});
test('não apaga manuais nem cartões que não foram lidos', () => {
  const outros = [{ id: 'm', origem: 'manual', cartao: 'Nubank' }, { id: 'i', origem: 'banco', cartao: 'Inter' }];
  assert.deepEqual(api.conciliar(outros, [], ['Nubank']).map(l => l.id), ['m', 'i']);
});
test('resumo soma por mês e cartão', () => {
  assert.deepEqual(api.resumirFaturas([{ mesFatura: '2027-02', cartao: 'Nubank', valor: 100 }, { mesFatura: '2027-02', cartao: 'Nubank', valor: 50 }]),
    [{ mesFatura: '2027-02', cartao: 'Nubank', total: 150 }]);
});

test('histórico anterior à janela é preservado', () => {
  const velho = { id: 'v', idExterno: 'v', origem: 'banco', cartao: 'Nubank', mesFatura: '2026-09' };
  assert.deepEqual(api.conciliar([velho], importar([tx()], []), ['Nubank']).map(l => l.id), ['v', 'x1']);
});
test('regra nova vale para linha que ainda estava sem categoria', () => {
  const t = tx({ category: 'Shopping', description: 'Pb*Revista' });
  const novo = api.importarCartao([t], [], nu, '2026-09-29', [{ contem: 'revista', categoria: 'Lazer' }]);
  assert.equal(api.conciliar(importar([t], []), novo, ['Nubank'])[0].categoria, 'Lazer');
});
test('fatura sem nenhuma compra lida não vira uma diferença gigante', () => {
  assert.deepEqual(importar([]), []);
});

const parcela = (n, date) => tx({ id: 'p' + n, date, description: 'LOJA*EXEMPLO', amount: 71.35, creditCardMetadata: { installmentNumber: n, totalInstallments: 18 } });
const mp = { nome: 'MercadoPago', diaFechamento: 29, diaVencimento: 4 };
const comBuraco = [parcela(4, '2026-11-25'), parcela(6, '2027-01-25')];

test('parcela que o banco pulou é completada no mês dela', () => {
  const r = api.importarCartao(comBuraco, [], mp, '2026-09-29', []);
  const p = r.find(l => l.parcelaAtual === 5);
  assert.deepEqual([p.mesFatura, p.valor, p.origem], ['2027-01', 7135, 'projetado']);
  assert.equal(r.length, 3);
});
test('quando o banco manda a parcela, a projetada sai', () => {
  const antes = api.importarCartao(comBuraco, [], mp, '2026-09-29', []);
  const depois = api.importarCartao(comBuraco.concat(parcela(5, '2026-12-25')), [], mp, '2026-09-29', []);
  const r = api.conciliar(antes, depois, ['MercadoPago']);
  assert.deepEqual(r.map(l => l.parcelaAtual).sort(), [4, 5, 6]);
  assert.ok(r.every(l => l.origem === 'banco'));
});
test('fatura que o banco informa como zero não apaga as compras', () => {
  const r = importar([tx({ creditCardMetadata: { billId: 'jan' } })], [{ id: 'jan', dueDate: '2027-01-04', totalAmount: 0 }]);
  assert.deepEqual(r.map(l => l.valor), [5000]);
});

test('mesma compra com o nome cortado pelo banco também é completada', () => {
  const p4 = parcela(4, '2026-11-25');
  p4.description = 'LOJA*EXEMPLOETADOBEB';
  const r = api.importarCartao([p4, parcela(6, '2027-01-25'), parcela(7, '2027-02-22')], [], mp, '2026-09-29', []);
  assert.deepEqual(r.filter(l => l.origem === 'projetado').map(l => [l.parcelaAtual, l.mesFatura]), [[5, '2027-01']]);
});

test('compra em moeda estrangeira entra pelo valor em reais e some a diferença', () => {
  const r = importar([tx({ description: 'Servico em Dolar', amount: 10.5, currencyCode: 'USD', amountInAccountCurrency: 59.1 })],
    [{ id: 'jan', dueDate: '2027-01-04T00:00:00.000Z', totalAmount: 59.1, }]);
  const lista = Array.isArray(r) ? r : r.lancamentos;
  assert.deepEqual(lista.map(l => l.valor), [5910]);
});
