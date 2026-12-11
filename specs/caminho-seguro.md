# Spec: Validação de Caminho Seguro

## Objetivo
Criar utilitário robusto para validação e prevenção de path traversal nas manipulações de arquivos do Kora Forge.

## Critério de Aceite
- `validarCaminhoSeguro` resolve caminhos relativos corretamente dentro da base.
- Lança erro com código `FORGE_PATH_FORBIDDEN` quando o alvo escapa da base.
- Possui cobertura completa via testes unitários com Vitest.
