# Matriz de cobertura da memória operacional

Cada operação mutante autenticada também produz `forge.acao` pelo hook de resposta em
`server/app.js`. O evento registra rota, código HTTP, duração e código estável de erro, sem corpo.
Os testes de sucesso e falha dessa captura transversal estão em
`server/modules/motorIa/rotas.test.js`:

- sucesso: `expõe o estado da memória local sem bloquear quando não há vault configurado`;
- falha: `colar com o cofre trancado devolve FORGE_VAULT_LOCKED`;
- tentativa não autorizada: `não registra mutações recusadas pela autenticação local`.

| Área | Evento(s) de domínio | Evidência de sucesso | Evidência de falha |
|---|---|---|---|
| Configurações | `settings.atualizadas` | `server/modules/settings/settings.test.js` — `PATCH válido persiste em JSON com atualizado_em ISO, reflete no health e emite evento` | `server/modules/settings/settings.test.js` — validações inválidas do PATCH; resultado HTTP fica coberto por `forge.acao` |
| Presets | Referência do preset em `projeto.criado`; presets carregados são somente leitura | `server/modules/projetos/projetos.test.js` — `cria projeto em rascunho com slug, preset, primeira etapa e blueprint v1 ativo` | `server/modules/projetos/projetos.test.js` — `presetId inexistente responde 400 em presetId, chave desconhecida responde 400` |
| Projetos e blueprints | `projeto.criado`, `projeto.renomeado`, `projeto.arquivado`, `projeto.restaurado`, `blueprint.salvo` | `server/modules/projetos/projetos.test.js` — criação, renomeação, arquivamento e salvamento de blueprint | `server/modules/projetos/projetos.test.js` — payload e etapas inválidas; resultado HTTP fica coberto por `forge.acao` |
| Materialização e runner | `projeto.materializado`, `comando.executado`, `comando.falhou` | `server/modules/runner/runner.test.js` — `roda em ordem, grava run e log, emite eventos e conclui` | `server/modules/runner/runner.test.js` — `falha para a fila, registra e espera decisão humana` |
| Design | `design.salvo` | `server/modules/design/design.test.js` — `emite design.salvo com a versão, e não emite quando nada mudou` | `server/modules/design/design.test.js` — `corpo fora do contrato responde 400 FORGE_VALIDATION com o caminho do campo` |
| Regras | `regra.disparou`, `regra.dispensada` | `server/modules/regras/regras.test.js` — disparo e dispensa com justificativa | `server/modules/regras/regras.test.js` — projeto inexistente, estado inválido e regra não dispensável |
| Ideias | `ideia.registrada`, `ideia.descartada` | `server/modules/ideias/servico.test.js` — `emite ideia.registrada` e `descarta e emite ideia.descartada` | `server/modules/ideias/servico.test.js` — ideia inexistente e estado fora do enum |
| Cofre | `cofre.criado`, `cofre.trancado`, `cofre.destrancado` | `server/modules/cofre/servico.test.js` — `registra cofre.criado, cofre.trancado e cofre.destrancado sem payload sensível` | `server/modules/cofre/servico.test.js` — senha errada e cofre trancado; rota mutante também gera `forge.acao` |
| Conexões de API | `ia.chaves_adicionadas`, `ia.chave_testada`, `ia.chave_removida` | `server/modules/motorIa/rotas.test.js` — testes de conexão Groq e Anthropic | `server/modules/motorIa/rotas.test.js` — `nenhuma resposta de IA contém a chave colada`, incluindo erro de autenticação |
| Chat | `chat.conversa_criada`; `forge.acao` para envio de mensagem | `server/modules/chat/chat.test.js` — criação e resposta em streaming | `server/modules/chat/chat.test.js` — `erro do proxy vira evento de erro e fica salvo na mensagem` |
| Copiloto e eficiência | `copiloto.ligado`, `copiloto.desligado`, `copiloto.chamada.registrada` | `server/modules/copiloto/copiloto.test.js` e `server/modules/eficiencia/eficiencia.test.js` — chamada validada e registrada | `server/modules/copiloto/copiloto.test.js` — erro de rede; `server/modules/eficiencia/eficiencia.test.js` — validação e falha de persistência do evento |
| IA de código | `agente.aberto`, `agente.aprendizado_registrado`; `forge.acao` para falhas da rota | `server/modules/agenteCodigo/agente.test.js` — `abre o OpenCode na pasta do projeto, sem shell, numa janela própria, com a chave só no ambiente` | `server/modules/agenteCodigo/agente.test.js` — motor desligado, ferramenta ausente e projeto não materializado |
| AutoForge | `autoforge.iniciado`, `autoforge.falhou`, `autoforge.concluido`, `autoforge.aprovado`, `autoforge.descartado`, `autoforge.lote.iniciado/gerado/falhou`, `autoforge.sugestao.aprovada/descartada/iniciada/falhou/concluida` | `server/modules/autoforge/servico.test.js` — criação/revisão de lote, execução serial, aprovação de merge e eventos; `server/modules/autoforge/servico.test.js` — `gera e persiste dez propostas fundamentadas sem criar uma rodada` e `exige aprovação da proposta e aprovação do merge antes de concluir ou iniciar a próxima` | `server/modules/autoforge/servico.test.js` — falha de testes/build, diff não verificável, falha da IA e `recusa caminho de evidência fora do worktree sem persistir propostas parciais` |
| Sincronização Obsidian | `obsidian.sincronizacao_falhou`, `obsidian.sincronizacao_recuperada` | `server/modules/memoriaObsidiana/servico.test.js` — exportação idempotente, recuperação da fila e importação idempotente de chamadas/rodadas/comandos legados | `server/modules/memoriaObsidiana/servico.test.js` — gravação negada, vault indisponível e arquivo parcial |

Operações sem transição de domínio não inventam eventos específicos: a resposta mutante autenticada
fica coberta pelo evento transversal `forge.acao`. Dados de chat, argumentos de ferramentas e corpos
de erro não são copiados para a memória.
