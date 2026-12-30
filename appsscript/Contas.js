// Tela: gastos manuais, rateio, pagamentos, contas pagas e exportação. Valores internos em centavos.
const CATEGORIAS = ['Alimentação', 'Estudo', 'Roupa', 'Transporte', 'Streaming', 'Pets', 'Saúde', 'Presentes', 'Cuidados Pessoais', 'Energia', 'Internet', 'Lazer', 'Outros'];
const ABAS = {
  Fixas: ['id', 'descricao', 'valor', 'categoria', 'inicio'],
  Partes: ['chave', 'pessoa', 'percentual'],
  Pagamentos: ['id', 'pessoa', 'valor', 'data', 'mes'],
  Pagas: ['chave', 'data', 'valor'],
  Puladas: ['chave', 'data'],
  Ajustes: ['id', 'mes', 'valor', 'modo'],
  Limites: ['id', 'tipo', 'alvo', 'valor'],
  Recorrentes: ['id', 'valor', 'cartao', 'descricao', 'dia', 'origem'],
  Renda: ['id', 'tipo', 'valor', 'mes', 'data'],
  Guardado: ['mes', 'valor', 'data'],
};

// Parcelada: a mesma chave em todas as parcelas, para o rateio valer até o fim.
function chaveRateio(l) {
  if (!l.parcelaTotal) return String(l.id);
  const nome = String(l.descricao).replace(/\d+\s*\/\s*\d+/g, '').trim().slice(0, 16).toLowerCase();
  return ['serie', l.cartao, l.parcelaTotal, paraCentavos(Number(l.valor)), nome].join('|');
}

function dividir_(total, divisao) {
  if (!divisao || !divisao.length) return [{ pessoa: CONFIG.dono, valor: total }];
  const sinal = total < 0 ? -1 : 1;
  const partes = divisao.map(d => ({ pessoa: d.pessoa, valor: sinal * Math.floor(Math.abs(total) * Number(d.percentual) / 100 + 1e-6) }));
  partes[0].valor += total - partes.reduce((s, p) => s + p.valor, 0);
  return partes;
}

function hoje_() {
  return Utilities.formatDate(new Date(), 'America/Recife', 'yyyy-MM-dd');
}

function carregarTudo_() {
  const partes = {};
  lerAba_('Partes').forEach(p => { (partes[p.chave] = partes[p.chave] || []).push(p); });
  let fixas = lerAba_('Fixas');
  if (!fixas.length) {
    gravar_('Fixas', CONFIG.fixas, 3);
    fixas = CONFIG.fixas;
  }
  return {
    lancamentos: lerAba_('Lancamentos'),
    fixas: fixas,
    partes: partes,
    pagamentos: lerAba_('Pagamentos'),
    pagas: lerAba_('Pagas'),
    renda: lerAba_('Renda'),
    recorrentes: lerAba_('Recorrentes'),
    limites: lerAba_('Limites'),
    guardado: lerAba_('Guardado'),
    puladas: lerAba_('Puladas').map(p => String(p.chave)),
    ajustes: lerAba_('Ajustes'),
  };
}

function dataCompra_(l) {
  if (l.dataCompra) return String(l.dataCompra);
  const data = String(l.data);
  if (l.origem === 'ajuste' || (l.parcelaTotal && l.origem !== 'manual')) return '';
  // Dia 1º do próprio mês da fatura é data provisória de parcela lançada sem a data da compra.
  return l.parcelaTotal && data === l.mesFatura + '-01' ? '' : data;
}

function fixasDoMes_(b, mes) {
  return b.fixas.filter(f => f.inicio <= mes).map(f => ({
    chave: 'fixa:' + f.id, data: mes + '-01', cartao: 'Contas fixas', categoria: 'Contas fixas', descricao: f.descricao, parcela: '', valor: paraCentavos(Number(valorFixa_(b, f, mes))),
  }));
}

// Ajuste 'so' vale no próprio mês; 'diante' vale até aparecer outro. Sem ajuste, o valor cadastrado.
function valorFixa_(b, f, mes) {
  const meus = b.ajustes.filter(a => String(a.id) === String(f.id));
  const so = meus.find(a => a.modo === 'so' && String(a.mes) === mes);
  if (so) return so.valor;
  const diante = meus.filter(a => a.modo === 'diante' && String(a.mes) <= mes).sort((x, y) => String(x.mes).localeCompare(String(y.mes))).pop();
  return diante ? diante.valor : f.valor;
}

