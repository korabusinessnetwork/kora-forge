# Fusão com o IA Grátis (ADR-013, proposto)

Pedido do dono em 2026-12-05: juntar o IA Grátis (`D:\projetos\iagratis`) e o Forge num app só.
Decisão e alternativas no **ADR-013**. Branch de trabalho: `feat/fusao-iagratis`.

**Nada é construído antes de o dono aprovar este plano e o ADR-013** (CLAUDE.md, processo de trabalho).

## Critério de aceite da fusão

O dono abre só o Forge e, sem abrir o IA Grátis nem digitar comando:

1. cola as chaves das APIs grátis num lugar só, e elas ficam no cofre;
2. conversa com a IA (texto e imagem), separando as conversas por projeto;
3. abre a IA de código na pasta de um projeto do Registry, e ela usa a melhor API grátis de cada passo;
4. vê, no painel, o que a IA fez, os erros que se repetem e o que ela aprendeu;
5. usa o copiloto do wizard com custo zero.

E o `D:\projetos\iagratis` pode ser apagado sem perder nada.

## Blocos, na ordem de construção

Cada bloco tem spec própria em `specs/`, passa pelo loop e só começa com o anterior aprovado.

| # | Bloco | Entrega | Depende de |
|---|---|---|---|
| F1 | **Cofre** (antecipa a Fase 3) | `vault.bin` AES-256-GCM com senha mestre, destrancar por sessão, rotas que nunca devolvem segredo, teste que prova isso | — |
| F2 | **Motor de IA como processo auxiliar** | `motor-ia/` (Python do IA Grátis adaptado), script `npm run ia:instalar` (runtime em `~/.kora-forge/runtime/`), o Forge sobe, observa e derruba o proxy (capacidade própria, ADR-010), chaves do cofre só no ambiente do processo, estado no `/health` | F1 |
| F3 | **Tela de chaves de IA** | página "IA" no Forge: colar várias chaves com detecção de provedor, nova chave por provedor, testar, remover, ranking de prioridade, aplicar; migração única do `.env` do IA Grátis para o cofre | F2 |
| F4 | **Chat** | página de chat em React: streaming, Markdown, imagens, modelos por área, conversas separadas pelos projetos do Registry | F2 |
| F5 | **Copiloto com IA Grátis** (antecipa parte da Fase 4) | provedor "IA Grátis (local)" padrão, Anthropic opcional, `copilot_calls` com custo zero, tudo continua funcionando com o copiloto desligado | F2 |
| F6 | **IA de código por projeto** (início da Fase 6) | botão "Abrir IA de código" no projeto do Registry, OpenCode como capacidade própria, regras, skills e comandos do ciclo vindos de `motor-ia/agente/` | F2 |
| F7 | **Logs, relatório e aprendizado no Forge** | log de ações e de chamadas de API no SQLite do Forge, relatório de erros recorrentes, aprendiz pós-sessão, página Eficiência mostrando os provedores grátis | F6 |
| F8 | **Aposentar o IA Grátis** | conferência do critério de aceite, migração final, README do IA Grátis apontando para o Forge | F1 a F7 |

## Estado (2026-12-09)

F8 concluído: a branch foi mergeada na `main` (com o WIP da Fase 2 preservado), as três chaves reais
(groq, gemini, openrouter) foram migradas do `.env` do IA Grátis para o cofre, a memória aponta para
`D:\Vault\kora` e o Forge passou a ser a entrada única. A branch de trabalho foi
`full-auto/unificar-iagratis-forge`. A pasta `D:\projetos\iagratis` continua no disco só até o dono
confirmar o chat e apagá-la (PENDENCIAS-DO-MATHEUS, itens 1 e 2).

### Histórico da construção (2026-12-05)

Os oito blocos foram construídos na branch `feat/fusao-iagratis`, um commit por tarefa, com testes.
Só o F1 tem spec própria (`specs/fusao-f1-cofre.md`); os demais seguiram critérios de pronto por
tarefa, verificados por testes e, quando possível, no produto rodando.

Ficou de fora, de propósito:
- **Botão do copiloto no wizard**: o `main` tem mudanças sem commit no wizard; mexer aqui criaria conflito.
- **Etapas `entidades-derivar`, `regras-redigir` e `blueprint-revisar` do copiloto**: dependem do formato do blueprint e do preset (Fase 4).
- **Provedor Anthropic opcional no copiloto**: exige a chave no cofre e o custo pelo catálogo de eficiência (Fase 4).
- **IA de código fora do Windows**: abrir o OpenCode numa janela própria só está pronto no Windows.

Não verificado com provedor de verdade (depende das chaves reais do dono): resposta de modelo no
chat, sugestão do copiloto e uma sessão completa do agente seguida do aprendiz.

## Fora de escopo desta fusão
- Portabilidade em pendrive (o Forge exige Node instalado). Reavaliar com o Tauri na Fase 5
- Reescrever o proxy em Node (ADR-013, alternativa 2)
- Painel de relatórios completo da Fase 6 (barra de progresso, estimativa); F7 entrega a base de dados e a visão de erros e aprendizado

## Riscos conhecidos
- **Cota grátis instável**: modelos e limites mudam. Mitigação: descoberta automática de modelos (já existe no IA Grátis)
- **Dois runtimes**: sem o Python instalado, a área de IA fica indisponível com instrução de instalação, e o resto do Forge segue funcionando
- **WIP no `main`**: há mudanças sem commit no wizard, no gerador e em `server/app.js`. A fusão nasce do último commit (`8a4ee85`) num worktree separado; o merge de volta pode pedir resolução de conflito em `server/app.js`
