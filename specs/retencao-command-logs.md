> Substituído por specs/melhorias-confiabilidade-operacao.md (critério 17), 2026-12-14.

# Spec: Retencao dos logs de comando

## 1. Escopo

Limitar o crescimento ilimitado da tabela `command_logs`, preservando os logs recentes e os logs dos runs recentes, sem afetar os logs de runs ainda em andamento.

## 2. Fora de escopo

- Alterar o WebSocket ou o painel de log durante a execução.
- Alterar o tamanho do lote de cinquenta linhas ou o intervalo de um segundo já existentes.
- Remover `command_runs` ativos ou mudar seu contrato.
- Apagar projetos, workspaces ou arquivos gerados.
- Limitar a quantidade de linhas dentro de um único run ativo.
- Alterar a retenção dos logs de arquivos do AutoForge.

## 3. Arquivos afetados

Provavelmente modificados:

- `server/modules/runner/servico.js` - rotina de retenção e chamadas no boot do serviço.
- `server/modules/runner/runner.test.js` - testes de retenção, proteção de runs ativos e não alteração de runs recentes.
- `memory/bugs.md` - registrar o crescimento ilimitado como resolvido.
- `docs/04_MODELAGEM/schema.sql` - só se a implementação exigir índice novo; primeiro implementar com os índices existentes.

## 4. Criterios de aceite

1. Uma rotina de limpeza remove logs de runs encerrados com mais de 30 dias e fora dos 30 runs mais recentes.
2. Os 30 runs encerrados mais recentes conservam todos os seus logs, independentemente da idade.
3. Runs em estado `rodando` conservam seus logs mesmo que estejam fora da janela dos 30 dias.
4. Runs com `estado` diferente de `rodando` mas terminados há 30 dias ou menos conservam seus logs.
5. A limpeza é executada no boot do serviço Runner, após o banco estar aberto.
6. Falha ao limpar não derruba o servidor e registra um evento ou aviso estável.
7. Linhas novas continuam persistindo normalmente durante um run após a limpeza.
8. A limpeza não duplica nem altera logs de runs protegidos.
9. Não há SQL de retenção com interpolação de tabela, usuário ou caminho.
10. `npm test` passa com todos os testes existentes e os novos casos de retenção.
11. `npm run build` termina sem erros.
12. O código usa constantes nomeadas para os limites, com comentário que explique a política.

## 5. Edge cases conhecidos

- Run iniciado há mais de 30 dias e ainda em `rodando`: protegido por estado, não por idade.
- Run encerrado há mais de 30 dias dentro dos 30 mais recentes: protegido pela posição, não pela idade.
- Banco sem runs: limpeza conclui sem apagar nada.
- Apenas menos de 30 runs no banco: nenhum deles é apagado por idade se todos estiverem recentes.
- Hora do sistema anterior à data do run: o cálculo deve usar diferenças válidas sem apagar por horário inválido.
- Run antigo sem linhas: limpeza não cria erro nem muda o estado do run.
- Execução concorrente de limpeza e escrita de log: o run ativo não pode ser escolhido para limpeza.

## 6. Definicao de "aprovado sem ressalvas"

Todos os critérios marcados como sim, sem alterar o contrato do painel ou do WebSocket, sem apagar dados protegidos, sem regressão na suíte e sem TODO pendente sobre a política de retenção.
