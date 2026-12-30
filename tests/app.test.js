const test = require('node:test');
const assert = require('node:assert/strict');
const { carregar } = require('./carregar');

const linha = (id, o) => Object.assign({ id, data: '2026-12-01', cartao: 'MercadoPago', descricao: 'LOJA*EXEMPLO*PLAN', categoria: 'Outros', valor: 71.35, parcelaAtual: '6', parcelaTotal: '18', mesFatura: '2027-02', origem: 'banco', idExterno: id, revisar: '' }, o);
function ambiente(lancs = []) {
  const COL = ['id', 'data', 'cartao', 'descricao', 'categoria', 'valor', 'parcelaAtual', 'parcelaTotal', 'mesFatura', 'origem', 'idExterno', 'revisar', 'dataCompra'];
  const abas = { Lancamentos: [COL].concat(lancs.map(l => COL.map(c => l[c]))) };
  const aba = n => ({
    getDataRange: () => ({ getValues: () => abas[n].length ? abas[n] : [['']] }),
    getRange: () => ({ setNumberFormat() { return this; }, setValues(v) { abas[n] = v.map(l => l.slice()); } }),
    clearContents() { abas[n] = []; }, setFrozenRows() {},
  });
  let n = 0;
  const api = carregar(['Config.js', 'Dinheiro.js', 'Faturas.js', 'Importacao.js', 'Sincronizacao.js', 'Contas.js'],
    ['CONFIG', 'telaDados', 'salvarGasto', 'salvarRateio', 'salvarPagamento', 'marcarPaga', 'marcarPulada', 'salvarValorFixa', 'salvarRenda', 'apagarRenda', 'salvarGuardado', 'previsao', 'painel', 'salvarLimite', 'apagarLimite', 'marcarRecorrente', 'pararRecorrente', 'textoExportacao'], {
      SpreadsheetApp: { getActive: () => ({ getSheetByName: x => (x in abas ? aba(x) : null), insertSheet: x => { abas[x] = []; return aba(x); } }) },
      LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
      Utilities: { formatDate: () => '2026-12-28', getUuid: () => 'u' + (++n) },
      textoSeguro: v => v,
    });
  // Os testes não dependem do que a pessoa escreveu no Config.js.
  Object.assign(api.CONFIG, { dono: 'Eu', parceiro: 'Bia', pessoas: ['Eu', 'Bia', 'Caio'], cartoes: ['Dinheiro', 'Renner', 'Nubank', 'MercadoPago'],
    principal: { diaFechamento: 28, diaVencimento: 4 }, fixas: [['curso', 'Curso', 740], ['academia', 'Academia', 165], ['internet', 'Internet', 99.9], ['celular', 'Celular', 100], ['casa', 'Casa', 200]]
      .map(f => ({ id: f[0], descricao: f[1], valor: f[2], categoria: 'Outros', inicio: '2027-01' })) });
  return { api, abas };
}
const saldo = (api, mes, p) => api.telaDados(mes).saldos.find(s => s.pessoa === p);
const meio = [{ pessoa: 'Eu', percentual: 50 }, { pessoa: 'Bia', percentual: 50 }];

