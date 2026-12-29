// Leitura da API Pluggy. As chaves ficam nas Propriedades do script, nunca neste arquivo.
const PLUGGY_URL = 'https://api.pluggy.ai';

function pluggyPedir_(caminho, opcoes) {
  const r = UrlFetchApp.fetch(PLUGGY_URL + caminho, Object.assign({ muteHttpExceptions: true }, opcoes));
  const codigo = r.getResponseCode();
  if (codigo < 200 || codigo >= 300) {
    // Só o código e o caminho: o corpo da resposta pode conter dados sensíveis.
    throw new Error('Pluggy respondeu ' + codigo + ' em ' + caminho.split('?')[0]);
  }
  return JSON.parse(r.getContentText());
}

function propriedade_(nome) {
  const v = PropertiesService.getScriptProperties().getProperty(nome);
  if (!v) throw new Error('Falta a propriedade do script ' + nome);
  return v.trim();
}

function pluggyAutenticar() {
  return pluggyPedir_('/auth', {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ clientId: propriedade_('PLUGGY_CLIENT_ID'), clientSecret: propriedade_('PLUGGY_CLIENT_SECRET') }),
  }).apiKey;
}

function pluggyGet_(apiKey, caminho) {
  return pluggyPedir_(caminho, { headers: { 'X-API-KEY': apiKey } });
}

function pluggyContas(apiKey, itemId) {
  return pluggyGet_(apiKey, '/accounts?itemId=' + encodeURIComponent(itemId)).results;
}

function pluggyTransacoes(apiKey, accountId, desde) {
  let consulta = '?accountId=' + encodeURIComponent(accountId) + '&dateFrom=' + desde;
  const todas = [];
  while (consulta) {
    const pagina = pluggyGet_(apiKey, '/v2/transactions' + consulta);
    todas.push.apply(todas, pagina.results);
    consulta = pagina.next;
  }
  return todas;
}

function pluggyFaturas(apiKey, accountId) {
  return pluggyGet_(apiKey, '/bills?accountId=' + encodeURIComponent(accountId)).results;
}

function textoSeguro(v) {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v;
}

function gravarAba_(nome, linhas) {
  const planilha = SpreadsheetApp.getActive();
  const aba = planilha.getSheetByName(nome) || planilha.insertSheet(nome);
  aba.clearContents();
  const largura = linhas[0].length;
  aba.getRange(1, 1, linhas.length, largura).setValues(linhas.map(l => l.map(textoSeguro)));
  aba.setFrozenRows(1);
}

// Execute esta função pelo editor do Apps Script.
function testarConexao() {
  const apiKey = pluggyAutenticar();
  const desde = Utilities.formatDate(new Date(Date.now() - 90 * 864e5), 'America/Recife', 'yyyy-MM-dd');
  const contas = [['conta', 'tipo', 'fechamento', 'vencimento']];
  const compras = [['conta', 'date', 'description', 'amount', 'status', 'category', 'installmentNumber', 'totalInstallments', 'purchaseDate', 'billId']];
  const faturas = [['conta', 'dueDate', 'totalAmount']];

  propriedade_('PLUGGY_ITEM_IDS').split(',').forEach(itemId => {
    pluggyContas(apiKey, itemId.trim()).forEach(c => {
      const credito = c.creditData || {};
      contas.push([c.name, c.type, credito.balanceCloseDate, credito.balanceDueDate]);
      pluggyTransacoes(apiKey, c.id, desde).forEach(t => {
        const m = t.creditCardMetadata || {};
        compras.push([c.name, t.date, t.description, t.amount, t.status, t.category,
          m.installmentNumber, m.totalInstallments, m.purchaseDate, m.billId]);
      });
      if (c.type === 'CREDIT') {
        pluggyFaturas(apiKey, c.id).forEach(f => faturas.push([c.name, f.dueDate, f.totalAmount]));
      }
    });
  });

  gravarAba_('Teste contas', contas);
  gravarAba_('Teste compras', compras);
  gravarAba_('Teste faturas', faturas);
}
