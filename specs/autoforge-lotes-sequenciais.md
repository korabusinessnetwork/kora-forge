# AutoForge em lotes sequenciais

## 1. Escopo

Adicionar ao AutoForge a geração de um lote persistido com exatamente 10 propostas distintas de melhoria, cada uma categorizada e fundamentada em evidências do repositório, para que o dono revise e aprove ou descarte cada proposta e inicie manualmente uma de cada vez pelo fluxo atual de worktree, testes, build e aprovação do merge.

A geração do lote é somente planejamento: não altera código, não cria uma rodada de implementação e não aprova nem executa propostas. Aprovar uma proposta habilita sua execução, mas não substitui a aprovação humana exigida pelo fluxo atual antes do merge.

Cada proposta contém tipo, título, justificativa, evidências com caminhos relativos e referências a código ou documentação, impacto esperado, escopo delimitado, critérios de aceite e risco. Os caminhos de evidência são validados pelo servidor contra a raiz do repositório.

## 2. Fora de escopo

- Executar propostas automaticamente após gerá-las ou aprová-las.
- Aprovar ou mesclar alterações sem a decisão explícita do dono.
- Rodar mais de uma tarefa do AutoForge por vez, seja geração de lote ou rodada de implementação.
- Definir dez categorias fixas; o lote contém dez propostas distintas, cada uma com seu tipo.
- Alterar o comportamento das rodadas avulsas de melhoria ou de auditoria.
- Permitir edição livre das propostas, execução de comandos/caminhos fornecidos pela interface ou escolha de outro provedor de IA.
- Alterar o catálogo de preços ou criar um mecanismo de custo separado do registro existente do proxy.

## 3. Arquivos afetados

- `server/db/migrations/20261211_autoforge_lotes.sql` — persistir lotes, propostas, status e vínculo com a rodada de execução.
- `docs/04_MODELAGEM/schema.sql` — refletir o schema após a migration.
- `shared/schemas/autoforge.js` — contratos validados dos lotes, propostas e ações.
- `server/modules/autoforge/servico.js` e `server/modules/autoforge/rotas.js` — geração, persistência, revisão individual, execução sequencial e associação às rodadas existentes.
- `server/modules/autoforge/servico.test.js` — testes de persistência, validação, transições e exclusão mútua.
- `src/services/autoforge.js` — chamadas à API e validação dos contratos.
- `src/features/autoforge/PaginaAutoForge.jsx` e `src/features/autoforge/PaginaAutoForge.test.jsx` — entrada do fluxo e integração com a tela atual.
- `src/features/autoforge/LoteMelhorias.jsx` e `src/features/autoforge/loteMelhorias.module.css` — revisão e acompanhamento das propostas, seguindo o design system e CSS Modules.
- `src/features/autoforge/LoteMelhorias.test.jsx` — estados e ações da lista de propostas.
- `src/mensagens.js` — textos, status, erros e estados de carregamento/vazio/sucesso.
- `docs/07_APIS/README.md` — documentar endpoints e contratos do lote.
- `docs/07_APIS/matriz-cobertura-memoria.md` — registrar os novos eventos e as evidências de cobertura.
- `docs/08_DECISOES/adr-016-autoforge-lotes-sequenciais.md` e `docs/08_DECISOES/README.md` — registrar a decisão de produto e persistência do fluxo em lote.

## 4. Critérios de aceite

