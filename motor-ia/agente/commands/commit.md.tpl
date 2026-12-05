---
description: Faz commit + push e registra uma nota resumida no Obsidian
---

Você vai finalizar as mudanças atuais do repositório e registrar um resumo no meu vault do Obsidian.

Siga exatamente estes passos:

1. Rode `git status` e `git diff --staged` (e também `git diff` se não houver nada em staged) para entender de verdade o que mudou.
2. Se não houver nada em staged, rode `git add -A`.
3. Crie uma mensagem de commit clara e em português, seguindo as convenções do projeto (leia o `CLAUDE.md` do repositório se existir), e faça o commit.
4. Rode `git push`.
5. Pegue o hash curto (`git rev-parse --short HEAD`), o hash completo, a branch atual e a data/hora atual.
6. Crie uma nota nova na pasta `{{VAULT}}\Commits\` com o nome `AAAA-MM-DD-<hash-curto>.md`, contendo:
   - front matter: `tipo: commit`, `repo`, `branch`, `hash`, `data`, `autor`
   - um título `#` com a mensagem do commit
   - um **resumo em português do que mudou e por quê** — não apenas a lista de arquivos; explique a intenção da mudança em 2 a 5 frases
   - a lista de arquivos alterados (nome + tipo de mudança: adicionado/modificado/removido)
7. No final, me diga em uma linha: o que foi commitado, o hash, e confirme que a nota foi criada no vault.

Se eu tiver passado algum texto depois de `/commit`, use como contexto/mensagem principal do commit: $ARGUMENTS
