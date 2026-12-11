## 1. Escopo

Implementar um vault Obsidian exclusivo do Kora Forge em `<FORGE_HOME>/Obsidian Kora Forge`, criado automaticamente com `.obsidian/` e seções fáceis de navegar. Copiar para ele as notas atuais do Forge sem modificar ou apagar o vault de origem. Registrar nele eventos operacionais, chamadas de IA, ações de ferramentas, erros, resultados e preferências explicitamente declaradas pelo dono. A sincronização deve ser durável e verificável: quando o vault estiver indisponível, o Forge continua operando, mantém uma fila local e mostra o que ainda não chegou ao Obsidian. Aprendizados e preferências saneados devem poder ser consultados como contexto em sessões futuras de IA, e a tela da IA deve oferecer acesso direto ao vault.

O registro é automático e append-only. Cada evento persistido inclui data, origem, tipo, resultado e identificador idempotente. Chamadas de IA incluem provedor/modelo, tokens, duração e estado quando disponíveis. Resumos de solicitações e resultados são saneados; não se arquiva conteúdo bruto de conversas, arquivos ou respostas externas.

## 2. Fora de escopo

- Registrar navegação passiva da interface, renderizações, teclas digitadas fora de uma operação ou polling de saúde.
- Salvar prompts e respostas completos, conteúdo bruto de arquivos, diffs, imagens, corpos de respostas externas, chaves, tokens de sessão, headers de autorização, valores do cofre ou outros segredos.
- Inferir personalidade, intenção ou preferência não declarada. Preferências guardadas devem ter evidência explícita e data; uma preferência inferida de comportamento repetido exige confirmação do dono.
- Enviar logs, memória ou telemetria para serviços externos.
- Bloquear operações do Forge quando o vault estiver indisponível.
- Apagar ou rotacionar automaticamente o histórico do Obsidian.
- Alterar ou remover notas do vault pessoal de origem durante a migração.

## 3. Arquivos afetados

Prováveis modificações:

- `server/modules/eventos/servico.js` e `server/modules/eventos/eventos.test.js` — registro central, saneamento e integração com a fila de sincronização.
- `server/modules/projetos/servico.js`, `server/modules/presets/servico.js`, `server/modules/settings/servico.js`, `server/modules/design/servico.js`, `server/modules/regras/servico.js`, `server/modules/ideias/servico.js`, `server/modules/runner/servico.js`, `server/modules/cofre/servico.js`, `server/modules/motorIa/chaves.js`, `server/modules/motorIa/servico.js`, `server/modules/copiloto/servico.js`, `server/modules/eficiencia/servico.js`, `server/modules/chat/servico.js`, `server/modules/agenteCodigo/servico.js` e `server/modules/autoforge/servico.js` — completar eventos operacionais e chamadas que hoje não chegam ao registro comum.
- `server/modules/memoriaObsidiana/servico.js` e `server/modules/memoriaObsidiana/servico.test.js` — novo serviço de fila, exportação, recuperação e importação idempotente.
- `server/config.js` — derivar o destino dedicado do `FORGE_HOME` e manter o vault configurado atual apenas como origem legada de cópia.
- `server/app.js` e schemas de `shared/schemas/` — expor estado, pendências, sincronização e destino; compor o serviço, iniciar a sincronização e encerrá-la com segurança.
- `server/db/migrations/20261210_memoria_operacional_obsidiana.sql` — persistir cursor/outbox e estado da sincronização sem alterar a semântica append-only de `events`.
- `docs/04_MODELAGEM/schema.sql`, `docs/07_APIS/README.md` e `docs/08_DECISOES/adr-015-memoria-operacional-obsidiana.md` — documentar o contrato, a segurança e a decisão que supersede a opcionalidade de memória registrada no ADR-013.
- `motor-ia/roteador.py`, `motor-ia/agente/aprendiz.py` e `motor-ia/relatorio.py` — levar metadados de chamadas e ações ao fluxo comum, tornar falhas de registro observáveis e evitar duplicação no Obsidian.
- `src/features/ia/RelatorioIa.jsx`, `src/features/ia/ia.module.css` e serviços/schemas correspondentes — mostrar saúde da memória, pendências e sincronização manual.

## 4. Critérios de aceite

