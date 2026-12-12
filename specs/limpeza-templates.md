# Especificação: Limpeza de arquivos de template duplicados e atualização da documentação

## Objetivo
Resolver a duplicação e ambiguidade entre os arquivos de template e documentação em `templates/`, garantindo clareza na fonte da verdade para novos projetos.

## Critérios de Aceite
1. Templates unificados ou referenciados corretamente, eliminando arquivos redundantes ou documentando explicitamente o propósito de cada template.
2. Documentação em `templates/README.md` atualizada para refletir a estrutura correta e detalhar a finalidade de cada template.
3. Testes existentes executados e aprovados com sucesso (`npm test`).
4. Build executado com sucesso (`npm run build`).

## Verificação
- Rodar `npm test` para garantir que nenhum teste quebra.
- Rodar `npm run build` para garantir que o build compila sem erros.
