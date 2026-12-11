# AutoForge: pedido de melhoria

## 1. Escopo

Permitir que o dono descreva em texto a melhoria desejada antes de iniciar uma rodada do AutoForge,
salvar esse pedido na rodada e entregá-lo ao agente como instrução prioritária dentro da worktree,
mantendo a rodada automática e a aprovação humana dos resultados.

Também será possível iniciar uma rodada pelo botão `Audit`, onde o agente audita o esquema operacional
completo do Forge, procura falhas reais e corrige as que puder provar e entregar com testes verdes.

Depois que uma melhoria ou auditoria aprovada muda o código em execução, o Forge deve mostrar um
botão claro para atualizar o programa. Esse botão encerra a instância atual e a reinicia a partir do
código aprovado somente após o clique do dono.

## 2. Fora de escopo

- Execução sem worktree ou sem aprovação humana.
- Auditoria que altere diretamente a main, instale dependências externas ou execute merge automático.
- Auditoria que use apenas opinião visual ou suposição sem reprodução e evidência.
- Auditoria que esconda falhas em vez de registrar, corrigir ou marcar como pendência verificável.
- Auditoria que trate todos os problemas como iguais sem priorização por risco e impacto.
- Reinício automático sem interação humana.
- Atualização durante uma rodada ainda em andamento.
- Exibição do botão de atualização quando o checkout aprovado não mudou o código em execução.
- Chat contínuo com o agente dentro da mesma rodada.
- Upload de imagem ou anexos no campo de pedido.
- Recomendação automática de melhorias a partir de texto livre.
- Alteração do loop spec, build e review.
- Alteração da forma de merge na main ou da remoção da worktree.
- Execução de múltiplas rodadas simultâneas.

## 3. Arquivos afetados

Modificados:

- `src/features/autoforge/PaginaAutoForge.jsx`
- `src/features/autoforge/autoforge.module.css`
- `src/features/autoforge/PaginaAutoForge.test.jsx`
- `src/services/autoforge.js`
- `shared/schemas/autoforge.js`
- `server/modules/autoforge/rotas.js`
- `server/modules/autoforge/servico.js`
- `server/modules/autoforge/servico.test.js`
- `server/db/migrations/20261210_autoforge_pedido_audit.sql`
- `scripts/forge.mjs`
- `scripts/forge.test.mjs`
- `server/index.js`
- `server/app.js`
- `server/config.js`
- `docs/04_MODELAGEM/schema.sql`
- `docs/07_APIS/README.md`
- `src/mensagens.js`
- `docs/08_DECISOES/adr-014-autoforge.md`

## 4. Critérios de aceite

1. Na página AutoForge existe um campo de texto identificável como descrição da melhoria desejada.
2. O campo aceita texto em português, é opcional e possui placeholder que explica o comportamento padrão.
3. Um texto não vazio é enviado ao criar a rodada no corpo `POST /api/autoforge/rodadas`.
4. O payload vazio continua criando uma rodada automática, usando a escolha da IA pelo maior ganho real.
5. O pedido é limitado a 2000 caracteres no Zod e no campo da interface.
6. Texto vazio ou composto só por espaços é normalizado para `null` antes de chegar ao servidor.
7. O pedido é armazenado na rodada no SQLite e aparece na lista como contexto da rodada.
8. O pedido é mostrado em palavras simples antes do branch, commit ou estatísticas da rodada.
9. O servidor entrega o pedido ao agente junto do prompt fixo, sem inserir o pedido em comandos shell,
   sem interpolação de string em comando e sem mudar o uso de `spawn(..., args, { shell: false })`.
10. Quando o pedido existe, a IA não escolhe outra melhoria aleatoriamente: ela prioriza executar esse
    pedido, dentro dos limites de segurança e do loop spec, build e review.
11. Quando o pedido não existe, o comportamento de seleção automática permanece igual ao atual.
12. O pedido não aparece em log, erro ou resposta como HTML ou marcação insegura.
13. A API rejeita body que não siga o schema compartilhado com código de erro estável já existente.
14. Os testes web cobrem campo vazio, pedido preenchido e pedido mostrado na rodada.
15. Os testes do servidor cobrem normalização, limite do schema, persistência e entrega do pedido ao agente.
16. Os testes existentes de rodada em andamento, aprovação, descarte, worktree e porteiras continuam verdes.
17. Nenhum componente chama `fetch` diretamente e todo texto visível sai de `src/mensagens.js`.
18. O CSS da nova área fica em CSS Module e usa apenas tokens `--forge-*`.
19. Existe um botão com o nome exato `Audit`, destacado como ação separada da ação `Nova rodada`.
20. O botão `Audit` cria uma rodada em modo `audit`, sem depender do campo de pedido estar preenchido.
21. Uma rodada em modo `audit` fica identificada na lista com um rótulo claro de auditoria.
22. A auditoria revisa, nesta ordem, inicialização e execução, API local, fronteira de segurança,
    persistência, serviços do front, fluxos principais, estados vazios/erro/sucesso, logs, worktree,
    testes, build e documentação diretamente relacionada.