// Nome da assinatura: o banco varia o resto ('Netflix.Com', 'Netflix Entretenimento', 'Pb*Revista').
function nomeAssinatura_(descricao) {
  const nome = String(descricao).toLowerCase().replace(/^[^*]{1,6}\*/, '');
  return (nome.match(/[a-zà-ú]+/) || [nome])[0];
}

// Marca as cobranças que o banco já enviou e devolve como 'previsto' as que faltam no mês.
function casarRecorrentes_(b, mes, compras) {
  const previstos = [];
  b.recorrentes.filter(r => String(r.origem) <= mes).forEach(r => {
    const valor = paraCentavos(Number(r.valor));
    const real = compras.filter(c => c.repetivel && !c.recorrente && c.cartao === r.cartao &&
      nomeAssinatura_(c.descricao) === nomeAssinatura_(r.descricao) && Math.abs(c.valor - valor) <= Math.abs(valor) * 0.2)
      .sort((x, y) => Math.abs(x.valor - valor) - Math.abs(y.valor - valor))[0];
    if (real) { real.recorrente = String(r.id); return; }
    const paga = b.pagas.some(p => p.chave === 'fatura:' + r.cartao + ':' + mes);
    if (paga || mes === String(r.origem) || mes <= hoje_().slice(0, 7)) return;
    previstos.push({
      chave: 'rec:' + r.id, recorrente: String(r.id), previsto: true, dia: Number(r.dia), data: mes + '-01', dataCompra: '',
      cartao: r.cartao, descricao: String(r.descricao), parcela: '', valor: valor,
      categoria: String((b.lancamentos.find(l => l.cartao === r.cartao && l.descricao === r.descricao) || {}).categoria || 'Outros'),
    });
  });
  return previstos;
}

function marcarRecorrente(id) {
  comTrava_(() => {
    const l = lerAba_('Lancamentos').find(x => String(x.id) === id);
    if (!l) throw new Error('Compra não encontrada');
    if (l.parcelaTotal) throw new Error('Compra em parcela já aparece nos próximos meses');
    const b = carregarTudo_();
    const item = itensDoMes_(b, String(l.mesFatura)).find(i => i.chave === id);
    if (item && item.recorrente) return;
    const rec = Utilities.getUuid();
    gravar_('Recorrentes', lerAba_('Recorrentes').concat({
      id: rec, valor: Number(l.valor), cartao: l.cartao, descricao: l.descricao,
      dia: Number(String(l.dataCompra || l.data).slice(8, 10)), origem: l.mesFatura,
    }), 2);
    // O rateio da compra passa a valer para os meses previstos.
    const partes = b.partes[id];
    if (partes) gravar_('Partes', lerAba_('Partes').concat(partes.map(p => ({ chave: 'rec:' + rec, pessoa: p.pessoa, percentual: Number(p.percentual) }))), 3);
  });
}

function pararRecorrente(rec) {
  comTrava_(() => gravar_('Recorrentes', lerAba_('Recorrentes').filter(r => String(r.id) !== rec), 2));
}

function itensDoMes_(b, mes) {
  const compras = b.lancamentos.filter(l => l.mesFatura === mes).map(l => ({
    repetivel: !l.parcelaTotal && l.origem !== 'ajuste', categoria: String(l.categoria || 'Outros'),
    chave: chaveRateio(l), data: String(l.data), dataCompra: dataCompra_(l), cartao: l.cartao, descricao: String(l.descricao),
    parcela: l.parcelaTotal ? l.parcelaAtual + '/' + l.parcelaTotal : '', valor: paraCentavos(Number(l.valor)),
  }));
  const fixas = fixasDoMes_(b, mes).filter(i => b.puladas.indexOf(i.chave + ':' + mes) < 0);
  const previstos = casarRecorrentes_(b, mes, compras);
  return compras.concat(previstos, fixas).map(i => Object.assign(i, {
    partes: dividir_(i.valor, b.partes[i.chave] || (i.recorrente ? b.partes['rec:' + i.recorrente] : undefined)),
  }));
}

