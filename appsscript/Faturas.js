// Mês da fatura = mês do vencimento ('AAAA-MM').
function somarMes(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function mesDaFatura(data, cartao) {
  const [ano, mes, dia] = data.split('-').map(Number);
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  let resultado = data.slice(0, 7);
  if (dia >= Math.min(cartao.diaFechamento, ultimoDia)) resultado = somarMes(resultado, 1);
  return cartao.diaVencimento < cartao.diaFechamento ? somarMes(resultado, 1) : resultado;
}
