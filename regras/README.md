# Regras

O catálogo do motor determinístico. Regra é dado, nunca código (**ADR-004**, padrão P-08).
Criar regra nova é criar um arquivo aqui, sem tocar no código do Forge.

Contrato completo em `docs/03_REGRAS_DE_NEGOCIO/motor-de-regras.md`. Toda regra é validada por
`shared/schemas/regra.js` no boot: regra fora do contrato derruba o Forge em vez de subir pela
metade.

| Campo | Papel |
|---|---|
| `severidade` | `info`, `aviso` ou `bloqueio`. Só bloqueio impede a materialização |
| `resolucao` | `automatica` quando o gerador cuida sozinho (o hit nasce resolvido), `humana` quando alguém precisa decidir |
| `dispensavel` | Se o usuário pode dispensar com justificativa. Regra de resolução automática nunca é dispensável |
| `quando` | Condição sobre o contexto, com os operadores documentados. Nenhuma expressão é avaliada em runtime |
| `efeitos` | O que a regra pede ao gerador e ao plano de segurança |
| `etapa` e `campo` | Onde o aviso aparece no wizard, junto do que o causou |

Regra sem teste não entra no catálogo: cada uma tem um contexto que dispara e um que não dispara
em `shared/regras.test.js`.

## Regras Ativas no Catálogo

Abaixo estão listadas automaticamente todas as regras ativas na pasta `regras/`:

- `arq-auth-exige-rota-protegida.json`
- `arq-multitenant-obrigatorio.json`
- `arq-offline-first.json`
- `custo-servico-pago.json`
- `doc-fundacao-obrigatoria.json`
- `qa-funcao-pura-com-teste.json`
- `seg-bind-localhost.json`
- `seg-dado-pessoal-lgpd.json`
- `seg-pagamento-exige-edge-function.json`
- `seg-rls-obrigatorio.json`
- `seg-runner-ferramenta-ausente.json`
- `seg-service-role-no-front.json`
- `seg-token-sessao-local.json`
- `seg-whitelist-comandos.json`
- `seo-meta-obrigatorio.json`
- `ux-tem-ui-exige-design-system.json`
