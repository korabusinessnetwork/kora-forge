# Spec, Fase 2, Bloco 7: Diff de design em projeto ja materializado

## Escopo

Permitir que, ao alterar o design de um projeto que ja foi materializado, o Forge gere um plano de diff mostrando quais arquivos serao sobrescritos ou criados, exigindo aprovacao antes de tocar no disco novamente.

## Criterios de aceite

1. Projeto materializado que recebe alteracao no Studio gera um plano de geracao com acoes corretas (sobrescrever para tokens e paginas modificadas, pular para o que continua igual).
2. O painel de plano exibe os conflitos e diferencas de design adequadamente.
3. Testes unitarios e de integracao cobrem o diff de design.
4. `npm test` e `npm run build` passam sem erros.

## Auditoria

Cberto por testes no gerador e servico de design, garantindo que o plano reflete o documento de design atualizado.