1. Uma matriz de cobertura identifica os eventos relevantes de configurações, presets, projetos/blueprints/materialização, design, regras, ideias, runner, cofre e conexões/testes de API, chat, copiloto/eficiência, IA de código, AutoForge (incluindo Audit, aprovação, descarte e atualização) e sincronização. Cada evento da matriz tem teste para sucesso e falha quando ambos se aplicam.
2. Cada evento é persistido primeiro de forma durável e exportado uma única vez para um arquivo Markdown diário sob o vault configurado, com ID, horário ISO, origem, tipo, estado, referência de projeto quando houver e resumo saneado.
3. Chamadas de modelo e testes diretos de conexão registram provedor/operação, modelo quando aplicável, tokens, duração, estado e código de erro estável quando disponíveis; nunca registram chave, header, corpo de requisição ou resposta externa.
4. Ações de ferramentas e comandos registram ferramenta/comando permitido, resultado, exit code e resumo de erro saneado; não registram argumentos secretos, saída bruta, conteúdo de arquivo nem caminho absoluto pessoal.
5. Preferências e correções explícitas ficam em notas identificáveis, com data e origem. Um teste prova que texto sem preferência explícita não é promovido a regra sobre o dono. Memórias consultadas em sessões futuras são limitadas às notas gerenciadas pelo Forge, delimitadas como dados e nunca podem sobrepor regras de segurança, ADRs ou instruções atuais do dono.
6. Se o vault estiver indisponível, a operação principal continua, cada evento fica na fila SQLite durável e a UI mostra estado pendente e quantidade. Após reinício ou retorno do vault, a sincronização retoma sem perda nem duplicação.
7. Uma sincronização repetida, inclusive após falha no meio de um arquivo, não duplica registros nem marca como concluído o que não foi gravado. Falha de escrita fica visível e registrada localmente, sem exceção silenciosa ou falsa confirmação.
8. A página de relatório de IA mostra estados distintos para sincronizado, pendente, vault não configurado e erro; informa última sincronização e oferece nova tentativa sem pedir caminho ou comando ao dono.
9. O vault exclusivo é criado em `<FORGE_HOME>/Obsidian Kora Forge` com `.obsidian/`, `Operacao/`, `Aprendizados/`, `Preferencias/` e `Relatorios/`. A interface apresenta o nome do vault e um botão para abri-lo no Obsidian; se o protocolo do Obsidian não estiver disponível, informa como abrir a pasta sem alegar sucesso.
10. Na primeira inicialização, notas Kora-owned existentes (`Aprendizados/` e `Relatorios/`) são copiadas do vault legado para o dedicado sem sobrescrever arquivos diferentes e sem alterar a origem. A cópia é repetível e idempotente.
11. Na primeira sincronização, o Forge importa de forma idempotente o histórico local disponível em `events`, `copilot_calls`, rodadas do AutoForge e logs existentes de proxy/ações, respeitando a mesma política de saneamento. Conversas antigas não são copiadas em texto integral.
12. Não existe poda automática do histórico exportado. Todas as escritas ficam dentro do vault dedicado; a migração só lê as pastas Kora-owned da origem.
13. O Forge segue funcionando offline e com motor de IA desligado. Logs locais e sincronização não dependem de serviço externo nem bloqueiam a operação principal.
14. Testes cobrem saneamento de credenciais em formatos conhecidos, permissões/caminho inválido, vault ausente ou somente leitura, reinício com fila pendente, idempotência, preservação da origem e conteúdo de arquivos contendo instruções maliciosas tratado como dado.

## 5. Edge cases conhecidos

- Vault removido, renomeado, somente leitura, em disco cheio ou temporariamente indisponível.
- Destino dedicado já contém nota com mesmo nome, mas conteúdo diferente; a cópia deve preservar ambos sem sobrescrever o original.
- Obsidian não instalado ou sem protocolo `obsidian://` registrado; o Forge não deve declarar que abriu o vault.
- Processo encerrado entre a escrita local e a confirmação da escrita no Obsidian.
- Mesmo evento recebido mais de uma vez, relógio do sistema alterado ou eventos com o mesmo timestamp.
- Log legado ausente, truncado ou com uma linha inválida durante a importação inicial.
- Projeto apagado/arquivado depois de um evento; o histórico deve continuar legível sem depender da linha atual do projeto.
- Chave bloqueada, motor desligado, chamada com timeout ou provedor externo retornando erro contendo texto sensível.
- AutoForge interrompido, sem telemetria de subagentes, sem commit ou com testes/build falhando.
- Nota preexistente no vault com conteúdo malicioso; só notas gerenciadas pelo Forge podem ser consideradas para memória, e sempre como dados não confiáveis.
- Memória vazia ou muito grande; sessão continua sem memória e o contexto injetado respeita limite explícito, sem carregar o vault inteiro.

## 6. Definição de "aprovado sem ressalvas"

Todos os eventos da matriz têm evidência de persistência e exportação, os critérios de privacidade, fila, recuperação, uso seguro da memória e estados da UI passam em testes, o histórico local é importado sem duplicatas, `npm test` e `npm run build` passam no Windows e nenhuma falha de registro fica silenciosa.
