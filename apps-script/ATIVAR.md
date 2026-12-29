# Relatório diário de perdas

Antes de editar, salve uma cópia do Apps Script de Validades. A integração usa uma planilha compartilhada por todos com permissão de Validades e os mesmos destinatários do relatório de estoque. Confira EMAILS_ALERTA e DIAS_ALERTA no projeto. Revise os registros locais de teste antes de ativar, pois serão sincronizados ao abrir Produtos Deteriorados em cada navegador.

1. No projeto Google Apps Script que contém o acionador, renomeie apenas a declaração antiga de `function dispararRelatorioValidadesEmail()` para `function relatorioValidadesAnterior_()`. Preserve o nome original nas chamadas e no acionador. Crie um arquivo de script Perdas e cole o conteúdo de Perdas.gs.
2. Logo após a abertura de `function doPost(e) {`, antes da lógica antiga, insira o trecho abaixo. Mantenha o restante da função.

```js
if (e && e.postData && e.postData.contents) {
  let pedidoPD;
  try { pedidoPD = JSON.parse(e.postData.contents); } catch (_) {}
  if (pedidoPD && pedidoPD.action === 'pdPrivado') return atenderPerdas_(pedidoPD);
}
```

3. Salve e execute manualmente apenas `prepararPerdas_` uma vez no editor. Autorize se solicitado. Ela cria a aba PERDAS_ESTOQUE e gera PERDAS_TOKEN em Configurações do projeto → Propriedades do script. Não envie o valor pelo chat ou GitHub.
4. Em Implantar → Gerenciar implantações, edite a implantação web usada pelo estoque, escolha Nova versão e implante preservando a URL. Não crie outro acionador.
5. Na Vercel, projeto copasultestes → Settings → Environment Variables, crie PERDAS_TOKEN em Production com o mesmo valor do Google. Salve e faça Redeploy da última versão.
6. Entre novamente no sistema e abra Produtos Deteriorados. Confira o aviso de sincronização e a planilha. Verifique se os registros antigos são reais e marque como resolvidos os testes antes do próximo envio. Cada aparelho com perdas antigas precisa abrir a aba com a respectiva conta. Sem conexão, os registros ficam locais até a próxima sincronização. O botão de envio manual dispara um e-mail real.

Para reverter o relatório, remova a nova função de envio, devolva o nome original à antiga e atualize a implantação. Preserve a aba de histórico.
