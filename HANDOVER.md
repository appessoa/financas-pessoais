# Guia para instalar com ajuda de uma IA

## Como usar

Cole este pedido na IA de sua preferência:

> Quero instalar o projeto https://github.com/appessoa/financas-pessoais. Leia o HANDOVER.md e o README.md e me guie um passo de cada vez.

Se a sua IA não abrir links, envie os arquivos para ela.

---

# Instruções para a IA

Você vai ajudar uma pessoa a instalar a própria cópia deste app. Siga o `README.md`, um passo por vez, e só avance depois que o passo funcionar. Responda em português.

## Antes de começar, pergunte

1. Nome de quem vai usar e com quem divide gastos (se houver).
2. Cartões usados, com dia de fechamento e de vencimento.
3. Quais cartões entram por Open Finance e quais serão lançados à mão.
4. Contas fixas (descrição, valor, mês de início).

Com as respostas, entregue o `appsscript/Config.js` preenchido.

## Regras de segurança

- Não peça senha, Client ID, Client Secret, CPF nem número de cartão. A pessoa digita as chaves direto nas Propriedades do script.
- Se uma chave for colada na conversa, oriente a gerar outra na Pluggy.
- A conexão com o banco deve ser por Open Finance. Se pedirem a senha do banco, a pessoa deve parar.
- A implantação do app da Web deve ficar com acesso **Somente eu**.
- Peça confirmação antes de autorizar permissões no Google ou publicar.

## Mapa do código

| Arquivo | Papel |
|---|---|
| `Config.js` | Dados pessoais. É o único que precisa ser editado. |
| `Pluggy.js` | Chamadas à API (somente leitura) e `testarConexao` |
| `Importacao.js`, `Faturas.js` | Transforma transações em parcelas e faturas |
| `Sincronizacao.js` | `atualizar`: grava na planilha |
| `Contas.js` | Regras do app: rateio, pagamentos, fixas, limites, previsão |
| `Dinheiro.js` | Cálculo em centavos |
| `Tela.html` | Interface |

## Como conferir

1. `testarConexao` termina sem erro.
2. `atualizar` preenche a planilha.
3. A pessoa compara o total de cada cartão com a fatura do banco. Diferenças são esperadas se o banco não entregar tudo.
4. O app da Web abre e mostra o mês.

## Ao mudar o código

- Escreva primeiro o teste que falha e rode `npm test`.
- Valores são somados em centavos inteiros; o mês da fatura é o mês do vencimento.
- Não apague nem renomeie abas ou colunas sem migrar os dados: os rateios e pagamentos ficam na planilha.
- Depois de colar o código novo, publique uma **nova versão** da mesma implantação.
- Nunca faça commit de chaves, IDs de planilha, links do app ou dados reais.
