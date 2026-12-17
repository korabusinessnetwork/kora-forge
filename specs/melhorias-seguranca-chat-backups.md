# Spec: Melhorias de segurança, Chat e recuperação

## 1. Escopo

Fechar as lacunas verificadas de validação de caminhos e concorrência do Runner, alinhar os limites de imagem do Chat, paginar o seletor de projetos, permitir busca por título nas conversas, reduzir consultas repetidas no Registry, testar as versões Node suportadas e ampliar a recuperação por backups periódicos e ponto de restauração antes de restaurar.

### Decisões de implementação

- A rota `POST /chat/conversas/:id/mensagens` terá limite de corpo de 7 MiB; os limites das demais rotas permanecem inalterados. Cada imagem será comprimida no navegador para no máximo 1.000.000 caracteres de data URL e o schema rejeitará valores acima desse limite.
- O seletor de projetos do Chat carregará páginas incrementais de 50 itens, sem buscar a listagem completa no primeiro carregamento.
- A busca de conversas será por título, respeitando o projeto selecionado e a paginação atual.
- O Registry aguardará 300 ms após a última tecla antes de atualizar a busca e consultar a API.
- O CI Windows cobrirá Node 22.22 e Node 24.15. (Revisto em 2026-12-17: a matriz original 20.19/22.12 era incompatível com as dependências travadas; o dono escolheu subir o mínimo, ver `memory/decisions.md`.)
- Na inicialização, criar um backup automático se não houver um nos últimos 24 horas; manter no máximo cinco backups automáticos. Backup pré-migração continua obrigatório.
- Antes de confirmar uma restauração, criar um backup automático do banco atual. Se essa cópia falhar, não deixar restauração pendente nem reiniciar o Forge.
- A exportação de eventos permanece metadata-only: valores string continuam excluídos para proteger dados sensíveis.

## 2. Fora de escopo

- Mudar a política de privacidade da exportação JSONL ou incluir strings arbitrárias em payloads.
- Sincronizar ou enviar backups, imagens, conversas ou eventos para serviços externos.
- Adicionar dependências ou alterar o formato do banco e do cofre.
- Apagar arquivos do workspace, contornar dry-run ou habilitar comandos/shell no Runner.
- Alterar modelos, contexto ou política de chamadas de IA.
- Alterar a retenção de conversas, mensagens, eventos ou logs de comandos.

## 3. Arquivos afetados

Provavelmente modificados:

- `server/lib/caminhos.js` e `server/lib/caminhos.test.js` - validar caminhos reais de ancestrais existentes.
- `server/modules/runner/servico.js` e `server/modules/runner/runner.test.js` - reserva por projeto durante a materialização.
- `server/app.js`, `shared/schemas/chat.js`, `src/features/chat/imagens.js`, `src/features/chat/Compositor.jsx` e testes relacionados - limites coerentes, compressão de imagens e limite de anexos durante processamento concorrente.
- `server/modules/chat/rotas.js`, `server/modules/chat/servico.js`, `server/modules/chat/chat.test.js`, `shared/schemas/chat.js` e `src/services/chat.js` - busca de conversas por título.
- `src/features/chat/PaginaChat.jsx`, seus estilos/testes e `src/mensagens.js` - busca de conversas e paginação incremental de projetos.
- `src/features/registry/PaginaRegistry.jsx` e `src/features/registry/PaginaRegistry.test.jsx` - debounce da busca.
- `.github/workflows/validacao-windows.yml` - matriz Node 22.22 e 24.15; `package.json` `engines` alinhado.
- `server/modules/backup/servico.js`, `server/modules/backup/rotas.js`, `server/modules/backup/backup.test.js` e `server/index.js` - backup periódico e cópia de segurança pré-restauração.
- `src/services/chat.test.js` - codificação dos filtros ao consultar conversas paginadas.
- `server/modules/backup/backup.test.js` - contrato metadata-only da exportação.
- `docs/07_APIS/README.md` e `docs/11_SEGURANCA/README.md` - limites e controles atualizados.

## 4. Critérios de aceite

