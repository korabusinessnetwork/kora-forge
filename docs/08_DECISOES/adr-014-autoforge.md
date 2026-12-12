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
   ferramenta) e cwd preso à worktree. A UI pode enviar um pedido de melhoria limitado e validado
   pelo schema compartilhado; o texto é salvo na rodada e inserido como pedido do dono, sem poder
   sobrescrever esta decisão, as regras de segurança ou o prompt de operação. Sem pedido, o agente
   escolhe a melhoria de maior ganho real. O botão `Audit` usa um prompt fixo de auditoria operacional
   e ignora o campo de melhoria. A rodada roda em **Full Automático**, com o estado em `.full-auto/`
   (fora do commit) e o loop **spec, build e review** do próprio projeto (`.claude/commands/`).
3. O servidor, não a IA, roda `npm test` e `npm run build` depois da sessão. Um commit sem os dois
   verdes não chega à revisão. A saída dos portões entra no mesmo log da sessão, e a tela acompanha
   a rodada em andamento ao vivo. Antes dos portões o servidor confere o commit: uma rodada de melhoria
   sem commit falha na hora, sem gastar testes e build, e libera worktree e branch (o log fica). Os
   portões rodam com `FORGE_TESTES_REAIS=0`, que desliga testes que sobem processo real numa porta
   fixa, porque eles dependem da máquina e não da rodada. A telemetria de ferramentas vira um único
   evento `autoforge.ferramentas` por rodada, e logs de rodadas encerradas com mais de 30 dias, fora
   das 30 mais recentes, são apagados no boot (spec `autoforge-operacional.md`).
4. O merge na `main` é **aprovação explícita do dono** na tela. Descartar remove worktree e branch.
5. Uma rodada por vez. O que ficou `trabalhando` num boot anterior vira `interrompida`.
6. Mudança aprovada não reinicia a instância automaticamente. A tela mostra `Atualizar programa`
   somente quando o merge trouxe diff; o clique sinaliza o supervisor do `npm run forge`, que encerra
   API e front coordenadamente e os inicia novamente a partir do checkout aprovado.
7. Uma rodada sobe um servidor OpenCode temporário preso a `127.0.0.1`, com porta e senha aleatórias,
   e conecta `run --attach` ao fluxo de eventos. Eventos `task` e sessões filhas fornecem atividade
   estruturada; o servidor publica apenas papel, descrição curta saneada, estado e rótulos genéricos
   de ferramenta. A telemetria fica em memória, não persiste histórico e é apagada ao terminar ou
   interromper a rodada. Se o fluxo falhar, o AutoForge continua a rodada sem exibir agentes fictícios.
8. O prompt instrui o agente a delegar somente frentes independentes, com propriedade exclusiva de
   arquivos e dependências explícitas; trabalho sequencial ou sem isolamento seguro segue sem delegação.

## Consequências

- O app em uso nunca é alterado por uma rodada em andamento. A mudança só chega depois do merge;
  o dono escolhe quando carregar a versão nova pelo botão de atualização.
- A IA pode rodar comandos dentro da worktree, e isso é o custo de autonomia pedida. A worktree, a
  ausência de push e a porteira de testes limitam o estrago; não eliminam risco de código ruim.
- Aprovar duas rodadas não é possível ao mesmo tempo: a segunda espera a primeira terminar.
- A planta mostra apenas subagentes identificados por eventos reais da rodada. Uma falha de
  telemetria não bloqueia a execução, mas a interface informa que a atividade não está disponível.
- Fica fora desta versão o agendamento automático. O ciclo é manual, uma rodada por vez e um clique
  explícito para mesclar e outro para atualizar o programa.