function devido_(b, mes, pessoa) {
  return itensDoMes_(b, mes).reduce((s, i) => s + i.partes.filter(p => p.pessoa === pessoa).reduce((t, p) => t + p.valor, 0), 0);
}

// Sobra de pagamento passa para o mês seguinte; falta de meses anteriores não é somada.
function saldoPessoa_(b, mes, pessoa) {
  const pagos = b.pagamentos.filter(p => p.pessoa === pessoa);
  const pagoEm = m => pagos.filter(p => p.mes === m).reduce((s, p) => s + paraCentavos(Number(p.valor)), 0);
  let credito = 0;
  const primeiro = pagos.map(p => p.mes).sort()[0];
  if (primeiro) {
    for (let m = primeiro; m < mes; m = somarMes(m, 1)) credito = Math.max(0, credito + pagoEm(m) - devido_(b, m, pessoa));
  }
  const devido = devido_(b, mes, pessoa);
  const pago = pagoEm(mes);
  return { pessoa: pessoa, devido: devido, pago: pago, credito: credito, falta: devido - pago - credito };
}

function mesValido_(mes) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('Informe o mês');
  return mes;
}

function valorPositivo_(v) {
  const c = paraCentavos(String(v));
  if (c <= 0) throw new Error('O valor precisa ser maior que zero');
  return c;
}

function validarDivisao_(divisao) {
  const soma = divisao.reduce((s, d) => s + Number(d.percentual), 0);
  if (divisao.some(d => CONFIG.pessoas.indexOf(d.pessoa) < 0 || !(Number(d.percentual) > 0))) throw new Error('Pessoa ou percentual inválido');
  if (Math.abs(soma - 100) > 0.01) throw new Error('As partes precisam somar 100% (ou o total da compra)');
}

function comTrava_(acao) {
  const trava = LockService.getScriptLock();
  trava.waitLock(30000);
  try { return acao(); } finally { trava.releaseLock(); }
}

// A coluna numérica recebe formato de número antes de gravar; o resto fica como texto.
function gravar_(nome, objetos, colunaNumero) {
  const linhas = [ABAS[nome]].concat(objetos.map(o => ABAS[nome].map(c => o[c])));
  const aba = aba_(nome);
  aba.clearContents();
  const faixa = aba.getRange(1, 1, linhas.length, linhas[0].length);
  faixa.setNumberFormat('@');
  if (colunaNumero && linhas.length > 1) aba.getRange(2, colunaNumero, linhas.length - 1, 1).setNumberFormat('0.##########');
  faixa.setValues(linhas.map(l => l.map(textoSeguro)));
  aba.setFrozenRows(1);
}

function telaDados(mes) {
  mes = mes || somarMes(hoje_().slice(0, 7), 1);
  mesValido_(mes);
  const b = carregarTudo_();
  const itens = itensDoMes_(b, mes);
  const paga = chave => b.pagas.some(p => p.chave === chave);
  const totais = {};
  itens.filter(i => i.cartao !== 'Contas fixas')
    .forEach(i => { totais[i.cartao] = (totais[i.cartao] || 0) + i.valor; });
  const contas = Object.keys(totais).sort().map(c => ({ chave: 'fatura:' + c + ':' + mes, nome: c, total: totais[c],
    previsto: itens.filter(i => i.previsto && i.cartao === c).reduce((s, i) => s + i.valor, 0) }))
    .concat(fixasDoMes_(b, mes).map(i => ({ chave: i.chave + ':' + mes, nome: i.descricao, total: i.valor, fixa: true })));
  return {
    mes: mes, hoje: hoje_(), pessoas: CONFIG.pessoas, dono: CONFIG.dono, parceiro: CONFIG.parceiro, automaticos: CONFIG.automaticos, categorias: CATEGORIAS, cartoes: CONFIG.cartoes,
    contas: contas.map(c => Object.assign(c, { paga: paga(c.chave), pulada: b.puladas.indexOf(c.chave) >= 0 })),
    itens: itens.sort((x, y) => y.data.localeCompare(x.data)),
    saldos: CONFIG.pessoas.map(p => saldoPessoa_(b, mes, p)),
    tiposRenda: CONFIG.tiposRenda,
    renda: b.renda.filter(r => String(r.mes) === mes).map(r => ({ id: String(r.id), tipo: r.tipo, valor: paraCentavos(Number(r.valor)) })),
    guardado: guardadoEm_(b, mes),
    mesAberto: mesAberto_(),
    alertas: b.limites.length ? limitesDoMes_(b, meusGastos_(b, mesAberto_())).filter(l => l.gasto >= l.limite * 0.8) : [],
  };
}