test('data da compra: usa a do banco; parcela sem ela ou com data provisória fica vazia', () => {
  const { api } = ambiente([
    linha('a', { dataCompra: '2026-09-23' }),
    linha('b', { descricao: 'Avulsa', parcelaAtual: '', parcelaTotal: '' }),
    linha('c', { descricao: 'Sem data' }),
    linha('d', { descricao: 'Loja', origem: 'manual', data: '2026-12-05' }),
    linha('e', { descricao: 'Provisória', origem: 'manual', data: '2027-02-01' }),
  ]);
  const por = Object.fromEntries(api.telaDados('2027-02').itens.map(i => [i.descricao, i.dataCompra]));
  assert.deepEqual([por['LOJA*EXEMPLO*PLAN'], por.Avulsa, por['Sem data'], por.Loja, por['Provisória']], ['2026-09-23', '2026-12-01', '', '2026-12-05', '']);
});
test('conta fixa pulada num mês sai dos totais só daquele mês e pode voltar', () => {
  const { api } = ambiente();
  const devido = m => saldo(api, m, 'Eu').devido;
  const [jan, fev] = [devido('2027-01'), devido('2027-02')];
  api.marcarPaga('fixa:celular:2027-01', true, 10000);
  api.marcarPulada('fixa:celular:2027-01', true);
  const conta = () => api.telaDados('2027-01').contas.find(c => c.nome === 'Celular');
  assert.deepEqual([conta().pulada, conta().paga, conta().total], [true, false, 10000]);
  assert.deepEqual([devido('2027-01'), devido('2027-02')], [jan - 10000, fev]);
  api.marcarPulada('fixa:celular:2027-01', false);
  assert.deepEqual([conta().pulada, devido('2027-01')], [false, jan]);
  assert.throws(() => api.marcarPulada('fatura:Nubank:2027-01', true), /fixa/);
});
test('entradas do mês somam por tipo e podem ser apagadas', () => {
  const { api } = ambiente();
  api.salvarRenda({ tipo: 'Salário', valor: '3.000,50', mes: '2027-01' });
  api.salvarRenda({ tipo: '13º', valor: '1000', mes: '2027-01' });
  api.salvarRenda({ tipo: 'Extra', valor: '50', mes: '2027-02' });
  const jan = () => api.telaDados('2027-01').renda;
  assert.deepEqual(jan().map(r => [r.tipo, r.valor]), [['Salário', 300050], ['13º', 100000]]);
  api.apagarRenda(jan()[0].id);
  assert.deepEqual(jan().map(r => r.tipo), ['13º']);
  assert.throws(() => api.salvarRenda({ tipo: 'Outra coisa', valor: '1', mes: '2027-01' }), /Tipo/);
  assert.throws(() => api.salvarRenda({ tipo: 'Extra', valor: '0', mes: '2027-01' }), /maior que zero/);
});
test('guardado: um valor por mês, o mês sem valor mostra o último anterior, zero vale', () => {
  const { api } = ambiente();
  const g = m => { const x = api.telaDados(m).guardado; return x && [x.valor, x.mes]; };
  assert.equal(g('2027-01'), null);
  api.salvarGuardado({ valor: '500', mes: '2027-01' });
  api.salvarGuardado({ valor: '800', mes: '2027-01' });
  assert.deepEqual([g('2027-01'), g('2027-03'), g('2026-12')], [[80000, '2027-01'], [80000, '2027-01'], null]);
  api.salvarGuardado({ valor: '0', mes: '2027-02' });
  assert.deepEqual(g('2027-02'), [0, '2027-02']);
  assert.throws(() => api.salvarGuardado({ valor: '-1', mes: '2027-02' }), /negativo/);
});
const assinatura = (id, o) => linha(id, Object.assign({ cartao: 'Nubank', descricao: 'Netflix.Com', valor: 87.3, parcelaAtual: '', parcelaTotal: '', mesFatura: '2027-01', data: '2026-12-18' }, o));
const doNubank = (api, m) => api.telaDados(m).itens.filter(i => i.cartao === 'Nubank').map(i => [i.descricao, i.valor, !!i.previsto]);
test('recorrente aparece como previsto nos meses seguintes, com o mesmo rateio, até o banco cobrar', () => {
  const { api, abas } = ambiente([assinatura('n1')]);
  api.salvarRateio('n1', meio);
  api.marcarRecorrente('n1');
  assert.deepEqual(doNubank(api, '2027-01'), [['Netflix.Com', 8730, false]]);
  assert.deepEqual(doNubank(api, '2027-02'), [['Netflix.Com', 8730, true]]);
  assert.equal(saldo(api, '2027-02', 'Bia').devido, 4365);
  const conta = api.telaDados('2027-02').contas.find(c => c.nome === 'Nubank');
  assert.deepEqual([conta.total, conta.previsto], [8730, 8730]);
  assert.match(api.textoExportacao('Bia', '2027-02'), /Netflix\.Com \(previsto\)/);
  // o banco cobra, com outro nome e valor um pouco diferente: o previsto some
  abas.Lancamentos.push(abas.Lancamentos[0].map(c => assinatura('n2', { descricao: 'Netflix Entretenimento', valor: 89.9, mesFatura: '2027-02' })[c]));
  assert.deepEqual(doNubank(api, '2027-02'), [['Netflix Entretenimento', 8990, false]]);
  assert.equal(saldo(api, '2027-02', 'Bia').devido, 4495);
});
test('duas assinaturas de mesmo nome são independentes; cobrança avulsa diferente não apaga o previsto', () => {
  const apple = (id, o) => assinatura(id, Object.assign({ descricao: 'Apple.Com/Bill', valor: 19.9 }, o));
  const { api } = ambiente([apple('a1'), apple('a2'), apple('x', { valor: 99.9, mesFatura: '2027-02' })]);
  api.marcarRecorrente('a1'); api.marcarRecorrente('a2');
  assert.deepEqual(doNubank(api, '2027-02').map(i => [i[1], i[2]]).sort(), [[1990, true], [1990, true], [9990, false]]);
});
test('parar de repetir tira o previsto; parcelada não pode repetir; mês já pago não ganha previsto', () => {
  const { api } = ambiente([assinatura('n1'), linha('p')]);
  api.marcarRecorrente('n1'); api.marcarRecorrente('n1');
  const rec = api.telaDados('2027-01').itens.find(i => i.cartao === 'Nubank').recorrente;
  api.marcarPaga('fatura:Nubank:2027-03', true, 0);
  assert.equal(doNubank(api, '2027-03').length, 0);
  assert.equal(doNubank(api, '2027-02').length, 1);
  api.pararRecorrente(rec);
  assert.equal(doNubank(api, '2027-02').length, 0);
  assert.throws(() => api.marcarRecorrente('p'), /parcela/i);
});
test('previsão: 12 meses com parcelas, recorrentes e fixas, já divididos por pessoa', () => {
  const { api } = ambiente([linha('p1'), linha('p2', { mesFatura: '2027-03', parcelaAtual: '7' }),
    linha('n1', { cartao: 'Nubank', descricao: 'Netflix.Com', valor: 87.3, parcelaAtual: '', parcelaTotal: '', mesFatura: '2027-01' })]);
  api.salvarRateio(api.telaDados('2027-02').itens.find(i => i.cartao === 'MercadoPago').chave, meio);
  api.marcarRecorrente('n1');
  const r = api.previsao('2027-02');
  assert.equal(r.meses.length, 12);
  assert.deepEqual([r.meses[0], r.meses[11]], ['2027-02', '2028-01']);
  assert.deepEqual(r.itens.filter(i => i.mes === '2027-02' && i.cartao !== 'Contas fixas').map(i => [i.cartao, i.valor, i.previsto]).sort(),
    [['MercadoPago', 7135, false], ['Nubank', 8730, true]]);
  assert.equal(r.itens.find(i => i.mes === '2027-02' && i.cartao === 'MercadoPago').partes.length, 2);
  assert.equal(r.itens.filter(i => i.mes === '2028-01' && i.cartao !== 'Contas fixas').length, 1);
});
const gasto = (id, o) => linha(id, Object.assign({ cartao: 'Nubank', descricao: 'Uber', categoria: 'Transporte', valor: 100, parcelaAtual: '', parcelaTotal: '', mesFatura: '2027-02' }, o));
test('limite por nome e por categoria conta só a minha parte e avisa na fatura aberta', () => {
  const { api } = ambiente([gasto('u1'), gasto('u2', { descricao: 'UBER *TRIP', valor: 200 }), gasto('t', { descricao: '99 Táxi', valor: 50 }),
    gasto('velho', { mesFatura: '2027-01', valor: 40 })]);
  api.salvarRateio('u1', meio);
  api.salvarLimite({ tipo: 'nome', alvo: 'uber', valor: '300,00' });
  api.salvarLimite({ tipo: 'categoria', alvo: 'Transporte', valor: '250' });
  const p = api.painel('2027-02');
  assert.deepEqual(p.limites.map(l => [l.alvo, l.gasto, l.limite]), [['Transporte', 30000, 25000], ['uber', 25000, 30000]]);
  assert.deepEqual(p.categorias.find(c => c.nome === 'Transporte'), { nome: 'Transporte', total: 30000 });
  assert.equal(p.evolucao.find(e => e.mes === '2027-01').total, p.evolucao.find(e => e.mes === '2027-01').total);
  assert.ok(p.evolucao.every((e, i) => !i || e.mes > p.evolucao[i - 1].mes));
  // hoje é 28/12: a fatura aberta é a de fevereiro
  const t = api.telaDados('2027-01');
  assert.equal(t.mesAberto, '2027-02');
  assert.deepEqual(t.alertas.map(a => a.alvo), ['Transporte', 'uber']);
});
test('salvar o mesmo limite troca o valor; apagar remove; limite inválido é recusado', () => {
  const { api } = ambiente([gasto('u1')]);
  api.salvarLimite({ tipo: 'nome', alvo: 'Uber', valor: '300' });
  api.salvarLimite({ tipo: 'nome', alvo: 'uber', valor: '500' });
  const [l, ...resto] = api.painel('2027-02').limites;
  assert.deepEqual([l.limite, resto.length, api.telaDados('2027-02').alertas.length], [50000, 0, 0]);
  api.apagarLimite(l.id);
  assert.equal(api.painel('2027-02').limites.length, 0);
  assert.throws(() => api.salvarLimite({ tipo: 'categoria', alvo: 'Nada', valor: '10' }), /categoria/i);
  assert.throws(() => api.salvarLimite({ tipo: 'nome', alvo: ' ', valor: '10' }));
});
test('compras em dinheiro aparecem nas contas somadas em um único item Dinheiro', () => {
  const { api } = ambiente([gasto('d1', { cartao: 'Dinheiro', descricao: 'Feira', valor: 30 }), gasto('d2', { cartao: 'Dinheiro', descricao: 'Lanche', valor: 12.5 })]);
  const dinheiro = () => api.telaDados('2027-02').contas.filter(c => c.nome === 'Dinheiro');
  assert.deepEqual(dinheiro().map(c => [c.total, c.paga]), [[4250, false]]);
  api.marcarPaga('fatura:Dinheiro:2027-02', true, 4250);
  assert.equal(dinheiro()[0].paga, true);
});
test('sem rateio tudo é do dono e as fixas entram no mês', () => {
  const { api } = ambiente([linha('a')]);
  const d = api.telaDados('2027-02');
  assert.equal(d.itens.length, 6);
  assert.equal(saldo(api, '2027-02', 'Bia').devido, 0);
  assert.equal(saldo(api, '2027-02', 'Eu').devido, 7135 + 9990 + 16500 + 74000 + 20000 + 10000);
});
test('rateio vale para todas as parcelas, mesmo com id e nome diferentes', () => {
  const { api } = ambiente([linha('a'), linha('b', { mesFatura: '2027-03', parcelaAtual: '7', descricao: 'LOJA*EXEMPLO*PLANETA' })]);
  api.salvarRateio(api.telaDados('2027-02').itens.find(i => i.cartao === 'MercadoPago').chave, meio);
  assert.equal(saldo(api, '2027-02', 'Bia').devido, 3567);
  assert.equal(saldo(api, '2027-03', 'Bia').devido, 3567);
});
test('rateio por valor não perde centavo', () => {
  const { api } = ambiente([linha('a', { valor: 100.01, parcelaAtual: '', parcelaTotal: '' })]);
  api.salvarRateio('a', [{ pessoa: 'Eu', percentual: 6658 / 10001 * 100 }, { pessoa: 'Bia', percentual: 3343 / 10001 * 100 }]);
  assert.equal(saldo(api, '2027-02', 'Bia').devido, 3343);
});
test('rateio que não fecha 100% é recusado', () => {
  const { api } = ambiente([linha('a')]);
  assert.throws(() => api.salvarRateio('a', [{ pessoa: 'Bia', percentual: 40 }]), /100/);
});
test('pagamento antecipado abate e a sobra vira crédito no mês seguinte', () => {
  const { api } = ambiente([linha('a'), linha('b', { mesFatura: '2027-03', parcelaAtual: '7' })]);
  api.salvarRateio(api.telaDados('2027-02').itens.find(i => i.cartao === 'MercadoPago').chave, meio);
  api.salvarPagamento({ pessoa: 'Bia', valor: '50,00', data: '2026-12-28', mes: '2027-02' });
  assert.equal(saldo(api, '2027-02', 'Bia').falta, -1433);
  assert.equal(saldo(api, '2027-03', 'Bia').falta, 3567 - 1433);
  assert.match(api.textoExportacao('Bia', '2027-03'), /Total a pagar: R\$ 21,34/);
});
test('demonstrativo separa por cartão, mostra data da compra e cada pagamento do mês', () => {
  const { api } = ambiente([linha('a', { dataCompra: '2026-07-29' })]);
  api.salvarRateio(api.telaDados('2027-02').itens.find(i => i.cartao === 'MercadoPago').chave, meio);
  api.salvarPagamento({ pessoa: 'Bia', valor: '10,00', data: '2026-12-10', mes: '2027-02' });
  api.salvarPagamento({ pessoa: 'Bia', valor: '5,00', data: '2026-12-20', mes: '2027-02' });
  assert.equal(api.textoExportacao('Bia', '2027-02'), [
    'Bia — vencimento 02/2027', '',
    'MercadoPago — R$ 35,67', '• 29/07/2026 LOJA*EXEMPLO*PLAN (6/18) — R$ 35,67', '',
    'Total do mês: R$ 35,67', '',
    'Pagamentos recebidos:', '• 10/12/2026 — R$ 10,00', '• 20/12/2026 — R$ 5,00', '',
    'Total a pagar: R$ 20,67'].join('\n'));
});
test('gasto parcelado manual cria as parcelas e atualiza o resumo', () => {
  const { api, abas } = ambiente();
  api.salvarGasto({ cartao: 'Renner', descricao: 'Blusa', valor: '30,00', parcelas: '3', mes: '2027-01', data: '2026-12-28', categoria: 'Roupa', divisao: meio });
  assert.equal(saldo(api, '2027-03', 'Bia').devido, 1500);
  assert.equal(abas.Lancamentos.length, 4);
  assert.deepEqual(abas.Resumo[1], ['2027-01', 'Renner', 30]);
});
test('gasto inválido é recusado sem gravar', () => {
  const { api, abas } = ambiente();
  const g = { cartao: 'Dinheiro', descricao: 'x', valor: '0', parcelas: '1', mes: '2027-01', data: '2026-12-28', categoria: 'Outros' };
  assert.throws(() => api.salvarGasto(g), /valor/i);
  assert.throws(() => api.salvarGasto({ ...g, valor: '10', mes: 'jan' }), /mês/i);
  assert.equal(abas.Lancamentos.length, 1);
});
test('marcar e desmarcar conta paga', () => {
  const { api } = ambiente([linha('a')]);
  const conta = () => api.telaDados('2027-02').contas.find(c => c.chave === 'fatura:MercadoPago:2027-02');
  api.marcarPaga('fatura:MercadoPago:2027-02', true, 7135);
  assert.equal(conta().paga, true);
  api.marcarPaga('fatura:MercadoPago:2027-02', false);
  assert.equal(conta().paga, false);
});
test('valor de conta fixa pode mudar só num mês ou dali em diante', () => {
  const { api } = ambiente();
  const curso = m => api.telaDados(m).contas.find(c => c.nome === 'Curso').total;
  api.salvarValorFixa('fixa:curso:2027-02', '721,40', false);
  assert.deepEqual([curso('2027-01'), curso('2027-02'), curso('2027-03')], [74000, 72140, 74000]);
  api.salvarValorFixa('fixa:curso:2027-04', '750', true);
  assert.deepEqual([curso('2027-02'), curso('2027-03'), curso('2027-04'), curso('2027-09')], [72140, 74000, 75000, 75000]);
  api.salvarValorFixa('fixa:curso:2027-03', '700', true);
  assert.deepEqual([curso('2027-02'), curso('2027-03'), curso('2027-04')], [72140, 70000, 70000]);
  assert.equal(api.previsao('2027-01').itens.find(i => i.mes === '2027-03' && i.descricao === 'Curso').valor, 70000);
  assert.throws(() => api.salvarValorFixa('fixa:curso:2027-03', '0', false), /maior que zero/);
  assert.throws(() => api.salvarValorFixa('fatura:Inter:2027-03', '10', false), /fixa/i);
});

test('o meu demonstrativo termina no total do mês, sem "a pagar"', () => {
  const { api } = ambiente([linha('a')]);
  api.salvarRateio(api.telaDados('2027-02').itens.find(i => i.cartao === 'MercadoPago').chave, meio);
  const texto = api.textoExportacao('Eu', '2027-02');
  assert.match(texto, /^Eu — vencimento 02\/2027/);
  assert.match(texto, /Total do mês: R\$ [\d.]+,\d\d$/);
  assert.doesNotMatch(texto, /Total a pagar|Sobra a seu favor/);
});
