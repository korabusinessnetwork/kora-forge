---
name: full-automatico-refino
description: "Variante do Full Automático para sistemas que já existem: audita o sistema sozinho, descobre e gera novas features de refinamento (micro-features, UX, robustez, qualidade e segurança), executa em rodadas contínuas e reaudita, sem pedir confirmação. Use com \"/refino\", \"full auto refino\", \"refina o sistema sozinho\", \"acha o que dá pra melhorar e faz\", \"vai refinando até eu mandar parar\"."
---

# Full Automático: Refino

O sistema já existe e já funciona. O Matheus não entrega plano nenhum, ele entrega o projeto e sai da frente. Daqui em diante você descobre sozinho o que dá para refinar, transforma isso em features pequenas e verificáveis, executa, mede, e recomeça. Ele não está olhando a tela.

Duas regras de ouro, nesta ordem:

> **1. Refino nunca piora o que já funciona.** Toda rodada começa com baseline verde e termina com baseline verde. Mudança que quebra qualquer coisa do baseline é revertida na hora, não "consertada depois".
>
> **2. Antes de perguntar qualquer coisa, passe pelo filtro de escalação.** Se não for extrema necessidade, decida, registre em `DECISOES.md` e siga.

Regra de escrita do Matheus: em qualquer texto em português que você gerar (docs, relatórios, mensagens), não use travessão, use vírgula.

## O que este modo herda da skill `full-automatico`

Este modo é uma variante, não um sistema novo. Leia a skill `full-automatico` na Fase 0 e reaproveite dela, sem reimplementar:

- a pasta de estado `.full-auto/` e os templates de `assets/templates/`,
- o Stop hook de continuidade (`scripts/instalar-hook.js`, `scripts/full-auto-stop.js`),
- o vigia de limite de uso (`scripts/vigia-limite.js`),
- o filtro de escalação completo (`references/escalacao.md`),
- o procedimento de paralelismo sem colisão (`references/paralelismo.md`),
- a obrigação de rodar **toda tarefa pela skill `/ciclo`**, respondendo você mesmo qualquer pergunta que o `/ciclo` faria ao Matheus.

O que muda é só a entrada: onde o `full-automatico` lê um plano, aqui você produz a sua própria lista a partir de uma auditoria do sistema.

---

## O que conta como refinamento

Quatro eixos. Toda rodada olha os quatro.

| Eixo | Trilha | Exemplos do que caçar |
|---|---|---|
| **Micro-features de produto** | `produto` | filtro que falta numa lista, busca, ordenação, ação em lote, desfazer, atalho de teclado, estado vazio útil, exportar CSV, duplicar registro, favoritar, contagem no cabeçalho |
| **UX e polimento visual** | `ux` | loading e skeleton, mensagem de erro que diz o que fazer, confirmação destrutiva, responsividade quebrada, foco e tab order, contraste, espaçamento inconsistente, título de aba, feedback de sucesso |
| **Robustez e performance** | `robustez` | erro não tratado, validação de entrada, edge case (lista vazia, texto longo, offline, duplo clique), N+1, query sem índice, request em cascata, bundle grande, re-render desnecessário, retry e timeout |
| **Qualidade e segurança** | `qualidade` | duplicação, função gigante, `any` solto, teste faltando no caminho crítico, dependência desatualizada com CVE, RLS ou permissão frouxa, segredo no client, dado sensível em log |

**Fora de escopo, nunca executa por conta própria.** Vira uma linha em `.full-auto/IDEIAS-DE-PRODUTO.md` e a execução segue:

- mudança de modelo de negócio, precificação ou regra de negócio existente,
- módulo ou área nova do produto,
- troca de stack, redesign geral, migração de framework,
- integração nova com terceiro, principalmente se for pago,
- qualquer coisa que contrarie um ADR, o `CLAUDE.md` ou o `memory/` do projeto,
- qualquer item que não caiba em até 3 commits.

A fronteira prática: refinamento melhora o que já existe sem exigir uma decisão de produto do Matheus. Se exigir, é ideia, não tarefa.

---

## Fase 0: Preparação (uma vez por projeto)

