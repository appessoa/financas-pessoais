const CATEGORIAS_PLUGGY = {
  'Taxi and ride-hailing': 'Transporte', 'Clothing': 'Roupa', 'Music streaming': 'Streaming',
  'Groceries': 'Alimentação', 'Eating out': 'Alimentação', 'Food delivery': 'Alimentação',
  'Pharmacy': 'Saúde', 'Pet supplies and vet': 'Pets', 'Cinema, theater and concerts': 'Lazer',
  'Telecommunications': 'Internet', 'Electricity': 'Energia', 'Education': 'Estudo',
};

// Dia da compra em Recife (UTC-3). Meia-noite exata é data sem hora.
function diaDaCompra_(x) {
  const t = String(x);
  if (t.length <= 10 || t.indexOf('T00:00:00') > 0) return t.slice(0, 10);
  return new Date(Date.parse(t) - 3 * 36e5).toISOString().slice(0, 10);
}

function normalizar_(t, cartao, mesPorFatura, primeiroAberto, regras) {
  if (t.category === 'Credit card payment' || /^pagamento recebido/i.test(t.description)) return null;
  const meta = t.creditCardMetadata || {};
  const data = diaDaCompra_(t.date);
  let mes = mesPorFatura[meta.billId];
  if (!mes) {
    mes = mesDaFatura(data, cartao);
    if (primeiroAberto && mes < primeiroAberto) mes = primeiroAberto;
  }
  const regra = regras.find(r => r.contem && t.description.toLowerCase().indexOf(String(r.contem).toLowerCase()) >= 0);
  const categoria = (regra && regra.categoria) || CATEGORIAS_PLUGGY[t.category];
  return {
    id: t.id, data: data, cartao: cartao.nome, descricao: t.description,
    categoria: categoria || 'Outros',
    // Compra internacional: 'amount' vem na moeda original.
    valor: paraCentavos(t.amountInAccountCurrency != null ? t.amountInAccountCurrency : t.amount),
    parcelaAtual: meta.installmentNumber || '', parcelaTotal: meta.totalInstallments || '',
    mesFatura: mes, origem: 'banco', idExterno: t.id, revisar: categoria ? '' : 'categoria',
    // Em parcela, a data do lançamento é a do ciclo, não a da compra.
    dataCompra: meta.purchaseDate ? diaDaCompra_(meta.purchaseDate) : meta.totalInstallments ? '' : data,
  };
}

// Se o banco manda a parcela 4 e a 6, a 5 existe: entra como 'projetado' até ele mandar.
function completarParcelas_(lancamentos) {
  // Mesma compra: mesmo total de parcelas e valor, e um nome é o começo do outro (o banco corta nomes).
  const series = [];
  lancamentos.filter(l => l.parcelaAtual && l.parcelaTotal)
    .sort((a, b) => b.descricao.length - a.descricao.length)
    .forEach(l => {
      const serie = series.find(s => s[0].parcelaTotal === l.parcelaTotal && s[0].valor === l.valor && s[0].descricao.indexOf(l.descricao) === 0);
      if (serie) serie.push(l); else series.push([l]);
    });
  const faltantes = [];
  series.forEach(grupo => {
    const k = [grupo[0].descricao, grupo[0].parcelaTotal, grupo[0].valor].join('|');
    const serie = grupo.sort((a, b) => a.parcelaAtual - b.parcelaAtual);
    for (let i = 1; i < serie.length; i++) {
      const antes = serie[i - 1];
      for (let n = Number(antes.parcelaAtual) + 1; n < Number(serie[i].parcelaAtual); n++) {
        const mes = somarMes(antes.mesFatura, n - antes.parcelaAtual);
        const id = ['proj', antes.cartao, k, n].join(':');
        faltantes.push(Object.assign({}, antes, { id: id, idExterno: id, data: mes + '-01', parcelaAtual: n, mesFatura: mes, origem: 'projetado' }));
      }
    }
  });
  return lancamentos.concat(faltantes);
}

