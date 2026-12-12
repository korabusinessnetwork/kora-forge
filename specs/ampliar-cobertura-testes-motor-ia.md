# Spec: Ampliação da cobertura de testes para o motor IA

## Contexto
O arquivo `motor-ia/testes/test_motor.py` cobre apenas casos básicos de roteamento (`classificar`) e configuração, deixando cenários de falha de API sem asserções. O `roteador.py` tem tratamento de exceções genéricas sem validação do comportamento de fallback.

## Objetivo
Adicionar testes que cubram:
1. Cenários de falha de API no roteador (timeout, cota esgotada, chave inválida, modelo inexistente, pedido grande demais, fila esgotada)
2. Comportamento de fallback quando toda a fila de uma área falha
3. Lógica de bloqueio de cota diária e por minuto
4. Classificação de erros (`_classe_erro`, `_segundos_ate_voltar`)
5. Roteamento para `@grande` quando pedido excede limite
6. Log de sucesso e falha (`_registrar`)
7. Filtro de deployments bloqueados (`async_filter_deployments`)

Meta de cobertura: >80% do `roteador.py`.

## Critérios de aceite
- [ ] Adicionado teste para cenário de falha de API no roteador (timeout)
- [ ] Adicionado teste para cota diária esgotada (429/quota)
- [ ] Adicionado teste para chave inválida (401/403)
- [ ] Adicionado teste para modelo inexistente (404)
- [ ] Adicionado teste para pedido grande demais (413)
- [ ] Adicionado teste para fila esgotada (no deployments available)
- [ ] Adicionado teste para classificação de erro genérico ("outro")
- [ ] Adicionado teste para parsing de retry delay (_segundos_ate_voltar)
- [ ] Adicionado teste para bloqueio de cota (_carregar_bloqueios, _salvar_bloqueios, _bloqueia)
- [ ] Adicionado teste para roteamento @grande (async_pre_call_hook com modelo grande)
- [ ] Adicionado teste para log de sucesso e falha (_registrar)
- [ ] Adicionado teste para filtro de deployments bloqueados (async_filter_deployments)
- [ ] Cobertura de testes do roteador superior a 80%
- [ ] Todos os testes existentes continuam passando

## Escopo
Pequeno - apenas adição de testes em `motor-ia/testes/test_motor.py`.

## Riscos
Baixo - apenas testes, sem mudança de comportamento de produção.