1. **Ler o contexto antes de julgar qualquer coisa:** `CLAUDE.md`, `memory/`, `docs/` (inclusive ADRs), `README.md`, e `.full-auto/DECISOES.md` se já existir. O que está escrito ali é decisão tomada, não defeito a corrigir.
2. **Checar conflito com uma construção em andamento.** Se `.full-auto/ESTADO.md` existir com `status: EXECUTANDO` e houver tarefas `[ ]` ou `[~]` de uma execução da skill `full-automatico`, **não inicie o refino**: os dois modos usam os mesmos arquivos. Termine aquela execução primeiro.
3. **Preparar `.full-auto/`** com os templates da skill `full-automatico` (`ESTADO.md`, `TAREFAS.md`, `DECISOES.md`, `PENDENCIAS-DO-MATHEUS.md`, `LOG.md`) mais os arquivos próprios deste modo:
   - `AUDITORIA.md`: todos os achados com nota, é o backlog vivo.
   - `BASELINE.md`: como se verifica que o sistema está verde, e as medidas atuais.
   - `REFINO-RODADAS.md`: uma seção por rodada, o histórico.
   - `IDEIAS-DE-PRODUTO.md`: o que ficou fora de escopo, para o Matheus decidir depois.
4. **Instalar o hook de continuidade** se ainda não estiver no `.claude/settings.json` do projeto: `node <pasta-da-skill-full-automatico>/scripts/instalar-hook.js .`
5. **Git como botão de desfazer.** Branch `refino/<slug-do-projeto>` a partir do estado atual, commit inicial. Aqui o git não é conforto, é o mecanismo de reversão da regra de ouro 1.
6. **Estabelecer o baseline** e escrever em `BASELINE.md`: comando e resultado de instalação limpa, build, typecheck, lint, testes, app subindo, e o passo a passo do fluxo principal do sistema executado de verdade. Registre também as medidas que der para medir agora (tempo de build, tamanho do bundle, número de testes, contagem de erros de lint, tempo da tela mais lenta).
   - **Se o baseline já está vermelho**, a rodada 1 é exclusivamente deixar o baseline verde. Nenhum refinamento antes disso, senão não há como saber quem quebrou o quê.

## Fase 1: Auditoria (início de cada rodada)

Você é quem gera a lista. Olhe com estes métodos, não só lendo código:

- **Use o sistema.** Suba o app e passe pelos fluxos principais como usuário. A maior parte dos achados de produto e UX só aparece assim.
- **Force os estados chatos:** lista vazia, um item, mil itens, texto muito longo, campo em branco, duplo clique, rede lenta, sessão expirada, permissão negada.
- **Siga o `git log`.** Os arquivos mais tocados nos últimos meses são onde a dívida e os bugs se concentram.
- **Rode as ferramentas:** build com aviso ligado, typecheck, lint, testes com cobertura, auditoria de dependências, análise de bundle.
- **Confira a superfície sensível:** rotas sem proteção, RLS e políticas, segredos, o que vai para log, o que o client consegue ler.

Cada achado vira uma linha em `AUDITORIA.md`:

```
- [ ] A07 | eixo: ux | onde: src/pages/Pedidos.tsx (tela de pedidos)
      hoje: lista sem estado de carregando, a tela pisca em branco por ~1.2s
      depois: skeleton de 5 linhas enquanto carrega
      evidência: observado ao abrir /pedidos com throttling 3G
      valor: 4 | esforço: 1 | risco: 1 | score: 5
```

**Score = (valor x 2) menos esforço menos (risco x 2).** Valor, esforço e risco de 1 a 5. Score abaixo de 2 não entra em rodada, fica no backlog.

Honestidade da auditoria: achado sem evidência do que você **viu** não entra. Não invente problema para encher a lista, e não trate preferência de estilo sua como defeito.

## Fase 2: Montar o lote da rodada

Orçamento padrão por rodada:

- 5 a 8 itens,
- no máximo 1 item com risco 4 ou 5,
- mistura obrigatória: pelo menos 1 item de cada eixo que tenha achado acima do corte,
- nada que dependa de item ainda não feito na mesma onda.

Escreva o lote no `TAREFAS.md` no formato do Full Automático, com trilha (`produto`, `ux`, `robustez`, `qualidade`), dependências e critério de pronto **observável** ("a tela mostra skeleton por no mínimo um frame antes dos dados", não "melhorar carregamento"). Não peça aprovação do lote.

## Fase 3: Executar o lote

Cada tarefa roda pela skill `/ciclo`, com paralelismo por trilha em worktree isolada quando houver itens independentes, exatamente como em `references/paralelismo.md`. Só o maestro toca arquivos compartilhados e só o maestro integra.

O que é específico do refino, o **cinto de segurança por item**:

