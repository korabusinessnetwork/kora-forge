# 07, APIs

Duas coisas diferentes vivem aqui:

1. **A API local do Forge**, contrato entre o front e o backend local.
2. **O catálogo de modelos de API externa**, que o Forge sabe conectar em projetos.

---

# Parte 1, API local

Base: `http://127.0.0.1:7337/api`. Bind exclusivo em `127.0.0.1` (restrição S-01).

## Autenticação local

Toda rota sob `/api` exige `X-Forge-Token`, gerado a cada boot (32 bytes aleatórios em hex)
em `~/.kora-forge/session.key` e entregue ao front pelo **fragmento** da URL impressa no
terminal (`#token=…`). Fragmento nunca chega ao servidor, então o token não entra em log de
acesso. O front guarda o token em `sessionStorage` e remove o fragmento da URL.

A guarda roda antes de qualquer parser, nesta ordem:

1. `Host` precisa ser `127.0.0.1:<porta>` ou `localhost:<porta>`. Fecha DNS rebinding.
2. `X-Forge-Token` precisa ser igual ao token de sessão, comparado em tempo constante.
3. `Origin`, quando presente, precisa estar na allowlist (`http://127.0.0.1` e `http://localhost`,
   nas portas da API e do dev server). Em método mutante (POST, PATCH, PUT, DELETE) o header é
   obrigatório. `Origin: null` é recusado.

Qualquer falha responde `401 FORGE_UNAUTHORIZED` com a mesma mensagem, sem dizer qual
checagem falhou. Não existe CORS: nenhuma resposta traz `Access-Control-Allow-Origin`. Isso
existe para impedir que um site aberto no browser converse com o Forge (S-02).

## Envelope

```json
{ "data": {}, "error": null, "meta": { "requestId": "…", "duracaoMs": 12 } }
```

Erro:

```json
{ "data": null,
  "error": { "codigo": "FORGE_PATH_FORBIDDEN", "mensagem": "Caminho fora do workspace.", "detalhe": {} },
  "meta": {} }
```

Toda entrada e toda saída validadas por Zod. Dado fora do contrato é rejeitado
explicitamente, nunca silenciosamente ajustado. Em `FORGE_VALIDATION`, `detalhe.issues` lista
`{ caminho, mensagem }` por campo, e o front mostra cada mensagem junto do campo. Toda rota
declara o schema de saída; resposta fora dele vira `500 FORGE_INTERNAL` e nunca chega ao
cliente. Os schemas vivem em `shared/schemas/` e são os mesmos no servidor e no front.
As exceções de transporte são o stream SSE do chat e o download autenticado de eventos JSONL;
ambos validam a entrada antes de transmitir e não registram conteúdo sensível.

## Limites de corpo e anexos

`POST /chat/conversas/:id/mensagens` aceita corpos de até **7 MiB**, incluindo o JSON e seus
anexos; as demais rotas mantêm o limite padrão. Cada imagem é limitada a **1.000.000 caracteres**
na data URL, com no máximo seis imagens por mensagem. O limite total do corpo também se aplica à
soma dos anexos e do texto.

## Rotas

