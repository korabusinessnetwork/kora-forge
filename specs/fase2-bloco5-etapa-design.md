# Fase 2, bloco 5, etapa Design no wizard

## 1. Escopo

Conectar a etapa `design` do wizard ao Studio já entregue, sem antecipar a exportação para o
gerador, que pertence ao bloco 6. A etapa deixa de ser uma tela futura: ela abre o Studio, explica
o efeito de salvar e mantém o padrão Kora como caminho de primeira classe.

## 2. Critérios de aceite

1. A etapa Design mostra um caminho explícito para `/projetos/:id/studio` e explica que tokens,
   páginas e componentes só passam a valer quando o Studio salva o documento.
2. Enquanto não existe documento salvo, o botão principal diz “Usar o padrão Kora”; avançar marca
   `design` como assumida e não cria documento nem altera o output atual.
3. Com documento salvo, a etapa informa a versão e avançar marca `design` como concluída.
4. O estado de carregamento e a falha de leitura são visíveis; a falha não impede pular e manter o
   padrão Kora.
5. Nenhuma chamada de API sai de componente: a consulta continua na camada `src/services/design.js`.

## 3. Arquivos afetados

| Arquivo | Mudança |
|---|---|
| `src/features/wizard/ConteudoWizard.jsx` | consulta o documento somente na etapa Design e registra assumida/concluída conforme ele exista |
| `src/features/wizard/etapas/Design.*` | tela de condução, estilos e testes |
| `src/components/wizard/PassoWizard/PassoWizard.jsx` | permite texto e desabilitação contextual do avanço |
| `src/mensagens.js` | textos da etapa |
| `src/features/wizard/PaginaWizard.test.jsx` | regressão de ambos os caminhos |
| `docs/09_BACKLOG/fase2.md`, `README.md` | estado da fase |

## 4. Fora de escopo

Gerar `tokens.css`, rotas, JSX ou um plano de diff. O Studio continua dono do documento
versionado; o bloco 6 passa a consumi-lo no gerador.

## 5. Auditoria

**Resultado:** `npm test` → 97 arquivos, 1083 testes, 0 falhas. `npm run build` → 319 módulos,
sem aviso. Executados no Windows, Node 24.

| # | Sim? | Evidência |
|---|---|---|
| 1 | sim | `Design.test.jsx` → “leva ao Studio e explica o próximo passo” confere o link com o id do projeto e a orientação seguinte. |
| 2 | sim | `PaginaWizard.test.jsx` → “avançar sem documento salvo assume o padrão Kora” confere botão, payload e `assumidas: ['design']`. |
| 3 | sim | `PaginaWizard.test.jsx` → “salva como concluída quando o Studio já tem documento” confere a versão, `etapasConcluidas` e ausência de assumida. |
| 4 | sim | `Design.test.jsx` → “expõe os estados do documento” cobre carregando, padrão e design salvo; a ação de pular continua disponível no `PassoWizard`. |
| 5 | sim | `ConteudoWizard.jsx` consulta somente `obterDesign`; `src/services/camadaDeServicos.test.js` permaneceu verde na suíte completa. |