1. A validação de caminhos resolve a raiz canônica e inspeciona ancestrais existentes; um symlink/junction que leve para fora do workspace é recusado com `FORGE_PATH_FORBIDDEN` antes de qualquer escrita. Caminhos internos válidos continuam funcionando.
2. Duas chamadas simultâneas de materialização para o mesmo projeto não escrevem em paralelo: uma é aceita e a outra recebe `FORGE_CONFLICT`. A reserva é liberada quando checagem de requisitos, validação do plano ou escrita falha.
3. A rota de envio de mensagem do Chat aceita corpos de até 7 MiB sem ampliar o limite das demais rotas; o schema limita cada imagem a 1.000.000 caracteres; o compressor entrega imagens dentro desse limite ou apresenta erro explícito e recuperável, sem enviar payload que a API certamente recusará.
4. Anexar até seis imagens, inclusive várias próximas do limite individual, cabe no limite de requisição; payload acima dos limites é rejeitado com erro de validação legível.
5. O seletor de projetos do Chat usa páginas de 50 itens e busca a próxima página somente após ação explícita; projetos já carregados e a seleção atual permanecem disponíveis.
6. A API e a UI permitem filtrar conversas pelo título; filtro de projeto, busca e cursor funcionam em conjunto sem duplicar ou reordenar conversas. Entrada de busca é validada na rota.
7. A busca do Registry só atualiza a consulta depois de 300 ms sem digitação; filtros de status, navegação por URL e botões voltar/avançar continuam corretos.
8. A CI executa testes e build no Windows com Node 22.22 e Node 24.15, ambas versões declaradas suportadas em `engines`.
9. Na inicialização sem migração pendente, um backup automático é criado quando não existe backup automático recente nos últimos 24 horas; se existir um backup recente, não é duplicado. A política pré-migração continua funcionando e o total automático não ultrapassa cinco.
10. Confirmar restauração cria primeiro um backup automático do banco atual; falha ao criar esse backup não cria marcador de restauração nem solicita reinício. A restauração existente continua validando o backup escolhido antes de aplicá-lo.
11. Exportação JSONL mantém os valores string excluídos, continua preservando metadados numéricos/booleanos permitidos e não altera as linhas da tabela `events`.
12. Testes focados cobrem recusa de symlink/junction quando suportado pelo sistema, corrida do Runner, limite e erro de compressão, paginação/busca do Chat, debounce, política de backups e preservação metadata-only.
13. `npm test`, `npm run build` e `npm run verificar:fase1` passam no ambiente Windows; nenhuma dependência nova é adicionada.

## 5. Edge cases conhecidos

- No Windows, criação de symlink/junction pode exigir privilégio; teste deve distinguir falta de permissão de falha de segurança e nunca tratar uma escrita externa como sucesso.
- Se a verificação de ferramentas ou o hash aprovado falhar, a reserva de materialização deve ser liberada para permitir nova tentativa.
- Redimensionamento/compressão pode falhar ou produzir uma imagem ainda acima do limite; informar a falha e não anexar parcialmente o arquivo inválido.
- Lotes de anexos simultâneos não podem ultrapassar o limite de seis imagens.
- Se houver seis imagens no limite individual e texto, o corpo JSON completo precisa permanecer abaixo de 7 MiB.
- Busca vazia deve preservar a paginação normal; busca alterada deve reiniciar o cursor e impedir que resposta antiga sobrescreva resultados mais recentes.
- O seletor pode ter exatamente 50 projetos, mais de 50, zero projetos ou erro ao carregar páginas adicionais.
- Primeiro boot ou banco recém-criado não exige backup de um banco inexistente.
- Backup recente com timestamp futuro por relógio incorreto não deve disparar limpeza destrutiva nem duplicação infinita.
- Se a criação do ponto de restauração falhar, a restauração fica cancelável/repetível sem perda do banco atual.
- O quinto backup automático deve ser preservado pela regra de retenção; backups manuais nunca são removidos pela rotina automática.

## 6. Definição de "aprovado sem ressalvas"

Todos os critérios estão como sim, as operações recusadas não escrevem fora do workspace nem perdem o banco atual, os fluxos de Chat e Registry permanecem acessíveis, os backups seguem a retenção acordada e testes, build e verificação da Fase 1 passam sem alterar a política metadata-only ou as alterações locais preexistentes.
