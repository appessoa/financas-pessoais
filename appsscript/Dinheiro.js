// Valores sempre em centavos inteiros.
function paraCentavos(v) {
  if (typeof v === 'number') return Math.round(v * 100);
  const limpo = String(v).replace(/[R$\s.]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(limpo)) throw new Error('Valor inválido: ' + v);
  return Math.round(Number(limpo) * 100);
}

function formatarBRL(centavos) {
  const abs = Math.abs(centavos);
  const reais = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (centavos < 0 ? '-' : '') + 'R$ ' + reais + ',' + String(abs % 100).padStart(2, '0');
}

function ratear(total, divisao) {
  if (!divisao || !divisao.length) return [{ pessoa: CONFIG.dono, valor: total }];
  const porPercentual = divisao.every(d => d.percentual !== undefined);
  const soma = divisao.reduce((s, d) => s + (porPercentual ? d.percentual : d.valor), 0);
  if (porPercentual ? Math.abs(soma - 100) > 0.001 : soma !== total) {
    throw new Error('A soma das partes não fecha com o total');
  }
  if (!porPercentual) return divisao.map(d => ({ pessoa: d.pessoa, valor: d.valor }));
  const sinal = total < 0 ? -1 : 1;
  const partes = divisao.map(d => ({ pessoa: d.pessoa, valor: sinal * Math.floor(Math.abs(total) * d.percentual / 100) }));
  partes[0].valor += total - partes.reduce((s, p) => s + p.valor, 0);
  return partes;
}