| Método | Rota | O que faz |
|---|---|---|
| GET | `/health` | versão, workspace configurado, estado do cofre, copiloto ligado |
| GET | `/presets` | resumos dos presets ativos, ordenados por nome: id, nome, descrição, categoria, ícone, versão, origem, etapas |
| GET | `/presets/:id` | preset completo |
| POST | `/presets` | cria ou importa preset custom, validado por schema |
| GET | `/projects` | lista sem arquivados por padrão, da alteração mais recente para a mais antiga. `?status=` filtra por um status (inclusive `arquivado`), `?busca=` filtra por nome ou slug |
| GET | `/projects/paginados` | Registry paginado de 50 projetos por página; aceita `?pagina=`, `?status=` e `?busca=` e devolve `{ projetos, pagina, totalPaginas, total }`. Página fora do intervalo é ajustada para a última existente |
| GET | `/projects/cursor` | Seletor de projetos do Chat: leva de 50 projetos não arquivados por cursor keyset, do mais novo para o mais antigo por `(criado_em, id)`, campos que nunca mudam. Aceita `?apos=` (o `proximoCursor` anterior, formato `criado_em~id`) e devolve `{ projetos, proximoCursor }`, com `proximoCursor: null` na última leva. Editar ou arquivar um projeto entre duas cargas não pula nem repete os demais |
| POST | `/projects` | `{ nome, presetId }`. Cria o projeto em rascunho, slug derivado do nome, e o blueprint v1 na primeira etapa do preset. Responde 201 com `{ projeto, blueprint }` |
| GET | `/projects/:id` | projeto mais blueprint ativo |
| PATCH | `/projects/:id` | `{ nome?, arquivado? }`. Renomear mantém o slug. `arquivado: false` restaura como `materializado` se há pasta em disco, senão `rascunho` |
| POST | `/projects/:id/blueprint` | recebe o blueprint completo. O preset precisa bater com o do projeto e o projeto não pode estar arquivado. Cria a versão n+1 ativa e atualiza `etapa_atual` |
| GET | `/projects/:id/blueprint/versoes` | `[{ versao, ativo, criadoEm }]`, da mais nova para a mais antiga |
| GET | `/projects/:id/regras` | hits gravados, sem reavaliar |
| POST | `/projects/:id/regras/avaliar` | reavalia tudo e devolve `{ hits, bloqueios, podeMaterializar }` |
| PATCH | `/projects/:id/regras/:hitId` | `{ estado, justificativa? }`. `dispensado` exige justificativa de 10 caracteres e regra dispensável |
| GET | `/projects/:id/design` | `{ design }` com o documento ativo, ou `{ design: null }` quando o projeto usa o padrão Kora. Ausência é estado normal, **não** 404 |
| POST | `/projects/:id/design` | salva o documento do Studio. Cria a versão n+1 e a anterior fica no histórico. Corpo idêntico ao ativo **não** versiona de novo |
| DELETE | `/projects/:id/design` | remove todas as versões de design do projeto, retornando ao padrão Kora |
| GET | `/projects/:id/design/versoes` | `[{ versao, ativo, criadoEm }]`, da mais nova para a mais antiga |
| POST | `/projects/:id/plano` | **dry-run**. Devolve `{ hashBlueprint, raiz, arquivos, comandos, pendencias, totais }` e não escreve nada. Recusa com `FORGE_PLAN_BLOQUEADO` se houver bloqueio aberto, e com `FORGE_VALIDATION` em `workspace` se a pasta raiz não estiver configurada |
| POST | `/projects/:id/materializar` | recebe **só** `{ hashBlueprint }`. O servidor regera o plano, com o documento de design ativo e o estado atual dos arquivos, antes e depois de checar requisitos; só executa se o hash continuar igual, senão `FORGE_PLAN_STALE`. Checa requisitos antes de escrever qualquer byte; se a escrita falhar, `FORGE_RUN_FAILED` inclui `alvoEmFalha`, `criados`, `sobrescritos`, `pulados` e `pendentes`, sem rollback |
| GET | `/projects/:id/materializar` | estado da materialização em andamento, ou `null` |
| POST | `/projects/:id/materializar/decidir` | `{ acao }` ∈ {repetir, pular, abortar}. Só vale quando a materialização está parada em falha |
| GET | `/projects/:id/runs` | histórico dos 30 runs mais recentes e total do projeto; inclui `interrompida` quando o processo anterior caiu |
| GET | `/projects/:id/runs/:runId/logs?limite=50&deslocamento=0` | página autenticada dos logs persistidos do run; informa quando não há linhas armazenadas |
| WS | `/ws/runs/:runId` | log ao vivo. Envia o histórico já gravado ao conectar. O browser não permite header customizado no handshake, então o token vai no subprotocolo (`forge-token, <token>`), e a mesma guarda das rotas se aplica |
| POST | `/runs/:runId/parar` | encerra processo em execução |
| GET | `/api-templates` | catálogo de modelos de integração |
| GET | `/connections` | conexões, **sem segredo** |
| POST | `/connections` | cria conexão, o segredo vai direto para o cofre |
| POST | `/connections/:id/testar` | testa e atualiza o status |
| DELETE | `/connections/:id` | remove conexão e o segredo |
| POST | `/vault/criar` | `{ senha }` cria o cofre (mínimo 8 caracteres) e já o deixa destrancado. Responde `{ estado }` |
| POST | `/vault/destrancar` | `{ senha }` destranca o cofre com a senha mestre. Responde `{ estado }` |
| POST | `/vault/trancar` | tranca o cofre e descarta a chave da memória. Responde `{ estado }` |
| POST | `/copilot/sugerir` | `{ etapa, entrada, projetoId? }`. Sugestão do copiloto com IA Grátis (ADR-013): `{ etapa, versao, origem: copiloto\|fallback, motivo, saida }`. `403 FORGE_COPILOT_DISABLED` se desligado. Motor desligado ou saída inválida devolvem o fallback determinístico |
| GET/PATCH | `/copilot/config` | `{ ligado, provedor: 'ia-gratis' }`. Desligado por padrão |
| GET | `/ia/motor` | estado do motor de IA (`sem-runtime`, `parado`, `cofre-trancado`, `sem-chaves`, `iniciando`, `ligado`, `erro`), `pendente` quando há chaves novas |
| POST | `/ia/motor/iniciar` · `/ia/motor/parar` | sobe ou derruba o motor (capacidade própria, ADR-010). As chaves saem do cofre só para o ambiente do processo |
| GET | `/ia/provedores` | catálogo de provedores com link, dica, formato e as chaves por alias e status, **nunca o valor**. Inclui Claude API para guardar a chave no cofre, sem habilitar geração |
| POST | `/ia/chaves/colar` | `{ texto, provedor? }`. Extrai uma ou várias chaves, reconhece o provedor pelo formato e guarda no cofre. Responde `{ adicionadas, repetidas, desconhecidas }` |
| POST | `/ia/chaves/:id/testar` · DELETE `/ia/chaves/:id` | testa a chave no provedor, somente após clique explícito, e grava o status; remove a chave e o segredo. Para Claude, o teste lista modelos e não envia prompts; a chave não é encaminhada ao motor |
| GET | `/ia/ranking` | ranking ilustrativo de prioridade das chaves do motor gratuito, com uso no plano de filas e cota esgotada; Claude não aparece |
| GET | `/ia/relatorio` · POST `/ia/relatorio/gerar` | logs agregados (chamadas por provedor, ações por projeto) e o texto do relatório; gerar roda `motor-ia/relatorio.py` |
| GET | `/ia/memoria` · POST `/ia/memoria/sincronizar` | estado do vault Obsidian dedicado, quantidade em fila e última sincronização; sincronização manual não bloqueia o Forge se o vault estiver indisponível |
| GET | `/chat/modelos` · GET/POST `/chat/conversas` · GET `/chat/conversas/pagina?limite=30&antes=&projeto=&busca=` · GET/DELETE `/chat/conversas/:id` | conversas paginadas e mensagens paginadas por UUID em `?antes=`; `?busca=` filtra pelo título e pode ser combinado com projeto e cursor; mensagens antigas permanecem no SQLite |
| POST | `/chat/conversas/:id/mensagens` | `{ conteudo, modelo, imagens?, mensagemId? }`. Até seis imagens, cada data URL com no máximo 1.000.000 caracteres; contexto limitado às 30 mensagens mais recentes; stream cancelável, timeout de 60 s e eventos `{ delta }`, `{ raciocinio }`, `{ fim }` ou `{ erro }` |
| GET/POST | `/backups` | lista backups locais (até cinco automáticos, sem limite para manuais) e cria backup manual mediante `{ confirmado: true }`. Na inicialização, cria um automático se não houver um recente nas últimas 24 horas; também mantém o backup pré-migração obrigatório |
| POST | `/backups/restauracao/preparar` · `/backups/restauracao/confirmar` | valida e prepara uma restauração; a confirmação explícita cria primeiro um backup automático do banco atual e agenda a aplicação no próximo boot, com reinício quando há supervisor |
| POST | `/backups/eventos/exportar` · GET `/backups/eventos/:nome` | exporta eventos saneados em JSONL versionado e oferece o arquivo como download autenticado; os eventos originais não são alterados |
| POST | `/projects/:id/ia-codigo` | abre o OpenCode na pasta do projeto, numa janela própria (capacidade própria, ADR-010). Ao fechar, roda o aprendiz e o relatório |
| GET | `/autoforge` | `{ rodadas, lotes, atualizacaoPendente }`; rodadas e lotes mais recentes primeiro. A rodada ativa inclui `atividadeEstado`, `atividadeErro` e `subagentes[]` observados pelo fluxo local do OpenCode. Os lotes mantêm até 10 propostas com status, evidências e vínculo à rodada atual |
| GET | `/autoforge/ciclo` | `{ status: "bloqueado", motivoCodigo: "FORGE_CICLO_INDISPONIVEL", controles[], historico[] }`. `controles` lista os controles obrigatórios (critério 15) e se cada um está comprovado; `historico` traz até 100 tentativas com falha ou interrompidas (ideia, tentativa, etapa, código, resumo saneado, `logRef`). Não representa um ciclo iniciado |
| POST | `/autoforge/ciclo/iniciar` | Body `{}`; enquanto qualquer controle estiver pendente retorna `409 FORGE_CICLO_INDISPONIVEL` com `detalhe.pendentes`, sem criar ciclo nem processo. Com todos os controles, o motor ainda recusa com `FORGE_CICLO_ATIVO` (outro ciclo, rodada ou lote ativo), `FORGE_CICLO_LIMPEZA_PENDENTE` (o último ciclo parou sem remover o trabalho temporário) e `FORGE_CICLO_SEM_PROVEDOR_GRATUITO`. Em sucesso (ainda inalcançável) responde `{ cicloId, branch }` (`cicloIniciadoAutoForgeSchema`) |
| POST | `/autoforge/ciclo/parar` | Body `{}`; idempotente. Sem ciclo em execução devolve o estado atual |
| POST | `/autoforge/lotes` | body `{}`; gera de forma assíncrona dez propostas distintas em worktree destacada e com permissões de análise somente leitura; edição, shell, `webfetch`, acesso a diretórios externos e subagentes ficam bloqueados. Não implementa nem mescla. Retorna `202` e o lote em `gerando`; respostas fora do contrato ou evidências que não apontem para arquivos do repositório deixam o lote em `falhou`, sem propostas parciais |
| POST | `/autoforge/lotes/:loteId/propostas/:propostaId/aprovar` | body `{}`; aprova somente a proposta para habilitar execução, não inicia a rodada nem aprova seu merge |
| POST | `/autoforge/lotes/:loteId/propostas/:propostaId/descartar` | body `{}`; descarta a proposta individualmente |
| POST | `/autoforge/lotes/:loteId/propostas/:propostaId/executar` | body `{}`; cria uma rodada isolada para uma proposta aprovada e retorna `202` com `{ proposta, rodada }`. Recusa com conflito se outra rodada estiver trabalhando ou aguardando revisão |
| POST | `/autoforge/rodadas` | body `{ modo?: "melhoria" \| "audit", pedido?: string \| null }`; cria uma worktree `autoforge/<id>` e dispara a IA nela. Pedido tem até 2000 caracteres; modo padrão `melhoria`. Recusa se já existe rodada em andamento. Responde a rodada em `trabalhando` |
| GET | `/autoforge/rodadas/:id/log` | log da rodada em texto legível: o que a IA pensou, cada ferramenta usada, os testes e o build (cortado no começo quando passa do limite) |
| POST | `/autoforge/rodadas/:id/aprovar` | só em `revisao` com testes e build verdes; mescla na `main` e marca atualização pendente quando houve diff |
| POST | `/autoforge/rodadas/:id/descartar` | remove worktree e branch da rodada |
| POST | `/autoforge/atualizar` | body `{}`; agenda encerramento coordenado e reinício pelo supervisor de `npm run forge`, somente se houver mudança aprovada |
| GET | `/ideas` / POST `/ideas` | gaveta de ideias |
| GET | `/events` | log de eventos, com filtro |
| GET/PATCH | `/settings` | workspace, tema, teto do copiloto |
| GET | `/eficiencia/catalogo` | catálogo versionado de modelos e preços (`shared/eficiencia/catalogo-modelos.json`) |
| GET | `/eficiencia/recomendacao?intencao=&etapa=` | modelo, esforço, cache e custo típico por etapa do copiloto para a intenção (`site`, `aplicacao`, `local`, `api`, `automacao`). Sem `etapa`, todas |
| GET | `/eficiencia/painel?intencao=&periodo=` | gasto contra o teto, ranking dos modelos por sucesso por dólar e custo por etapa (`periodo` ∈ `mes`, `30d`, `tudo`) |
| GET | `/eficiencia/gastos-especulativos?periodo=` | projeção hipotética Claude pelos tokens observados em todo o histórico do proxy local, sem atribuição por projeto, cache ou descontos (`periodo` ∈ `mes`, `30d`, `tudo`) |
| POST | `/eficiencia/chamadas` | registra uma chamada do copiloto em `copilot_calls`. O custo é calculado no servidor pelo catálogo, nunca aceito do cliente |
| GET | `/modelos` | catálogo de modelos e papéis (Fase 6) |
| GET/POST | `/builds` | builds em andamento em todos os projetos; despachar um build a partir de plano aprovado (Fase 6) |
| GET | `/builds/:id` | build com itens, progresso, estimativa e ciclos (Fase 6) |
| PATCH | `/builds/:id/itens/:itemId` | marcar item como feito, bloqueado ou pendente (Fase 6) |
| GET | `/builds/:id/ciclos` | ciclo de aprendizado: rodadas de review, achados, correções (Fase 6) |
| GET | `/relatorios/resumo` | agregado do painel: por projeto e por modelo (Fase 6) |
| WS | `/ws/builds` | atualização ao vivo do painel (Fase 6) |