// desde: início da janela lida. Só entram faturas cujo ciclo inteiro está na janela.
function importarCartao(txs, faturas, cartao, desde, regras) {
  const mesPorFatura = {};
  faturas.forEach(f => { mesPorFatura[f.id] = String(f.dueDate).slice(0, 7); });
  const fechadas = faturas.map(f => mesPorFatura[f.id]).sort();
  const primeiroAberto = fechadas.length ? somarMes(fechadas[fechadas.length - 1], 1) : '';
  const primeiroCompleto = somarMes(mesDaFatura(desde, cartao), 1);

  const lancamentos = completarParcelas_(txs.map(t => normalizar_(t, cartao, mesPorFatura, primeiroAberto, regras)).filter(l => l))
    .filter(l => l.mesFatura >= primeiroCompleto);

  faturas.forEach(f => {
    const mes = mesPorFatura[f.id];
    if (mes < primeiroCompleto) return;
    const soma = lancamentos.filter(l => l.mesFatura === mes).reduce((s, l) => s + l.valor, 0);
    if (!Number(f.totalAmount) || !lancamentos.some(l => l.mesFatura === mes)) return;
    const diferenca = paraCentavos(f.totalAmount) - soma;
    if (!diferenca) return;
    lancamentos.push({
      id: 'ajuste:' + f.id, data: String(f.dueDate).slice(0, 10), cartao: cartao.nome,
      descricao: 'Diferença não identificada na fatura', categoria: 'Outros', valor: diferenca,
      parcelaAtual: '', parcelaTotal: '', mesFatura: mes, origem: 'ajuste', idExterno: 'ajuste:' + f.id, revisar: 'diferenca',
    });
  });
  return lancamentos;
}

// Substitui as linhas vindas do banco dos cartões lidos, preservando id interno e categoria.
function conciliar(existentes, novos, cartoesLidos) {
  const doBanco = l => ['banco', 'ajuste', 'projetado'].indexOf(l.origem) >= 0 && cartoesLidos.indexOf(l.cartao) >= 0;
  // Meses anteriores ao que foi lido agora ficam como estão.
  const inicio = {};
  novos.forEach(n => { if (!inicio[n.cartao] || n.mesFatura < inicio[n.cartao]) inicio[n.cartao] = n.mesFatura; });
  const substituivel = l => doBanco(l) && !(inicio[l.cartao] && l.mesFatura < inicio[l.cartao]);
  const antigos = existentes.filter(substituivel);
  const usados = new Set();
  const chave = l => [l.cartao, l.data, l.descricao, l.valor, l.parcelaAtual, l.parcelaTotal].join('|');
  const porId = new Map(antigos.map(l => [String(l.idExterno), l]));
  const pares = novos.map(n => {
    const a = porId.get(String(n.idExterno));
    if (a) usados.add(a);
    return [n, a];
  });
  pares.forEach(par => {
    if (par[1]) return;
    par[1] = antigos.find(a => !usados.has(a) && chave(a) === chave(par[0]));
    if (par[1]) usados.add(par[1]);
  });
  const atualizados = pares.map(([n, a]) => {
    if (!a) return n;
    const semCategoria = a.revisar === 'categoria' && a.categoria === 'Outros';
    if (semCategoria) return Object.assign({}, n, { id: a.id });
    return Object.assign({}, n, { id: a.id, categoria: a.categoria, revisar: a.categoria === n.categoria ? n.revisar : '' });
  });
  return existentes.filter(l => !substituivel(l)).concat(atualizados);
}

function resumirFaturas(lancamentos) {
  const totais = {};
  lancamentos.forEach(l => {
    const k = l.mesFatura + '|' + l.cartao;
    totais[k] = (totais[k] || 0) + l.valor;
  });
  return Object.keys(totais).sort().map(k => ({ mesFatura: k.split('|')[0], cartao: k.split('|')[1], total: totais[k] }));
}
