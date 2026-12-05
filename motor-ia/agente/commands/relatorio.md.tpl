---
description: Gera o relatório de logs (cada ação sua e cada chamada de API) e analisa os seus próprios erros
---

Período opcional em dias (padrão 7): $ARGUMENTS

Você vai analisar **os seus próprios erros**, a partir do log de tudo o que fez.

1. Rode o gerador (use exatamente este comando):
   `{{PYTHON}} {{MOTOR}}/relatorio.py --dias <N>`
   (N = $ARGUMENTS ou 7).
2. Leia `{{IA_HOME}}/logs/RELATORIO.md` inteiro.
3. Para cada **erro recorrente** e cada **API com falha alta**, diga em uma linha:
   causa provável → o que você passa a fazer diferente.
4. Para cada erro marcado **sem lição** ou **repetiu depois da lição**, escreva a lição no vault
   seguindo o formato e o filtro de qualidade do REGRAS.md (tag `#erro-recorrente`). Se uma lição
   existente não funcionou, reescreva-a mais concreta e marque a antiga como substituída.
5. Para APIs: se um modelo falha muito numa área por motivo que não é cota diária, **proponha**
   (não aplique) a mudança de posição no plano de chaves (`shared/ia/plano.json` do Kora Forge),
   com o número que justifica, e registre como lição com a tag `#roteamento`.
6. Termine com: o que foi gravado no vault, e as propostas de mudança no plano esperando o ok.
