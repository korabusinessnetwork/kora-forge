# Spec: Melhorias de confiabilidade, operacao e historico

## 1. Escopo

Implementar as dez melhorias aprovadas pelo dono para proteger dados locais, recuperar fluxos interrompidos, facilitar consulta de historico e manter o Forge responsivo, preservando as decisoes arquiteturais atuais.

### Decisoes de implementacao propostas

- Backup SQLite usa a API de backup do `better-sqlite3`, inclui bancos em WAL de forma consistente, grava sob `FORGE_HOME/backups` e conserva os cinco backups automaticos mais recentes. Backup e restauracao manuais exigem confirmacao explicita.
- Runs que estavam `rodando` no boot anterior passam para `interrompida`; a migracao deve preservar registros existentes.
- O Runner nao reverte automaticamente arquivos escritos parcialmente: ADR-002 escolhe preservar o estado parcial e mostrar onde parou. Esta rodada melhora o relatorio e permite retomar apenas apos regenerar e aprovar um plano atualizado.
- Chat conserva todo o historico no SQLite; a UI pagina as mensagens. Para novas chamadas, o contexto usa as 30 mensagens mais recentes e mostra quando mensagens anteriores ficaram fora do contexto.
- Cancelamento do chat interrompe a requisicao e o stream no servidor; timeout segue o limite explicito do servico do copiloto quando aplicavel, sem cancelar silenciosamente sem aviso.
- Runs encerrados fora dos 30 mais recentes e com mais de 30 dias podem ser removidos junto com seus logs; runs ativos e os 30 runs encerrados mais recentes ficam protegidos.
- Eventos continuam append-only: a melhoria oferece exportacao JSONL dos eventos antigos, sem apagar ou atualizar a tabela `events`.
- Listas de projetos usam paginacao com tamanho inicial 50, mantendo filtros existentes.

## 2. Fora de escopo

- Sincronizar backups, conversas, logs ou eventos com servicos externos.
- Criptografar novamente o banco SQLite ou alterar o formato do cofre.
- Apagar automaticamente arquivos de projetos gerados ou executar rollback de escrita parcial.
- Resumir historico de chat usando uma chamada adicional de IA.
- Excluir eventos da tabela append-only ou alterar a politica de auditoria do ADR-007.
- Reescrever migrations antigas, mudar a whitelist do Runner ou habilitar shell.
- Alterar modelos, precos, perfis de intencao ou teto de gasto do motor de IA.
- Mudar a regra de arquivamento/restauracao de projetos.

## 3. Arquivos afetados

Provavelmente criados:

- `server/modules/backup/servico.js` e `server/modules/backup/rotas.js` - operacoes seguras de backup, restauracao e exportacao de eventos.
- `server/db/migrations/20261214_recuperacao_retencao_runs.sql` - estado `interrompida`, se necessario para manter compatibilidade do schema.
- `.github/workflows/validacao-windows.yml` - portoes automatizados em Windows.

Provavelmente modificados:

- `server/db/conexao.js`, `server/app.js` e `server/index.js` - integracao de backup e reconciliacao no boot.
- `server/modules/runner/servico.js`, `server/modules/runner/rotas.js`, `server/modules/runner/runner.test.js` - recuperacao, retomada segura, historico e politica de retencao de runs.
- `server/modules/chat/servico.js`, `server/modules/chat/rotas.js`, `server/modules/chat/chat.test.js` - paginacao, janela de contexto e cancelamento.
- `server/modules/projetos/servico.js`, `server/modules/projetos/rotas.js`, `server/modules/projetos/projetos.test.js` - paginacao do Registry.
- `shared/schemas/` e `src/services/` - contratos e acesso tipado aos novos parametros/rotas.
- `src/features/chat/`, `src/features/registry/` e `src/features/config/` - controles de historico, cancelamento, paginacao, backup e restauracao.
- `docs/07_APIS/README.md`, `docs/04_MODELAGEM/README.md`, `memory/bugs.md` e `memory/decisions.md` - contratos, invariantes e decisoes atualizados.

## 4. Criterios de aceite

### Backup e recuperacao do banco

1. Criar backup automatico antes de aplicar migrations pendentes, usando a API de backup SQLite compativel com WAL.
2. Backup automatico e manual ficam dentro de `FORGE_HOME/backups`; o nome nao contem segredo nem caminho pessoal.
3. A rotina conserva no maximo cinco backups automaticos, removendo apenas os mais antigos e nunca backups manuais.
4. Restauracao e uma acao explicita com confirmacao; o arquivo selecionado e validado antes de substituir o banco ativo.
5. Se o backup, validacao ou restauracao falhar, o banco original permanece intacto e a UI recebe erro estavel e legivel.
6. Testes provam backup/restauracao de projetos, blueprints, settings, eventos e entradas do cofre sem expor o conteudo secreto.

### Recuperacao do Runner

