# Spec: correções operacionais do AutoForge

Origem: auditoria operacional de 2026-12-12 (rodadas, lotes, worktrees, logs e escritório lidos do
banco local, do git e do disco). Relaciona ADR-014 e ADR-016.

## Problema

1. Em três rodadas a IA escreveu um relatório de mudança sem editar nenhum arquivo. O servidor rodou
   `npm test` e `npm run build` (2 a 8 minutos) antes de descobrir que não havia commit, e a mensagem
   final não deixava claro que o relatório era falso.
2. Três rodadas falharam no mesmo teste de ambiente (`motor de IA, processo real`), que sobe o proxy
   de IA de verdade numa porta fixa. A rodada levou a culpa por um teste que não depende dela.
3. Rodadas que falham sem commit deixam worktree (cerca de 5 MB) e branch para sempre. Logs nunca são
   apagados.
4. Cada chamada de ferramenta da IA vira um evento `autoforge.ferramenta`; são 51% da outbox do
   Obsidian.
5. O escritório não mostra nada enquanto um lote está sendo gerado, a página de agentes consulta a
   API a cada 2s mesmo sem trabalho, e a aba do navegador diz "AutoForge" na página de agentes.

## Critérios de aceite

- C1. Quando a IA termina sem commit em `main..branch`, a rodada falha antes dos portões: `npm test`
  e `npm run build` não rodam. No modo `audit` sem commit, os portões continuam rodando (auditoria
  sem achado é resultado válido).
- C2. Rodada de melhoria sem commit grava o erro "A IA terminou sem alterar nenhum arquivo. O
  relatório dela não corresponde a uma mudança real." e o log recebe uma linha que diz o mesmo.
- C3. O `npm test` dos portões recebe `FORGE_TESTES_REAIS=0` no ambiente, e o bloco
  `motor de IA, processo real` é pulado quando essa variável vale `0`.
- C4. Rodada de melhoria que falha sem commit tem worktree e branch removidas na hora; o log fica.
  Rodada que falha com commit mantém worktree e branch (o dono pode querer ver o código).
- C5. No boot, logs `*.log` em `~/.kora-forge/autoforge` de rodadas encerradas, com mais de 30 dias e
  fora das 30 rodadas mais recentes, são apagados. Rodada em `trabalhando` ou `revisao` nunca perde o
  log. Falha ao apagar não derruba o boot.
- C6. Nenhum evento `autoforge.ferramenta` por chamada. Ao fim da rodada sai um único
  `autoforge.ferramentas` com `{ id, total, porFerramenta: { read: n, edit: n, ... } }`.
- C7. A página de agentes mostra o planejador como agente principal quando um lote está em `gerando`
  e não há rodada trabalhando.
- C8. A página de agentes consulta a cada 2s só quando há rodada trabalhando ou lote gerando; sem
  trabalho, a cada 15s.
- C9. A aba do navegador na página de agentes é `Agentes · KORA FORGE`.
- C10. `npm test` e `npm run build` verdes.

## Fora do escopo

- Trocar o modelo usado pelo AutoForge ou reescrever o prompt.
- Limpar as worktrees antigas que já existem: o dono decide pelo botão Descartar da tela.

## Arquivos

- `server/modules/autoforge/servico.js` e `servico.test.js`
- `server/modules/motorIa/servico.test.js`
- `src/features/autoforge/Escritorio.jsx`, `PaginaAgentesAutoForge.jsx` e testes
- `src/mensagens.js`
