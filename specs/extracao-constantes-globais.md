# Especificação: Extração de constantes globais em motor-ia/comum.py

## Objetivo
Centralizar configurações de caminhos, timeouts e diretórios padrão em `motor-ia/comum.py`, evitando strings repetidas e hardcoded em arquivos Python como `gerar_config.py`, `roteador.py`, `relatorio.py` e testes.

## Critérios de Aceite
1. Todas as constantes de caminhos padrão (ex.: vault path) e timeouts migradas para `motor-ia/comum.py`.
2. Scripts do motor de IA atualizados para importar e utilizar as constantes de `comum.py`.
3. Testes unitários executados com sucesso e cobrindo a refatoração.
