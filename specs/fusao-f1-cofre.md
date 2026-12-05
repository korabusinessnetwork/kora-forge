# Fusão F1, o cofre de segredos

> Primeiro bloco da fusão com o IA Grátis (ADR-013). Antecipa o núcleo da Fase 3.

## 1. Escopo

Implementar o cofre local do ADR-006: senha mestre, chave derivada por scrypt, cada segredo cifrado
com AES-256-GCM em `vault_entries`, e as rotas para criar, destrancar e trancar. O segredo nunca
volta para o front.

## 2. Fora de escopo

- O catálogo de modelos de API da Fase 3 (Supabase, Stripe...) e a etapa de APIs do wizard.
- A tela do cofre no front (vem no F3, junto com a tela de chaves de IA).
- Recuperação de senha esquecida. Não existe, por decisão do ADR-006.

## 3. Origem e decisões que este item honra

- **ADR-006** (cofre), **ADR-013** (fusão), **RN-07**, **S-05**, **C8**.
- `docs/04_MODELAGEM/schema.sql`: `api_connections` e `vault_entries`, já migradas.
- Decisão registrada: `vault.bin` guarda só o cabeçalho (versão, sal, parâmetros do scrypt e um
  verificador da senha). Os segredos ficam em `vault_entries`. O `/health` já usa `vault.bin` como
  sinal de "cofre criado".

## 4. Arquivos afetados

- `server/modules/cofre/cripto.js` e teste: derivação, cifra, cabeçalho.
- `server/modules/cofre/servico.js` e teste: estado, criar, destrancar, trancar, guardar, ler, remover.
- `server/modules/cofre/rotas.js`: `POST /vault/criar`, `POST /vault/destrancar`, `POST /vault/trancar`.
- `shared/schemas/cofre.js`: entrada e saída das rotas.
- `shared/erros.js` e `docs/07_APIS/README.md`: `FORGE_VAULT_SENHA` (senha mestre incorreta) e
  `FORGE_VAULT_EXISTE` (tentou criar um cofre que já existe).
- `server/modules/health/rotas.js`: estado real (`ausente`, `trancado`, `destrancado`).
- `server/app.js`: registro do serviço e das rotas.

## 5. Critérios de aceite

1. scrypt com parâmetros fixos e versionados no cabeçalho; sal de 16 bytes aleatório por cofre.
2. AES-256-GCM com nonce de 12 bytes aleatório por segredo e tag de 16 bytes.
3. O texto cifrado é amarrado ao par `connection_id:chave` (dado adicional autenticado): trocar o
   segredo de uma linha para outra falha na decifração.
4. Senha errada devolve `FORGE_VAULT_SENHA` e não destranca. Cabeçalho ou segredo adulterado falha.
5. Senha mestre com menos de 8 caracteres é recusada com `FORGE_VALIDATION`.
6. Criar um cofre que já existe devolve `FORGE_VAULT_EXISTE` e não sobrescreve o `vault.bin`.
7. Ler, guardar ou remover segredo com o cofre trancado devolve `FORGE_VAULT_LOCKED`.
8. Trancar descarta a chave da memória: depois de trancar, ler volta a falhar.
9. Nenhuma rota devolve o valor de um segredo: um teste guarda um segredo conhecido e varre o corpo
   de todas as respostas do cofre e do health.
10. `/health` reflete `ausente`, `trancado` e `destrancado`.
11. Os eventos `cofre.criado`, `cofre.destrancado` e `cofre.trancado` são registrados sem payload sensível.
12. `npm test` e `npm run build` passam.

## 6. Edge cases

- `vault.bin` corrompido (JSON inválido ou campos faltando): estado `trancado`, destrancar falha com
  `FORGE_VAULT_SENHA` sem derrubar o servidor.
- Reiniciar o Forge: o cofre volta trancado (a chave não é persistida).
- Destrancar com o cofre já destrancado: aceita se a senha estiver certa, sem efeito colateral.
