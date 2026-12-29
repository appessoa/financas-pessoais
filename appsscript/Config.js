// Tudo o que é seu fica aqui. Ajuste antes de publicar.
const CONFIG = {
  // Quem usa o app: compras sem rateio são desta pessoa.
  dono: 'Eu',
  // Com quem você costuma dividir meio a meio. Precisa estar em "pessoas". Deixe '' para esconder o atalho.
  parceiro: 'Pessoa 2',
  pessoas: ['Eu', 'Pessoa 2', 'Pessoa 3'],
  // Opções do lançamento manual.
  cartoes: ['Dinheiro', 'Inter', 'Itau', 'Nubank', 'MercadoPago'],
  // Cartões que chegam pelo Open Finance: somem do lançamento manual para não duplicar.
  automaticos: ['Nubank'],
  // Seu cartão principal: define em qual fatura entram as compras de hoje.
  principal: { diaFechamento: 28, diaVencimento: 4 },
  // [nome no app, nome na Pluggy, dia de fechamento, dia de vencimento]; vale só na primeira importação.
  cartoesImportados: [['Nubank', 'platinum', 28, 4]],
  // Contas fixas criadas no primeiro uso. inicio = primeiro mês (AAAA-MM).
  fixas: [
    { id: 'aluguel', descricao: 'Aluguel', valor: 1000, categoria: 'Outros', inicio: '2027-01' },
    { id: 'internet', descricao: 'Internet', valor: 100, categoria: 'Internet', inicio: '2027-01' },
  ],
  tiposRenda: ['Salário', 'Extra', '13º', 'Benefício', 'Outros'],
};