Matriz de eventos e evidências de teste da memória operacional: [matriz-cobertura-memoria.md](./matriz-cobertura-memoria.md).

`GET /ia/memoria` e `POST /ia/memoria/sincronizar` retornam `{ estado, vaultNome, vaultPath,
vaultUri, pendentes, ultimaSincronizacao, detalhe }`. `estado` é `sincronizado`, `pendente`,
`nao-configurado` ou `erro`. O caminho é local; `vaultUri` usa o protocolo `obsidian://` e a UI
também informa como abrir a pasta manualmente.

## Documento de design, `/api/projects/:id/design`

Contrato do Studio (**ADR-009**). Dado declarativo versionado, nunca código.

**Corpo do `POST`**, e também o `payload` que volta no `GET`:

| Campo | Tipo | O que é |
|---|---|---|
| `catalogo.versao` | inteiro ≥ 1 | versão do catálogo de componentes que criou o documento. Maior que a deste Forge é recusa com as duas versões na mensagem |
| `tokens.cor` | 9 cores | `fundo`, `superficie`, `borda`, `texto`, `textoSecundario`, `acento`, `sucesso`, `aviso`, `perigo` |
| `tokens.corEscuro` | 5 cores | o que o bloco `prefers-color-scheme: dark` do `tokens.css` sobrescreve |
| `tokens.fonte` | `ui`, `mono` | famílias tipográficas |
| `tokens.texto` / `tokens.altura` | `xs`…`xl` | escala tipográfica e a entrelinha de cada degrau |
| `tokens.espaco` | lista de 8 | a posição **é** o número do token: `espaco[0]` é `--espaco-1` |
| `tokens.raio` | `sm`, `md`, `lg` | raios de canto |
| `tokens.sombra` | lista de 2 | `sombra[0]` é `--sombra-1` |
| `tokens.motion` | `rapido`, `base` | durações |
| `paginas[]` | lista | `{ id, nome, rota, regioes }` |
| `paginas[].regioes[]` | árvore | nó `{ id, tipo, props, filhos }`, e `filhos` são nós iguais |

