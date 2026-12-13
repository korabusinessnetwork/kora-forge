# Spec: Corrigir documentação inconsistente do bug R-13

## Contexto
O bug R-13 ("o runner usa o npm que vem com o Node, não o que está no PATH") está registrado em `memory/bugs.md` com **Status: aberto**. Porém, a implementação em `server/lib/binarios.js` (linhas 46-52) já contém a correção: prioriza o npm global do usuário via `npm_config_prefix` ou `%APPDATA%\npm` antes de cair para o npm empacotado com o Node. Os testes em `server/lib/binarios.test.js` (linhas 53-101, 175-216) validam esse comportamento e passam.

O aprendizado em `memory/Aprendizados/2026-12-10-runner-usar-npm-global.md` confirma a correção.

## Objetivo
Atualizar `memory/bugs.md` para refletir a realidade: R-13 está **corrigido em 2026-12-13**.

## Critérios de aceite
1. Em `memory/bugs.md`, na seção "Bugs e riscos registrados" > "R-13", o campo **Status** muda de "aberto" para "corrigido em 2026-12-13".
2. Nenhuma outra alteração no arquivo.
3. `npm test` passa (1386 testes).
4. `npm run build` passa.

## Fora do escopo
- Mudar código (já está correto).
- Mudar testes (já passam).
- Atualizar `_indice.md` de aprendizados (não é aprendizado novo, é correção de documento).