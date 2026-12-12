---
tipo: spec
projeto: kora-forge
data: 2026-12-12
origem: blindagem de validação de caminhos em templates e workspace
---

# Especificação Técnica: Blindagem de Validação de Caminhos em Templates

## Objetivo
Garantir validação rigorosa contra tentativas de path traversal (caminhos contendo `..`, absolutos ou maliciosos) durante a resolução de caminhos de arquivos em templates e escrita no workspace.

## Critérios de Aceite
1. Função de cópia ou resolução de caminhos de template/arquivos utiliza `resolverNoWorkspace` e `garantirDentro` para verificação assertiva de caminho seguro.
2. Teste unitário cobrindo tentativas de path traversal em caminhos de arquivos de templates / materialização validado com sucesso via Vitest.
3. Manutenção da compatibilidade com os testes existentes e integridade do harness.
