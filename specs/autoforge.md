# AutoForge: a IA melhora o próprio Forge

Data: 2026-12-09
Decisão: ADR-014

## Problema

O Forge já tem IA de código por projeto e skills de refino no repositório, mas o dono precisa abrir
terminal, rodar a skill e revisar o resultado por fora. Falta um lugar dentro do app onde a IA
proponha e execute uma melhoria no próprio Forge, com o dono só aprovando ou descartando.

## Regra que não se negocia

A IA nunca escreve na `main` e nunca mexe no app que está rodando. Cada rodada vive numa worktree
com branch própria (`autoforge/<id>`), fora do checkout principal. Testes e build são a porteira do
servidor, não a palavra da IA. O merge é um clique do dono.

## Fluxo

1. `POST /api/autoforge/rodadas` cria a worktree e a branch e dispara o OpenCode do runtime em modo
   headless (`run --auto --format json`), preso à pasta da worktree.
2. A IA roda em Full Automático: decide sozinha, guarda o estado em `.full-auto/` e passa a melhoria
   pelo loop spec, build e review do projeto (`.claude/commands/spec.md`, `build.md`, `review.md`),
   corrigindo a própria construção até aprovar sem ressalvas. Um ganho por rodada.
3. Ao terminar, o servidor roda `npm test` e `npm run build` na worktree. Só com os dois verdes e
   pelo menos um commit a rodada vira `revisao`. A saída dos portões entra no mesmo log da sessão.
4. O dono vê resumo do commit, diff e log, com a rodada em andamento mostrando o log sozinha e
   atualizando a cada 2 segundos. Aprovar faz o merge na `main` e pede reinício. Descartar remove
   worktree e branch.

## Estados

`trabalhando`, `revisao`, `falhou`, `aprovada`, `descartada`, `interrompida`.
Uma rodada por vez. Rodada que ficou `trabalhando` quando o Forge caiu vira `interrompida` no boot.

## Fora de escopo nesta versão

Agendamento automático (a rodada é um clique), merge sem aprovação, mais de uma rodada ao mesmo
tempo e edição do prompt pela tela (o texto do brief é fixo no servidor, para o cliente não mandar
instrução arbitrária para uma IA que roda comando).
