# Finanças Pessoais

Controle de gastos em Google Sheets + Apps Script, com importação de cartões por Open Finance (Pluggy).

- Faturas por cartão, parcelas e contas fixas
- Rateio de compras entre pessoas e demonstrativo por pessoa
- Gastos manuais, entradas do mês e dinheiro guardado
- Previsão dos próximos 12 meses
- Painel com limites por mês e gráficos (o alerta aparece dentro do app; não há notificação)

Cada pessoa usa a própria planilha, o próprio Apps Script e a própria conta Pluggy.

Quer instalar com ajuda de uma IA? Veja o [HANDOVER.md](HANDOVER.md).

## Instalação

1. **Pluggy:** em https://passport.pluggy.ai, crie a conta e conecte o cartão por **Open Finance**. Se pedirem a senha do banco, pare. Ative o acesso à API e guarde o Client ID, o Client Secret e o Item ID.
2. **Planilha:** crie uma planilha no Google Sheets e abra **Extensões > Apps Script**.
3. **Arquivos:** copie o conteúdo de `appsscript/` para o projeto:

   | Arquivo aqui | No Apps Script |
   |---|---|
   | `Config.js` | Script `Config` |
   | `Pluggy.js` | Script `Código` |
   | `Dinheiro.js`, `Faturas.js`, `Importacao.js`, `Sincronizacao.js`, `Contas.js` | um script com o mesmo nome para cada |
   | `Tela.html` | HTML `Tela` |
   | `appsscript.json` | ative "Mostrar arquivo de manifesto" nas configurações |

4. **Seus dados:** edite o `Config` (nome, pessoas, cartões, vencimentos e contas fixas).
5. **Chaves:** em Configurações do projeto > Propriedades do script, crie `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_ITEM_IDS` (separados por vírgula).
6. **Teste:** execute `testarConexao` e autorize. Depois execute `atualizar`.
7. **Cartões:** a aba `Contas` mostra os cartões encontrados. Para os marcados como `CADASTRAR em Cartoes`, inclua uma linha na aba `Cartoes`.
8. **App:** **Implantar > Nova implantação > App da Web**, executar como **Eu** e acesso **Somente eu**.
9. **Atualização diária:** em **Acionadores**, crie um acionador diário para `atualizar`.

## Segurança

- Nunca coloque chaves ou senhas em arquivos, planilha, log ou chat. Elas ficam só nas Propriedades do script.
- Mantenha o app da Web com acesso **Somente eu**: ele mostra suas finanças.
- A integração apenas lê os dados do banco.

## Limitações

- Alguns bancos podem não aparecer ou ficar fora do ar no Open Finance; use o lançamento manual.
- Confira o total importado com a fatura do banco.
- Datas usam o fuso `America/Recife`.

## Testes

Com Node.js instalado: `npm test`
