# Gastos especulativos na Eficiência

## 1. Escopo

Adicionar à página Eficiência uma visão de custo hipotético Claude, calculada com os tokens de entrada e saída registrados pelo proxy local de IA e os preços versionados do catálogo.

## 2. Fora de escopo

- Fazer chamadas pagas à Anthropic ou habilitar a chave Claude.
- Alterar o custo real do copiloto, o teto mensal ou o ranking existente.
- Atribuir tokens a projetos individuais, pois os logs atuais do proxy não carregam essa relação.
- Estimar comandos locais sem chamadas de modelo, cache de prompt, Batch API ou dados ausentes de uso.

## 3. Arquivos afetados

- `shared/schemas/eficiencia.js`
- `shared/eficiencia/motor.js` e seus testes
- `server/modules/motorIa/relatorio.js` e `server/modules/motorIa/rotas.test.js`
- `server/modules/eficiencia/rotas.js`, `server/modules/eficiencia/servico.js` e testes
- `server/app.js`
- `src/services/eficiencia.js`
- `src/features/eficiencia/PaginaEficiencia.jsx`, seus estilos e testes
- `src/features/eficiencia/GastosEspeculativos.jsx` e `GastosEspeculativos.module.css`
- `src/mensagens.js`
- `shared/eficiencia/catalogo-modelos.json`
- `docs/07_APIS/README.md`
- `memory/decisions.md`

## 4. Critérios de aceite

1. A página Eficiência oferece uma navegação para uma visão chamada “Gastos especulativos”, sem remover o painel atual.
2. A visão consulta todos os registros disponíveis em `proxy.jsonl`, sem truncar o histórico em 20 mil linhas, e filtra por mês, últimos 30 dias ou todo o histórico.
3. Cada chamada com tokens registrados contribui uma única vez para os totais de entrada e saída; chamadas sem uso, linhas inválidas e ausência de cache são sinalizadas como limitações da estimativa.
4. O servidor calcula cenários para Haiku 4.5, Sonnet 5 e Opus 5 com o catálogo versionado, sem aceitar preço ou custo enviado pelo cliente.
5. O cenário Sonnet 5 aparece identificado como padrão Kora; todos os valores são apresentados como estimativas hipotéticas em USD, distintos do gasto real.
6. A API e o front validam entrada e saída com Zod e preservam o envelope local padrão.
7. Arquivo de log ausente resulta em estado vazio válido; falhas de leitura são reportadas como erro, não como custo zero.
8. A documentação da API e a memória de decisões explicam a fonte, o escopo global do proxy local e a limitação de atribuição por projeto.
9. Os testes cobrem cálculo dos cenários, filtros temporais, uso incompleto, log vazio/ausente e apresentação da visão sem regressão no painel existente.

## 5. Edge cases conhecidos

- Logs antigos ou falhas do provedor podem não conter tokens; esses registros não entram no custo estimado e devem ser contados como incompletos.
- Linhas JSON inválidas são ignoradas na soma, mas contabilizadas e expostas.
- O proxy não relaciona chamadas a um projeto individual; os totais representam toda a atividade registrada pelo proxy local.
- A projeção não aplica cache nem descontos de lote porque esses medidores não estão presentes nos logs atuais.
- Se não houver chamadas registradas, mostrar zero tokens e custo, sem tratar a ausência do arquivo como falha.

## 6. Definição de “aprovado sem ressalvas”

Todos os critérios de aceite passam, os testes e o build ficam verdes, o painel real permanece inalterado e a UI deixa explícito que a projeção é hipotética e cobre apenas tokens observados pelo proxy local.