const semAcento_ = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Só a minha parte dos rateios; a linha de ajuste da fatura não é uma despesa.
function meusGastos_(b, mes) {
  return itensDoMes_(b, mes).filter(i => i.descricao !== 'Diferença não identificada na fatura').map(i => Object.assign(i, {
    meu: i.partes.filter(p => p.pessoa === CONFIG.dono).reduce((s, p) => s + p.valor, 0),
  }));
}

function limitesDoMes_(b, itens) {
  return b.limites.map(l => {
    const alvo = semAcento_(l.alvo);
    const gasto = itens.filter(i => l.tipo === 'categoria' ? i.categoria === l.alvo : semAcento_(i.descricao).indexOf(alvo) >= 0)
      .reduce((s, i) => s + i.meu, 0);
    return { id: String(l.id), tipo: l.tipo, alvo: String(l.alvo), limite: paraCentavos(Number(l.valor)), gasto: gasto };
  }).sort((x, y) => y.gasto / y.limite - x.gasto / x.limite);
}

// Fatura em que as compras de hoje estão entrando.
function mesAberto_() {
  return mesDaFatura(hoje_(), CONFIG.principal);
}

function painel(mes) {
  mesValido_(mes);
  const b = carregarTudo_();
  const itens = meusGastos_(b, mes);
  const porCategoria = {};
  itens.forEach(i => { porCategoria[i.categoria] = (porCategoria[i.categoria] || 0) + i.meu; });
  // Do primeiro mês com compra importada até a fatura aberta.
  const primeiro = b.lancamentos.map(l => String(l.mesFatura)).sort()[0] || mes;
  const evolucao = [];
  for (let m = primeiro; m <= mesAberto_(); m = somarMes(m, 1)) {
    evolucao.push({ mes: m, total: meusGastos_(b, m).reduce((s, i) => s + i.meu, 0) });
  }
  return {
    mes: mes, evolucao: evolucao.slice(-12), limites: limitesDoMes_(b, itens),
    categorias: Object.keys(porCategoria).filter(c => porCategoria[c] > 0).map(c => ({ nome: c, total: porCategoria[c] }))
      .sort((x, y) => y.total - x.total),
  };
}

function salvarLimite(l) {
  const alvo = String(l.alvo || '').trim();
  if (l.tipo !== 'categoria' && l.tipo !== 'nome') throw new Error('Tipo de limite inválido');
  if (l.tipo === 'categoria' && CATEGORIAS.concat('Contas fixas').indexOf(alvo) < 0) throw new Error('Categoria desconhecida');
  if (!alvo) throw new Error('Informe o que deve ser limitado');
  const valor = valorPositivo_(l.valor);
  comTrava_(() => {
    const outros = lerAba_('Limites').filter(x => !(x.tipo === l.tipo && semAcento_(x.alvo) === semAcento_(alvo)));
    gravar_('Limites', outros.concat({ id: Utilities.getUuid(), tipo: l.tipo, alvo: alvo, valor: valor / 100 }), 3);
  });
}

function apagarLimite(id) {
  comTrava_(() => gravar_('Limites', lerAba_('Limites').filter(x => String(x.id) !== id), 3));
}

// O que já se sabe dos próximos 12 meses: parcelas, contas fixas e cobranças que se repetem.
function previsao(inicio) {
  mesValido_(inicio);
  const b = carregarTudo_();
  const meses = Array.from({ length: 12 }, (_, n) => somarMes(inicio, n));
  const itens = [].concat(...meses.map(mes => itensDoMes_(b, mes).map(i => ({
    mes: mes, cartao: i.cartao, descricao: i.descricao, parcela: i.parcela, valor: i.valor, partes: i.partes, previsto: !!i.previsto,
  }))));
  return { meses: meses, itens: itens };
}

// Valor guardado do mês; sem registro, vale o último anterior.
function guardadoEm_(b, mes) {
  const g = b.guardado.filter(x => String(x.mes) <= mes).sort((x, y) => String(x.mes).localeCompare(String(y.mes))).pop();
  return g ? { valor: paraCentavos(Number(g.valor)), mes: String(g.mes), data: String(g.data) } : null;
}