1. A página do AutoForge oferece uma ação identificável para gerar um lote de 10 propostas, separada das ações existentes de rodada avulsa e auditoria.
2. A geração apresenta estados visíveis de carregamento, sucesso, erro e indisponibilidade da IA; falha não é exibida como lote válido.
3. Um lote válido contém exatamente 10 propostas distintas, ordenadas de 1 a 10, cada uma com todos os campos definidos no escopo.
4. O servidor rejeita resposta malformada, quantidade diferente de 10, propostas duplicadas ou evidências ausentes/inválidas. Cada caminho de evidência é relativo, resolve dentro da raiz do repositório e aponta para um arquivo existente. Uma resposta inválida não deixa propostas parciais persistidas.
5. A geração de propostas não cria uma rodada de implementação, não altera a branch principal, não cria commit nela e não mescla alterações. A análise roda sem poder escrever na branch principal.
6. O lote e as propostas ficam persistidos no SQLite e continuam disponíveis após reiniciar o Forge, inclusive os estados de falha/interrupção e a última mensagem de erro apropriada.
7. Cada proposta pode ser aprovada ou descartada individualmente. Gerar ou aprovar propostas nunca inicia sua execução.
8. Somente uma proposta aprovada pode ser executada, e iniciar sua execução exige uma ação explícita do dono. A API recusa propostas pendentes/descartadas, IDs inexistentes, chamadas repetidas e qualquer início enquanto outra tarefa do AutoForge estiver ativa.
9. A execução cria uma rodada de melhoria existente, associa a rodada à proposta e inclui os dados da proposta como solicitação serializada, sem permitir que o conteúdo gerado sobrescreva as regras de segurança, a raiz de trabalho ou os comandos definidos pelo servidor.
10. Uma proposta só passa a concluída depois que a rodada associada passou por testes e build e o dono aprovou o merge. Enquanto a rodada estiver trabalhando ou aguardando revisão, nenhuma outra proposta pode iniciar. Falha, interrupção, conflito de merge ou descarte da rodada não marca a proposta como concluída e mantém o erro/estado visível, com nova tentativa apenas por ação explícita.
11. O dono pode acompanhar a ordem, categoria, justificativa, evidências, critérios, status e progresso do lote na interface; aprovar uma proposta e aprovar o merge são ações e estados claramente distintos.
12. A geração do lote usa o runtime/proxy de IA já configurado, de modo que as chamadas permaneçam nos registros existentes usados pelo custo especulativo e pela memória operacional. Eventos de geração, aprovação, descarte, início, falha e conclusão são registrados sem incluir segredos ou conteúdo sensível.
13. As ações existentes de rodada avulsa, auditoria, visualização de log, aprovação de merge e atualização do Forge continuam funcionando sem alteração de comportamento.
14. Os testes cobrem: geração válida com dez propostas; formato/quantidade/evidência inválidos sem persistência parcial; aprovação e descarte individual; execução bloqueada sem aprovação ou durante outra tarefa; conclusão somente após merge aprovado; recuperação após reinício; e preservação dos fluxos avulsos existentes.

## 5. Edge cases conhecidos

- IA indisponível, timeout, cancelamento ou resposta que não seja JSON válido: mostrar erro estável, não persistir lote parcial e liberar a trava de execução.
- Reinício do Forge durante geração ou execução: marcar a operação como interrompida, sem deixá-la indefinidamente em carregamento e sem marcar proposta como concluída.
- Clique duplo ou requisições concorrentes para gerar, aprovar ou executar: manter uma única operação e responder conflito de forma explícita.
- Caminho absoluto, traversal, arquivo inexistente ou diretório usado como evidência: recusar o lote inteiro.
- Arquivo de evidência alterado/removido depois da geração: a execução valida o contexto atual; não considera a evidência antiga prova suficiente para aplicar uma mudança.
- Rodada falha, é interrompida, não passa pelos portões ou é descartada pelo dono: proposta não concluída; eventual nova tentativa exige ação explícita.
- Merge falha ou há conflito: manter a worktree/rodada conforme o fluxo existente e não liberar a próxima proposta até a rodada associada deixar de estar ativa.
- O dono descarta todas as propostas ou conclui as dez: manter o histórico do lote e mostrar claramente o estado final.

## 6. Definição de "aprovado sem ressalvas"

O lote gera e persiste exatamente dez propostas fundamentadas, só executa propostas aprovadas por ação explícita e em sequência, preserva a revisão e aprovação de merge do AutoForge e todos os critérios de aceite passam sem regressão nos fluxos atuais.
