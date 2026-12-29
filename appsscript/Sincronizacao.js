const COLUNAS = ['id', 'data', 'cartao', 'descricao', 'categoria', 'valor', 'parcelaAtual', 'parcelaTotal', 'mesFatura', 'origem', 'idExterno', 'revisar', 'dataCompra'];
const TITULOS_CARTOES = ['nome', 'conta', 'diaFechamento', 'diaVencimento'];
// Regras próprias: se o nome da compra contém o texto, usa a categoria.
const PADRAO_REGRAS = [['contem', 'categoria']];

function aba_(nome) {
  const p = SpreadsheetApp.getActive();
  return p.getSheetByName(nome) || p.insertSheet(nome);
}

function lerAba_(nome, padrao) {
  let linhas = aba_(nome).getDataRange().getValues();
  if (linhas.length === 1 && linhas[0].join('') === '') {
    if (!padrao) return [];
    escreverAba_(nome, padrao);
    linhas = padrao;
  }
  const titulos = linhas[0];
  return linhas.slice(1).map(l => titulos.reduce((o, t, i) => { o[t] = l[i]; return o; }, {}));
}

function escreverAba_(nome, linhas, colunaValor) {
  const aba = aba_(nome);
  aba.clearContents();
  const faixa = aba.getRange(1, 1, linhas.length, linhas[0].length);
  // Texto puro, para o Sheets não transformar '2027-01' em data.
  faixa.setNumberFormat('@');
  // A coluna de valor precisa ser número antes de gravar, senão vira texto e não soma.
  if (colunaValor && linhas.length > 1) aba.getRange(2, colunaValor, linhas.length - 1, 1).setNumberFormat('R$ #,##0.00');
  faixa.setValues(linhas.map(l => l.map(textoSeguro)));
  aba.setFrozenRows(1);
}

// Execute pelo editor. Só grava se a leitura de todas as contas der certo.
function atualizar() {
  const trava = LockService.getScriptLock();
  trava.waitLock(30000);
  try {
    const cartoes = lerAba_('Cartoes', [TITULOS_CARTOES].concat(CONFIG.cartoesImportados))
      .map(c => Object.assign(c, { diaFechamento: Number(c.diaFechamento), diaVencimento: Number(c.diaVencimento) }));
    const regras = lerAba_('Regras', PADRAO_REGRAS);
    const apiKey = pluggyAutenticar();
    const desde = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), 'America/Recife', 'yyyy-MM-dd');
    let novos = [];
    const lidos = [];

    const contas = [];
    propriedade_('PLUGGY_ITEM_IDS').split(',').map(id => id.trim()).filter(String).forEach(itemId => {
      contas.push.apply(contas, pluggyContas(apiKey, itemId).filter(c => c.type === 'CREDIT'));
    });

    const situacao = [['conta', 'codigo', 'cartao']];
    let fixou = false;
    contas.forEach(conta => {
      // Pelo código da conta; pelo nome só enquanto ele for único (bancos repetem nomes como 'gold').
      const unico = contas.filter(c => c.name === conta.name).length === 1;
      const cartao = cartoes.find(c => c.conta === conta.id) || (unico ? cartoes.find(c => c.conta === conta.name) : null);
      situacao.push([conta.name, conta.id, cartao ? cartao.nome : 'CADASTRAR em Cartoes']);
      if (!cartao) return;
      if (cartao.conta !== conta.id) { cartao.conta = conta.id; fixou = true; }
      novos = novos.concat(importarCartao(pluggyTransacoes(apiKey, conta.id, desde), pluggyFaturas(apiKey, conta.id), cartao, desde, regras));
      lidos.push(cartao.nome);
    });
    escreverAba_('Contas', situacao);
    if (fixou) {
      const titulos = TITULOS_CARTOES;
      escreverAba_('Cartoes', [titulos].concat(cartoes.map(c => titulos.map(t => c[t]))));
    }

    const existentes = lerAba_('Lancamentos').map(l => Object.assign(l, { valor: paraCentavos(Number(l.valor)) }));
    const todos = conciliar(existentes, novos, lidos).sort((a, b) => String(b.data).localeCompare(String(a.data)));
    escreverAba_('Lancamentos', [COLUNAS].concat(todos.map(l => COLUNAS.map(c => c === 'valor' ? l.valor / 100 : l[c]))), 6);
    const resumo = [['mesFatura', 'cartao', 'total']].concat(resumirFaturas(todos).map(r => [r.mesFatura, r.cartao, r.total / 100]));
    escreverAba_('Resumo', resumo, 3);
  } finally {
    trava.releaseLock();
  }
}
