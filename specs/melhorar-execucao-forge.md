# Melhorar a execução local do KORA FORGE

## 1. Escopo

Simplificar o fluxo diário de execução, detectar uma instância já ativa e retornar uma orientação clara
quando as portas ou processos usados pelo Forge estiverem ocupados.

## 2. Fora de escopo

- Alterar portas fixas da API ou do front.
- Alterar a segurança do token de sessão.
- Tornar a inicialização automática em outro sistema operacional.
- Remover `npm run forge:init` de forma retrocompatível.
- Matar processos automaticamente.

## 3. Arquivos afetados

- `package.json`
- `scripts/forge.mjs`
- `scripts/forge.test.mjs`
- `README.md`
- `INSTALACAO.md`

## 4. Critérios de aceite

1. `npm run forge` continua podendo subir API e front do zero.
2. Quando API e front do Forge já estiverem ativos na sessão atual, `npm run forge` não inicia uma segunda
   instância e abre o link autenticado do Forge no browser.
3. Quando apenas uma das portas necessárias estiver ocupada, o comando falha antes de iniciar processos
   parciais e informa qual porta está ocupada e como verificar o processo.
4. Quando a porta estiver ocupada por outro programa, o comando informa isso sem afirmar que é uma
   segunda instância do Forge.
5. O comando não usa `shell: true`, não interpola comandos e não mata processos existentes.
6. Uma instância já ativa pode ser reconhecida por uma resposta HTTP específica do Forge ou por uma
   página do front específica deste projeto, sem aceitar páginas HTML arbitrárias.
7. O `README.md` e o `INSTALACAO.md` apresentam `npm run forge` como único comando do dia a dia e explicam
   como reconhecer uma instância já ativa.
8. O script tem testes focados para instância ativa, porta livre, porta ocupada pelo Forge e porta ocupada
   por programa diferente.

## 5. Edge cases conhecidos

- API ativa sem front ativo.
- Front ativo sem API ativa.
- API ativa em outra porta configurada por `FORGE_PORT`.
- Browser configurado para não abrir por `FORGE_ABRIR_BROWSER=off`.
- Arquivo `~/.kora-forge/session.key` ausente ou inválido.
- Porta ocupada por outro processo na mesma máquina.
- Falha ao iniciar o browser: o link ainda deve aparecer no terminal.

## 6. Definição de "aprovado sem ressalvas"

Todos os critérios de aceite são verdadeiros, os testes focados passam no Windows e a execução real
continua mostrando API e front ativos sem iniciar processos duplicados.
