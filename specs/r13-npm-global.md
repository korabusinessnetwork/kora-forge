## 1. Escopo
Fazer o runner usar o npm global instalado pelo usuário (quando existir), caindo para o npm empacotado com o Node apenas como fallback.

## 2. Fora de escopo
- Mudar comportamento de `npx` (mesmo padrão, mas não é foco desta rodada)
- Alterar a whitelist de comandos
- Mudar como o runner executa comandos em geral

## 3. Arquivos afetados
- `server/lib/binarios.js` — adicionar busca pelo npm global antes do empacotado
- `server/lib/binarios.test.js` — testes para o novo comportamento

## 4. Critérios de aceite
1. No Windows, `resolverExecutavel('npm')` procura primeiro em `%APPDATA%\npm\node_modules\npm\bin\npm-cli.js` (via `npm_config_prefix` se disponível)
2. Se o npm global não existir ou não for spawnável, cai para o npm empacotado com o Node (comportamento atual)
3. Fora do Windows, continua usando o `npm` do PATH normalmente (sem mudança)
4. Testes existentes continuam passando
5. Novo teste prova que a busca pelo global acontece antes do fallback

## 5. Edge cases conhecidos
- `npm_config_prefix` pode não estar definido — usar o padrão do Windows (`%APPDATA%\npm`)
- O caminho do npm global pode variar entre instalações — não assumir fixo, checar existência
- O arquivo `npm-cli.js` no global pode não existir (instalação corrompida) — cair para fallback sem erro

## 6. Definição de "aprovado sem ressalvas"
Todos os critérios de aceite marcados como sim, sem TODOs pendentes, sem regressão nos testes existentes.