23. O prompt de auditoria exige reproduzir cada problema antes de alterar código ou excluir um problema
    como falso positivo.
24. Correção proposta sem reprodução, teste ou evidência mensurável deve permanecer documentada como
    achado pendente, nunca ser incluída em código por suposição.
25. O modo `audit` pode corrigir mais de uma falha relacionada em uma mesma rodada, mas não altera
    produto, stack ou regras de produto fora do que é necessário para corrigir os achados.
26. O modo `audit` respeita os limites já existentes: worktree isolada, `npm test`, `npm run build`,
    commit em português, e aprovação humana antes do merge.
27. Os resultados da auditoria devem dizer em linguagem simples o que foi corrigido, o que não pôde ser
    corrigido e quais verificações foram usadas.
28. Um pedido de melhoria também pode coexistir com o modo `audit` no mesmo formulário, mas o botão
    `Audit` ignora esse texto e usa o objetivo fixo de revisar todo o esquema operacional.
29. A API aceita apenas os modos `melhoria` e `audit` no schema compartilhado.
30. Os testes do servidor cobrem que `Audit` cria uma rodada em modo `audit` e entrega o prompt próprio
    ao agente, sem passar pelo prompt de escolha automática.
31. Após aprovar uma rodada que tenha mergeado mudanças no repositório executado, a tela mostra um
    botão com o nome `Atualizar programa`.
32. Antes da aprovação não existe botão `Atualizar programa`.
33. O botão `Atualizar programa` só aparece enquanto o processo ou a revisão pendente confirmar que
    o código aprovado mudou em relação ao checkout atualmente em execução.
34. Ao clicar em `Atualizar programa`, o servidor para os processos da instância atual de forma segura
    e inicia novamente o Forge com o mesmo `FORGE_HOME`, workspace e configurações locais.
35. O reinício reutiliza o fluxo já existente de abertura autenticada no browser e não perde o banco,
    o cofre ou os registros das rodadas.
36. Falha ao reiniciar deve deixar uma mensagem clara com ação manual, sem fingir que o código novo
    foi carregado.
37. Os testes cobrem que o botão não aparece em rodada aprovada sem mudança real e que aparece depois
    de merge real com a intenção de reinício.
38. O modo `Audit` pode concluir em revisão sem commit quando não encontra defeito reproduzível, após
    executar testes e build e entregar o resumo dos achados.
39. O endpoint de listagem inclui um indicador global de atualização pendente, para o botão não sumir
    quando rodadas antigas saírem da lista paginada.

## 5. Edge cases conhecidos

- Dono deixa o campo vazio ou usa só espaços.
- Pedido ultrapassa 2000 caracteres.
- Pedido contém quebra de linha, aspas, Markdown ou texto que pareça instrução de sistema.
- Pedido mistura várias melhorias; a IA deve priorizar uma melhoria completa, sem ampliar o scope.
- Pedido pede algo inseguro, fora do repositório ou incompatível com a arquitetura.
- Pedido pede algo já feito ou sem efeito mensurável.
- A rodada reinicia no meio do processamento.
- A auditoria encontra problemas sem alteração segura possível.
- A auditoria encontra uma falha crítica que exige mudança de arquitetura ou produto.
- O audit gera uma lista grande de achados que precisa ser priorizada.
- O audit encontra um problema já corrigido ou comportamentos que são decisões documentadas.
- O campo de pedido está preenchido quando o usuário clica em `Audit`.
- Uma instância antiga não possui campo de modo ou pedido no banco.
- Aprovação do merge acontece, mas o checkout continua apontando para o mesmo commit.
- Reinício manual falha porque a porta continua ocupada ou o processo pai foi encerrado.
- Usuário clica duas vezes em `Atualizar programa`.
- Configuração local usa um `FORGE_PORT` diferente do padrão.
- Pedido antigo precisa continuar legível em rodadas já existentes após migração.
- SQLite já foi criado sem a coluna nova.
- Há mais rodadas que o limite visível da lista quando existe atualização pendente.

## 6. Definição de "aprovado sem ressalvas"

Todos os critérios de aceite marcados como sim, a migração preserva rodadas existentes, o campo fica
visível e utilizável na página real, o pedido chega ao agente sem depender de shell e a suíte,
o build e o fluxo existente de aprovação continuam verdes.
