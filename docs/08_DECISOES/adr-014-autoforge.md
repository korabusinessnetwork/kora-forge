# ADR-014, AutoForge: a IA melhora o próprio Forge, isolada e com aprovação

**Status**: Aceito
**Data**: 2026-12-09
**Decisores**: Matheus Bonato
**Relaciona**: ADR-002 (execução de processo), ADR-006 (cofre), ADR-010 (capacidades próprias),
ADR-013 (motor de IA) e a spec [`autoforge.md`](../../specs/autoforge.md)

---

## Contexto

O dono quer que o Forge se aperfeiçoe sozinho. A IA de código atual (ADR-013) trabalha na pasta de
um projeto do Registry, não na pasta do próprio Forge, e um agente com aprovação automática dentro
do app em execução pode quebrar o produto que ele está usando.

## Decisão

1. Cada rodada é uma **worktree git** do próprio repositório, com branch `autoforge/<id>`, criada
   em `~/.kora-forge/autoforge/`. Node modules chegam por junction, sem copiar dependências.
2. O agente é o **OpenCode do runtime**, em modo headless, com `--auto` (aprovação automática de
   ferramenta) e cwd preso à worktree. O prompt é fixo no servidor; o cliente não envia instrução.
   A rodada roda em **Full Automático**, com o estado em `.full-auto/` (fora do commit) e o loop
   **spec, build e review** do próprio projeto (`.claude/commands/`), até aprovar sem ressalvas.
3. O servidor, não a IA, roda `npm test` e `npm run build` depois da sessão. Um commit sem os dois
   verdes não chega à revisão. A saída dos portões entra no mesmo log da sessão, e a tela acompanha
   a rodada em andamento ao vivo.
4. O merge na `main` é **aprovação explícita do dono** na tela. Descartar remove worktree e branch.
5. Uma rodada por vez. O que ficou `trabalhando` num boot anterior vira `interrompida`.

## Consequências

- O app em uso nunca é alterado por uma rodada em andamento. A mudança só chega depois do merge e
  de um reinício.
- A IA pode rodar comandos dentro da worktree, e isso é o custo de autonomia pedida. A worktree, a
  ausência de push e a porteira de testes limitam o estrago; não eliminam risco de código ruim.
- Aprovar duas rodadas não é possível ao mesmo tempo: a segunda espera a primeira terminar.
- Fica fora desta versão o agendamento automático. O ciclo é manual, um clique por rodada.