**Resposta**: `{ design }`, com `{ versao, ativo, criadoEm, payload, pendencias }`, ou
`design: null`. `pendencias` nomeia o que o catálogo deste Forge não conhece mais, e é sempre
lista, nunca `null`. Detalhe na seção do catálogo, abaixo.

**O que o contrato recusa, e por quê**

- **Campo a mais, em qualquer nível.** O erro nomeia o caminho completo, `paginas.0.regioes.0.x`.
- **Coordenada.** Não existe `x`, `y`, `largura` nem `topo`: posição é a ordem do array (ADR-009).
- **Campo de ordenação.** Nada de `ordem` ou `paiId`. Duas fontes de verdade dessincronizam.
- **Árvore fundo demais.** Máximo de 6 níveis, com mensagem legível em vez de estouro de pilha.
- **`id` repetido** em qualquer lugar do documento, e **rota repetida** entre páginas.
- **Rota fora do formato.** `/`, `/painel` e `/painel/config` valem; `painel`, `/Painel` e `/painel/` não.
- **Valor de token em branco**, que sairia como CSS quebrado no projeto gerado.
- **Tipo, prop ou aninhamento fora do catálogo**, com o caminho do nó. Ver `GET /api/catalog`.

**Todo campo tem default**, então `POST` com `{}` é válido e devolve o padrão Kora inteiro: o
Studio salva enquanto a pessoa desenha, e documento pela metade não pode ser erro.