function salvarRenda(r) {
  if (CONFIG.tiposRenda.indexOf(r.tipo) < 0) throw new Error('Tipo de entrada inválido');
  const valor = valorPositivo_(r.valor);
  mesValido_(r.mes);
  comTrava_(() => {
    gravar_('Renda', lerAba_('Renda').concat({ id: Utilities.getUuid(), tipo: r.tipo, valor: valor / 100, mes: r.mes, data: hoje_() }), 3);
  });
}

function apagarRenda(id) {
  comTrava_(() => gravar_('Renda', lerAba_('Renda').filter(r => String(r.id) !== id), 3));
}

function salvarGuardado(g) {
  const valor = paraCentavos(String(g.valor));
  if (valor < 0) throw new Error('O valor guardado não pode ser negativo');
  mesValido_(g.mes);
  comTrava_(() => {
    const outros = lerAba_('Guardado').filter(x => String(x.mes) !== g.mes);
    gravar_('Guardado', outros.concat({ mes: g.mes, valor: valor / 100, data: hoje_() }), 2);
  });
}

function salvarRateio(chave, divisao, recorrente) {
  if (divisao.length) validarDivisao_(divisao);
  comTrava_(() => {
    const chaves = recorrente && chave !== 'rec:' + recorrente ? [chave, 'rec:' + recorrente] : [chave];
    const outras = lerAba_('Partes').filter(p => chaves.indexOf(p.chave) < 0);
    const novas = [].concat(...chaves.map(c => divisao.map(d => ({ chave: c, pessoa: d.pessoa, percentual: Number(d.percentual) }))));
    gravar_('Partes', outras.concat(novas), 3);
  });
}

function salvarGasto(g) {
  const valor = valorPositivo_(g.valor);
  mesValido_(g.mes);
  const parcelas = Number(g.parcelas || 1);
  if (!(parcelas >= 1 && parcelas <= 48 && Math.floor(parcelas) === parcelas)) throw new Error('Número de parcelas inválido');
  if (!String(g.descricao || '').trim()) throw new Error('Informe a descrição');
  if (CONFIG.cartoes.indexOf(g.cartao) < 0) throw new Error('Cartão inválido');
  const divisao = g.divisao || [];
  if (divisao.length) validarDivisao_(divisao);

  comTrava_(() => {
    const base = 'manual:' + Utilities.getUuid();
    const novos = [];
    for (let i = 0; i < parcelas; i++) {
      novos.push({
        id: base + ':' + i, data: g.data || hoje_(), cartao: g.cartao, descricao: String(g.descricao).trim(),
        categoria: g.categoria || 'Outros', valor: valor / 100, parcelaAtual: parcelas > 1 ? i + 1 : '',
        parcelaTotal: parcelas > 1 ? parcelas : '', mesFatura: somarMes(g.mes, i), origem: 'manual', idExterno: base + ':' + i, revisar: '',
        dataCompra: g.data || hoje_(),
      });
    }
    const todos = lerAba_('Lancamentos').concat(novos);
    escreverAba_('Lancamentos', [COLUNAS].concat(todos.map(l => COLUNAS.map(c => l[c]))), 6);
    const resumo = resumirFaturas(todos.map(l => ({ mesFatura: l.mesFatura, cartao: l.cartao, valor: paraCentavos(Number(l.valor)) })));
    escreverAba_('Resumo', [['mesFatura', 'cartao', 'total']].concat(resumo.map(r => [r.mesFatura, r.cartao, r.total / 100])), 3);
    if (divisao.length) {
      const chave = chaveRateio(novos[0]);
      const outras = lerAba_('Partes').filter(p => p.chave !== chave);
      gravar_('Partes', outras.concat(divisao.map(d => ({ chave: chave, pessoa: d.pessoa, percentual: Number(d.percentual) }))), 3);
    }
  });
}

function salvarPagamento(p) {
  const valor = valorPositivo_(p.valor);
  mesValido_(p.mes);
  if (CONFIG.pessoas.indexOf(p.pessoa) < 0) throw new Error('Pessoa inválida');
  comTrava_(() => {
    gravar_('Pagamentos', lerAba_('Pagamentos').concat({ id: Utilities.getUuid(), pessoa: p.pessoa, valor: valor / 100, data: p.data || hoje_(), mes: p.mes }), 3);
  });
}

