# Spec: Implementar botão "Usar o padrão Kora" na etapa Design

## 1. Escopo

Substituir o placeholder `window.location.reload()` do botão "Usar o padrão Kora" pela integração real: chamar `DELETE /api/projects/:id/design` para remover o documento de design salvo e voltar ao padrão Kora, atualizando a UI sem recarregar a página.

## 2. Fora de escopo

- Alterar o Studio ou o serviço de design além do necessário
- Mudar a lógica de materialização
- Adicionar edição de tokens no wizard

## 3. Arquivos afetados

- `server/modules/design/servico.js` — adicionar função `remover`
- `server/modules/design/rotas.js` — adicionar rota `DELETE /projects/:id/design`
- `server/modules/design/design.test.js` — testes para a nova rota
- `src/services/design.js` — adicionar função `removerDesign`
- `src/features/wizard/etapas/Design.jsx` — substituir placeholder pela chamada real
- `src/features/wizard/etapas/Design.test.jsx` — testes do botão funcional
- `docs/07_APIS/README.md` — documentar a nova rota

## 4. Critérios de aceite

1. Rota `DELETE /projects/:id/design` existe e remove o documento de design ativo do projeto
2. Após remover, `GET /projects/:id/design` devolve `{ design: null }`
3. O botão "Usar o padrão Kora" na etapa Design chama a API e atualiza o preview para mostrar o padrão Kora
4. A UI não recarrega a página inteira (não usa `window.location.reload()`)
5. Testes cobrem: rota DELETE, serviço de remoção, botão funcional no componente
6. `npm test` e `npm run build` passam sem warnings novos

## 5. Edge cases conhecidos

- Projeto arquivado: deve recusar com erro claro
- Projeto sem design salvo: rota deve ser idempotente (retornar sucesso mesmo sem nada para remover)
- Falha na API: mostrar estado de erro gracioso no componente

## 6. Definição de "aprovado sem ressalvas"

Todos os 6 critérios de aceite marcados como sim, sem TODOs pendentes, sem `console.log` esquecido, sem regressão nos fluxos existentes, testes e build verdes.