**O documento entra no hash do plano.** Redesenhar invalida plano já aprovado, e materializar com
o hash velho responde `FORGE_PLAN_STALE` sem escrever byte nenhum. Projeto **sem** documento gera
exatamente o mesmo hash de antes da Fase 2: a chave só entra no insumo quando existe documento.

## Catálogo de regiões e componentes, `GET /api/catalog`

O vocabulário do Studio. Leitura pura, sem parâmetro: é o mesmo catálogo para todo projeto, e quem
guarda a versão usada é o documento de design. Contrato em
`docs/03_REGRAS_DE_NEGOCIO/catalogo.md`.

**Resposta**: `{ versao, itens }`.

| Campo do item | Tipo | O que é |
|---|---|---|
| `id` | slug | igual ao nome da pasta em `catalogo/` |
| `versao` | inteiro ≥ 1 | versão do item |
| `papel` | `regiao` ou `componente` | região só entra no topo da página, componente nunca |
| `nome` | texto | como aparece na paleta |
| `descricao` | texto | o que o item é |
| `microtexto` | texto | o que ele afeta no resultado |
| `props[]` | lista | `{ id, tipo, rotulo, microtexto, padrao, obrigatoria, opcoes? }` |
| `aceita[]` | lista de slugs | ids que podem ser filhos. Vazia é folha |

