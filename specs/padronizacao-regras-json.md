# Especificação: Padronização de formatação em arquivos JSON de regras

## Objetivo
Padronizar a formatação de todos os arquivos JSON localizados na pasta `regras/` com indentação uniforme de 2 espaços e ordenação consistente de chaves, além de atualizar o arquivo `regras/README.md` com a listagem automatizada ou indexada de todas as regras ativas.

## Escopo
- Todos os arquivos `.json` na pasta `regras/`.
- O arquivo `regras/README.md`.
- Verificação de validade de todos os JSONs gerados.

## Critérios de Aceite
1. Todos os arquivos em `regras/` formatados com padrão unificado de 2 espaços.
2. JSON válido validado por linter/script.
3. `regras/README.md` atualizado listando claramente todas as regras ativas.
4. Testes (`npm test`) e build (`npm run build`) passando sem erros.