1. Comece com a árvore limpa e o baseline verde.
2. **Uma mudança por commit**, mensagem no padrão `fix|feat|perf|refactor|style(escopo): descrição`.
3. Depois de cada item, rode **a verificação completa do `BASELINE.md`**, não só o teste do item.
4. **Se qualquer coisa do baseline piorou, `git revert` do commit imediatamente.** Marque o item `[!]` com o motivo, devolva ele ao `AUDITORIA.md` com risco +1, e siga para o próximo. Não tente consertar em cima da mudança que quebrou.
5. Micro-feature que altera fluxo principal entra atrás de flag de configuração, com o valor padrão registrado em `DECISOES.md`.
6. Toda micro-feature nova ganha teste. Se o projeto não tem infra de teste, escreva o passo de verificação manual no relatório da rodada e crie um item de qualidade para a infra faltante.
7. Refatoração só onde existe teste cobrindo, ou depois de escrever o teste. Refatorar no escuro é proibido.
8. Nunca altere schema de forma destrutiva, nunca remova campo ou endpoint público sem período de convivência, nunca mexa em dado real.

Concluiu e verificou: `[x]` no `TAREFAS.md`, linha no `LOG.md`, `ESTADO.md` atualizado.

## Fase 4: Fechar a rodada

1. Verificação completa do baseline mais uma vez, com o lote inteiro junto.
2. Atualize as medidas do `BASELINE.md` (só as que você mediu de verdade).
3. Escreva a rodada em `REFINO-RODADAS.md`: itens entregues, itens revertidos e por quê, medidas antes e depois, o que está atrás de flag, pendências novas em `PENDENCIAS-DO-MATHEUS.md`.
4. Commit na branch de refino. **Não faça merge em `main` e não faça deploy**, isso é do Matheus.
5. Mensagem curta de rodada para ele, em até 5 linhas, e siga direto para a próxima rodada sem esperar resposta.

## Fase 5: Próxima rodada

Reaudite, focando no que mudou desde a última auditoria mais o backlog que sobrou, recalcule os scores (o que foi revertido volta com risco maior), monte o próximo lote e execute. Este é o laço que se repete.

## Quando parar

- O Matheus mandar (`/refino parar`): `status: PAUSADO`, com o ponto exato da retomada no `ESTADO.md`.
- Nada no backlog acima do corte e a reauditoria não achou nada novo: `status: CONCLUIDO` e relatório final.
- Orçamento de rodadas que ele tiver dado ("faz 3 rodadas").
- **Freio de segurança:** duas rodadas seguidas em que mais da metade dos itens foi revertida. Pare, coloque `status: AGUARDANDO_MATHEUS` e reporte, é sinal de que aquela área não aguenta refino automático.

## Quando falar com o Matheus

O filtro de `references/escalacao.md` vale inteiro. Específico deste modo:

- "Isso aqui ficaria melhor com um módulo novo / outro fluxo de produto" **não escala**, vai para `IDEIAS-DE-PRODUTO.md`.
- "Não sei se ele prefere esse comportamento" **não escala**, escolhe o padrão do mercado, coloca atrás de flag e registra.
- Escala: mudança irreversível ou em dado real, custo em dinheiro, questão de segurança ou LGPD que exige decisão dele, e o freio de segurança acima.

Ao escalar, mande **uma única mensagem** no formato de `references/escalacao.md` e mude o `ESTADO.md` para `AGUARDANDO_MATHEUS`, que é o que libera o Stop hook.

## Honestidade (inegociável)

- Nunca `[x]` sem ter rodado a verificação completa.
- Item revertido é relatado como revertido, não some da lista.
- Medida antes e depois só entra no relatório se você mediu, estimativa não vira número.
- Refatoração não é ganho de performance sem número que mostre.
- O que ficou atrás de flag ou mockado aparece explícito no relatório.

## Encerramento

Quando parar por conclusão ou por ordem dele:

1. Verificação final completa a partir de instalação limpa.
2. `.full-auto/RELATORIO-FINAL.md`: rodadas executadas, o que melhorou com números, o que foi revertido e por quê, o que está atrás de flag, backlog restante ordenado por score, e o conteúdo de `IDEIAS-DE-PRODUTO.md`.
3. `ESTADO.md` para `CONCLUIDO` ou `PAUSADO`.
4. Mensagem final curta: o que mudou, como conferir em 1 comando, o que ele precisa decidir, e como retomar (`/full-automatico-refino continuar`).