**O fragmento não sai por aqui.** O JSX que gera o código de cada item fica no servidor: a paleta
precisa de nome, microtexto, props e o que o item aceita, e mandar o código para o front seria
superfície a mais sem uso nenhum.

**O documento de design é conferido contra este catálogo.** No `POST /projects/:id/design`, tipo
inexistente, prop não declarada, valor fora do tipo, obrigatória ausente e aninhamento não aceito
viram `FORGE_VALIDATION` com `caminho` no nó
(`paginas.0.regioes.1.filhos.0.props.variante`), nunca no documento inteiro. Prop opcional ausente
não é erro: vale o padrão do catálogo.

**Item que saiu do catálogo não corrompe documento antigo.** No `GET /projects/:id/design` o
desenho volta inteiro e o que falta vem em `pendencias`, cada uma com `{ no, tipo, pagina,
catalogoDoDocumento, catalogoDoForge }`. Sempre lista, nunca `null`. Nada é reescrito nem apagado:
recusa na escrita, pendência na leitura (**ADR-009**, decisão 4).

## Log ao vivo, `/api/ws/runs/:runId`

Canal do `PainelLog`. Único WebSocket da Fase 1.

**Handshake.** O browser não permite header customizado no handshake, e query string entraria em
log de acesso (docs/11, C2), então o token vai no **subprotocolo**:

