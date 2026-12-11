# ADR-015, Memória operacional em vault Obsidian dedicado

**Status**: Aceito em 2026-12-10, conforme decisão explícita do dono  
**Data**: 2026-12-10  
**Decisores**: Matheus Bonato  
**Supersede**: item 6 do ADR-013

## Contexto

O registro anterior do Forge estava distribuído entre `events`, chamadas do copiloto, logs do
motor e notas de aprendizado. Isso impedia consultar num só lugar o que aconteceu, o que falhou,
o que funcionou e as preferências explicitamente declaradas pelo dono. O dono pediu um vault
próprio, fácil de abrir e sem alterar o vault pessoal existente.

## Decisão

1. O Forge cria e mantém o vault `Obsidian Kora Forge` dentro de `FORGE_HOME`, com índice e
   seções de operação, aprendizados, preferências e relatórios.
2. Eventos relevantes e metadados de chamadas de IA e ações são colocados primeiro numa outbox
   SQLite local. A sincronização é idempotente e automática; o Forge continua operando se o
   Obsidian estiver indisponível e expõe pendências, erros e uma ação de nova tentativa.
3. Só metadados permitidos e saneados são exportados. Prompts, respostas completas, conteúdo de
   arquivos, saída bruta de comandos, credenciais, headers e caminhos pessoais absolutos ficam de
   fora. Não há telemetria nem envio a serviços externos.
4. Na primeira sincronização, apenas `Aprendizados/` e `Relatorios/` do vault legado configurado
   são lidos e copiados. A origem nunca é editada; conflito de conteúdo é preservado em cópia
   separada.
5. Preferências só são guardadas quando declaradas explicitamente. Notas selecionadas pelo Forge
   podem ser usadas como contexto limitado em sessões futuras, sempre como dados não confiáveis e
   sem autoridade sobre instruções atuais, ADRs ou controles de segurança.
6. A página de IA mostra o estado, a localização e a sincronização, além de oferecer a URI do
   Obsidian e uma instrução de fallback para abrir a pasta manualmente.

## Alternativas consideradas

### Manter o vault pessoal como destino ativo
- **Prós**: nenhuma cópia inicial.
- **Contras**: mistura memória do Forge com anotações pessoais e dificulta localizar o histórico.
- **Descartado porque**: o dono pediu um vault específico do Kora Forge.

### Manter somente logs locais sem integração com Obsidian
- **Prós**: menor implementação.
- **Contras**: histórico fica fragmentado e não é facilmente visualizado nem consultável.
- **Descartado porque**: não atende ao pedido de memória operacional acessível.

## Consequências

### Positivas
- Histórico operacional, chamadas, resultados e preferências têm um destino fácil de visualizar.
- A outbox preserva eventos enquanto o vault está indisponível, sem bloquear o fluxo principal.
- O vault pessoal existente permanece intacto.

### Trade-offs
- O Forge precisa manter estado local de sincronização e exibir falhas em vez de presumir sucesso.
- O saneamento deliberadamente limita o detalhe exportado para proteger conteúdo e segredos.
- A memória consultada pelo modelo nunca é fonte de instrução; serve apenas como dado contextual.
