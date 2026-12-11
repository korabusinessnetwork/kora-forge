# ADR-016, AutoForge em lotes sequenciais

**Status**: Aceito  
**Data**: 2026-12-11  
**Decisores**: Matheus Bonato  
**Relaciona**: ADR-014 (AutoForge), ADR-015 (memória operacional), spec [`autoforge-lotes-sequenciais.md`](../../specs/autoforge-lotes-sequenciais.md)

---

## Contexto

O fluxo do AutoForge já permite uma melhoria avulsa ou uma auditoria, mas não oferece uma fila de
opções fundamentadas para revisão do dono. Executar melhorias em lote sem uma decisão explícita
por proposta aumentaria o risco de alterações indesejadas no próprio Forge.

## Decisão

1. Um lote contém exatamente dez propostas distintas, cada uma categorizada, fundamentada em
   evidências de arquivos existentes no repositório e com impacto, escopo, critérios de aceite e risco.
2. A geração é somente planejamento. Ela usa o runtime/proxy já configurado numa worktree destacada
   e temporária, com edição, shell, `webfetch`, acesso a diretórios externos e subagentes bloqueados;
   o servidor valida o contrato e cada caminho de evidência antes de persistir o lote.
   Nenhuma proposta ou código parcial é salvo quando a resposta é inválida.
3. O dono decide individualmente aprovar ou descartar cada proposta. Aprovar apenas libera o botão
   de execução; não inicia a rodada. A execução é outro clique e reutiliza a worktree, os portões de
   testes/build e a aprovação de merge do ADR-014.
4. Uma proposta só fica concluída após o merge aprovado. Falha ou descarte da implementação permite
   nova tentativa explícita, nunca uma repetição automática.
5. Não há mais de uma geração de lote ou execução de proposta em andamento. Uma proposta não começa
   enquanto outra rodada estiver trabalhando ou aguardando revisão.
6. Lotes, propostas, tentativas e estados são persistidos no SQLite. Eventos de domínio passam pelo
   registrador existente e sua outbox do Obsidian, sem incluir conteúdo de arquivos ou segredos.

## Alternativas consideradas

### Executar automaticamente as dez propostas

- **Descartada porque** remove a revisão humana exigida pelo dono e amplia o risco no repositório do
  próprio Forge.

### Usar uma chamada direta a um novo provedor ou API

- **Descartada porque** duplicaria a configuração e o registro de chamadas; o runtime/proxy atual já
  fornece modelos e telemetria.

### Guardar apenas texto no navegador ou em logs

- **Descartada porque** perderia decisões e progresso após reinício e impediria ligar cada proposta
  à rodada que a implementa.

## Consequências

### Positivas

- O dono escolhe entre dez melhorias sem precisar formular cada pedido do zero.
- Cada proposta pode ser avaliada antes da execução e cada implementação continua isolada e revisável.
- O estado e as decisões sobrevivem a reinícios e entram na memória operacional existente.

### Trade-offs

- A geração depende da IA configurada e pode falhar por indisponibilidade, timeout ou saída inválida.
- Evidências podem ficar desatualizadas; a execução precisa verificar o contexto atual antes de alterar código.
- O histórico de lotes e propostas permanece no banco local para consulta.