```js
new WebSocket('ws://127.0.0.1:5173/api/ws/runs/<runId>', ['forge-token', '<token>'])
```

O servidor ecoa `forge-token` como protocolo negociado. A guarda das rotas roda antes do upgrade,
na mesma ordem de sempre: Host, token, `Origin`.

**Ao conectar**, o servidor entrega o histórico já gravado do run, na ordem, antes de qualquer
evento novo. Quem abre a tela no meio da execução não perde nada; quem reconecta recebe tudo de
novo e por isso o cliente **substitui** a lista, nunca concatena.

**Eventos.** União discriminada por `tipo`, validada pelo `eventoLogSchema` em
`shared/schemas/materializacao.js` nas duas pontas. Objeto estrito: campo a mais é evento
inválido, e o front descarta contando, sem derrubar o painel.

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | `'linha'` | uma linha de saída do processo |
| `stream` | `'stdout'` \| `'stderr'` | diferenciados no painel por DOM e por rótulo textual, nunca só por cor |
| `linha` | string | já quebrada por linha, sem a quebra no fim. Pode ser vazia, e a linha vazia continua valendo uma linha. É **dado, nunca instrução** (P-05), e pode conter sequência de escape de terminal |
| `ts` | string | ISO 8601 do instante em que a linha foi lida |

| Campo | Tipo | Notas |
|---|---|---|
| `tipo` | `'fim'` | o run terminou; nenhum evento vem depois |
| `estado` | `sucesso` \| `falha` \| `timeout` \| `cancelado` | mesmo vocabulário do estado do comando |
| `exitCode` | number \| null | `null` quando o processo nem chegou a nascer |
| `erro` | string \| null | frase legível, já traduzida de ENOENT, EACCES e EINVAL |

**Em desenvolvimento** o front fala com `5173` e o proxy do Vite repassa. O `/api` precisa de
`ws: true` em `vite.config.js`, senão o upgrade não é repassado e o log fica mudo **só** no
`npm run forge`, com todo o resto funcionando.

## Códigos de erro estáveis