function marcarPaga(chave, paga, centavos) {
  comTrava_(() => {
    const outras = lerAba_('Pagas').filter(p => p.chave !== chave);
    if (paga) outras.push({ chave: chave, data: hoje_(), valor: Number(centavos) / 100 });
    gravar_('Pagas', outras, 3);
  });
}

// Conta fixa que não será paga naquele mês: fica fora dos totais e do rateio.
function marcarPulada(chave, pulada) {
  if (!/^fixa:.+:\d{4}-\d{2}$/.test(chave)) throw new Error('Só conta fixa pode ser pulada');
  comTrava_(() => {
    const outras = lerAba_('Puladas').filter(p => p.chave !== chave);
    if (pulada) outras.push({ chave: chave, data: hoje_() });
    gravar_('Puladas', outras);
    if (pulada) gravar_('Pagas', lerAba_('Pagas').filter(p => p.chave !== chave), 3);
  });
}

function salvarValorFixa(chave, valor, daquiEmDiante) {
  const partes = /^fixa:(.+):(\d{4}-\d{2})$/.exec(chave);
  if (!partes) throw new Error('Só o valor de conta fixa pode ser editado');
  const [, id, mes] = partes;
  const centavos = valorPositivo_(valor);
  comTrava_(() => {
    const outros = lerAba_('Ajustes').filter(a => String(a.id) !== id ||
      (daquiEmDiante ? String(a.mes) < mes : !(a.modo === 'so' && String(a.mes) === mes)));
    gravar_('Ajustes', outros.concat({ id: id, mes: mes, valor: centavos / 100, modo: daquiEmDiante ? 'diante' : 'so' }), 3);
  });
}

function textoExportacao(pessoa, mes) {
  mesValido_(mes);
  const b = carregarTudo_();
  const s = saldoPessoa_(b, mes, pessoa);
  const br = d => String(d).split('-').reverse().join('/');
  const grupos = {};
  itensDoMes_(b, mes).forEach(i => i.partes.filter(p => p.pessoa === pessoa && p.valor).forEach(p => {
    const g = grupos[i.cartao] = grupos[i.cartao] || { total: 0, linhas: [] };
    g.total += p.valor;
    g.linhas.push('• ' + (i.dataCompra ? br(i.dataCompra) + ' ' : '') + i.descricao + (i.parcela ? ' (' + i.parcela + ')' : '') + (i.previsto ? ' (previsto)' : '') + ' — ' + formatarBRL(p.valor));
  }));
  const linhas = [pessoa + ' — vencimento ' + mes.slice(5) + '/' + mes.slice(0, 4), ''];
  Object.keys(grupos).sort().forEach(c => linhas.push(c + ' — ' + formatarBRL(grupos[c].total), ...grupos[c].linhas, ''));
  linhas.push('Total do mês: ' + formatarBRL(s.devido), '');
  // A minha parte não tem cobrança: o demonstrativo acaba no total.
  if (pessoa === CONFIG.dono) return linhas.join('\n').trim();
  const pagos = b.pagamentos.filter(p => p.pessoa === pessoa && String(p.mes) === mes);
  if (pagos.length) linhas.push('Pagamentos recebidos:', ...pagos.map(p => '• ' + br(p.data) + ' — ' + formatarBRL(paraCentavos(Number(p.valor)))), '');
  if (s.credito) linhas.push('Crédito anterior: ' + formatarBRL(s.credito));
  linhas.push(s.falta >= 0 ? 'Total a pagar: ' + formatarBRL(s.falta) : 'Sobra a seu favor: ' + formatarBRL(-s.falta));
  return linhas.join('\n');
}

function pdfExportacao(pessoa, mes) {
  const texto = textoExportacao(pessoa, mes).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const pdf = Utilities.newBlob('<meta charset="utf-8"><pre style="font-family:sans-serif;font-size:12px;white-space:pre-wrap">' + texto + '</pre>', 'text/html').getAs('application/pdf');
  return { nome: 'Resumo ' + pessoa + ' ' + mes + '.pdf', dados: Utilities.base64Encode(pdf.getBytes()) };
}

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Tela')
    .setTitle('Minhas finanças')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