7. No boot, cada run que ficou em `rodando` no banco e marcado `interrompida`, com timestamp final e evento de dominio correspondente.
8. Runs concluidos nao mudam no boot; a reconciliacao e idempotente em boots consecutivos.
9. O schema e os schemas de API aceitam o estado `interrompida` sem invalidar bancos existentes.
10. A UI distingue run interrompido de falha de comando e oferece retomar somente depois de gerar e aprovar novamente o plano.
11. A retomada revalida o estado atual dos arquivos e nao executa comandos anteriores sem nova aprovacao.

### Falha parcial de materializacao e historico do Runner

12. Falha de escrita informa arquivos criados, sobrescritos e pendentes, sem tentar rollback automatico.
13. Retomar uma materializacao parcial requer plano atualizado e aprovacao explicita; conflitos surgidos desde a aprovacao sao mostrados antes de escrever.
14. Existe consulta autenticada aos logs persistidos por run, sem alterar o contrato do WebSocket ao vivo.
15. A UI do projeto lista runs recentes, estado, duracao e exit code, e abre o log daquele run.
16. A consulta de logs respeita a politica de retencao e informa claramente quando um run nao tem mais linhas armazenadas.
17. A retencao remove registros de `command_runs` somente se encerrados ha mais de 30 dias e fora dos 30 runs encerrados mais recentes; runs ativos e seus logs nunca sao removidos.

### Chat

18. Conversas e mensagens sao paginadas; carregar uma pagina adicional nao duplica nem reordena mensagens.
19. O contexto enviado ao modelo inclui as 30 mensagens mais recentes sem apagar mensagens antigas do banco.
20. A UI informa quando parte do historico nao foi enviada no contexto, permitindo ao usuario recuperar a pagina anterior.
21. O usuario pode cancelar a resposta; o cliente fecha a conexao e o servidor aborta a requisicao e a leitura do stream.
22. Desconexao do cliente cancela a operacao sem gerar resposta de sucesso; mensagens parciais e estado de erro permanecem explicitos.
23. A chamada de chat tem timeout finito e distinguivel de erro do provedor, sem registrar chave ou corpo de resposta sensivel em log.

### Retencao, exportacao e listas

24. Exportar eventos gera JSONL com schema versionado, ordenacao estavel e dados saneados, sem alterar nem apagar linhas de `events`.
25. Falha na exportacao nao perde eventos, nao bloqueia o Forge e apresenta erro legivel.
26. Lista de projetos recebe paginacao no servidor com tamanho padrao 50 e mantem busca e filtro de status atuais.
27. Navegar, pesquisar ou filtrar projetos reseta/ajusta a pagina sem mostrar resultados duplicados ou pagina vazia incorreta.

### Validacao automatizada e regressao

28. Workflow de Windows executa instalacao reproduzivel, `npm test` e `npm run build`; inclui `npm run verificar:fase1` se compatibilidade do runner de CI permitir.
29. Erros no workflow mostram o comando/etapa que falhou sem imprimir segredos ou variaveis de ambiente sensiveis.
30. `npm test` e `npm run build` passam localmente no Windows.
31. `npm run verificar:fase1` continua passando.
32. Nenhuma SQL nova interpola tabela, caminho ou texto do usuario; rotas novas validam entrada e saida com Zod e exigem token/Origin conforme a politica atual.

## 5. Edge cases conhecidos

- Backup solicitado durante escrita concorrente: a copia deve ser consistente e restauravel.
- Falha no backup previo a migration: migration nao comeca.
- Restaurar arquivo corrompido, incompleto ou de versao incompatível: recusar sem tocar no banco ativo.
- Coexistencia de WAL/SHM com restauracao: fechar conexoes, validar e reabrir de forma segura; nunca remover arquivos ativos de modo cego.
- Run antigo sem `terminado_em`: nao pode ser descartado por uma comparacao de data sem regra explicita.
- Processo externo ainda vivo apos crash do Forge: reconciliar o registro nao autoriza matar processo por PID persistido sem verificacao de identidade.
- Plano aprovado ficou velho durante a falha parcial: rejeitar e exigir novo dry-run.
- Usuario desconecta durante resposta de chat: cancelar stream, registrar estado parcial/erro e permitir tentar novamente sem duplicar a mensagem do usuario.
- Conversa com menos de 30 mensagens: enviar todo o historico disponivel.
- Conversa com imagens antigas fora da janela: nao as enviar automaticamente; deixar claro no aviso de contexto.
- Eventos com payload nulo ou historico grande: exportacao permanece JSONL valido e saneado, com escrita segura dentro de `FORGE_HOME`.
- Nenhum projeto ou run: listas paginadas exibem estado vazio e metadados de pagina consistentes.
- Exatamente 30 runs encerrados recentes e um run ativo: proteger os 30 encerrados e o ativo.
- Windows sem permissao para criar workflow local ou dependencias nativas: falha explicita no portao, sem sucesso falso.

## 6. Definicao de "aprovado sem ressalvas"

Todos os 32 criterios marcados como sim, com backups validos e restauraveis, nenhum dado protegido apagado, recovery do Runner idempotente, chat cancelavel, paginacao estavel, portoes Windows aprovados e sem regressao nos fluxos ou violacao de ADR/seguranca.