| Código | Significado |
|---|---|
| `FORGE_UNAUTHORIZED` | token ausente, inválido, ou Origin não permitida |
| `FORGE_VALIDATION` | entrada fora do schema |
| `FORGE_PATH_FORBIDDEN` | caminho fora do workspace ou com traversal |
| `FORGE_CMD_NOT_ALLOWED` | comando fora da whitelist |
| `FORGE_TOOL_MISSING` | ferramenta exigida não está instalada. `detalhe.ferramentas` lista cada uma com a versão encontrada |
| `FORGE_PLAN_STALE` | blueprint, design, preset ou arquivos do projeto mudaram depois do dry-run; refazer e aprovar o plano |
| `FORGE_CONFLICT` | arquivo existente e conflito não resolvido |
| `FORGE_VAULT_LOCKED` | cofre trancado, ou ainda não criado |
| `FORGE_VAULT_SENHA` | senha mestre incorreta, ou cofre corrompido. Nunca diz qual dos dois |
| `FORGE_VAULT_EXISTE` | tentou criar um cofre que já existe |
| `FORGE_IA_INDISPONIVEL` | o motor de IA está desligado (chat e IA de código) |
| `FORGE_COPILOT_DISABLED` | copiloto desligado ou sem chave |
| `FORGE_BUDGET_EXCEEDED` | teto de custo do copiloto atingido |
| `FORGE_RUN_FAILED` | comando terminou com exit code diferente de zero |
| `FORGE_NOT_FOUND` | rota inexistente sob `/api` |
| `FORGE_INTERNAL` | erro inesperado ou saída de rota fora do contrato. O corpo nunca traz detalhe interno |
| `FORGE_CONFIG` | configuração inválida no boot (`.env.local` ou variáveis `FORGE_*`) |
| `FORGE_PLAN_BLOQUEADO` | há bloqueio aberto no motor de regras. `detalhe.bloqueios` lista regra e título |
| `FORGE_TEMPLATE_INCOMPLETO` | um template usa um placeholder que o mapa de valores não conhece. É bug de catálogo, não do usuário |
| `FORGE_PORT_IN_USE` | porta da API local ocupada no boot |
| `FORGE_OFFLINE` | só no cliente: a API local não respondeu |
| `FORGE_CONTRACT` | só no cliente: resposta fora do envelope ou do schema esperado |

`FORGE_PLAN_STALE` existe para garantir que o que foi aprovado no dry-run é exatamente o
que será executado. O hash cobre blueprint, design, preset, raiz e estado dos arquivos. Como
a checagem de requisitos é assíncrona, o servidor regenera o plano depois dela e recusa qualquer
diferença antes da primeira escrita.

---

# Parte 2, modelos de API externa

Cada modelo é um dado que ensina o Forge a integrar um serviço em um projeto gerado.

```json
{
  "id": "supabase",
  "provider": "Supabase",
  "versao": 1,
  "variaveis": [
    { "nome": "VITE_SUPABASE_URL", "publica": true },
    { "nome": "VITE_SUPABASE_ANON_KEY", "publica": true },
    { "nome": "SUPABASE_SERVICE_ROLE_KEY", "publica": false, "proibida_no_front": true }
  ],
  "template_cliente": "servicos/supabase-client",
  "teste_conexao": { "tipo": "http", "metodo": "GET", "caminho": "/rest/v1/", "espera": [200, 401] },
  "docs": "docs/07_APIS/supabase.md",
  "regras": ["seg-rls-obrigatorio", "seg-service-role-no-front"]
}
```

## Catálogo inicial

| Modelo | Fase | Observação |
|---|---|---|
| Supabase | 1 | dispara as regras de RLS e de `service_role` |
| Anthropic | 3 | template para projetos gerados; a chave da galeria do Forge não ativa geração Claude |
| Stripe | 3 | dispara a regra de pagamento, exige Edge Function |
| Mercado Pago | 3 | mesma regra de pagamento |
| WhatsApp Cloud API | 3 | webhook exige endpoint público, gera aviso |
| Resend ou SMTP | 3 | envio de e-mail |
| Google Drive | 5 | |
| Notion | 5 | |

## Regras do catálogo

1. Variável marcada `proibida_no_front` nunca entra em arquivo com prefixo `VITE_`, e a tentativa vira bloqueio.
2. Todo modelo tem teste de conexão. Sem teste, não entra no catálogo.
3. O projeto gerado recebe `.env.example` com nomes e instruções, jamais valores.
4. O cliente do serviço nasce na camada de serviços do projeto, nunca dentro de componente.
