# Fase 2, bloco 6, exportação para o gerador

## Escopo

Fazer o plano consumir o `design_document` ativo: tokens escolhidos substituem os defaults em
`tokens.css`; cada página vira JSX e CSS Module; `App.jsx` recebe as rotas. Sem documento, o
plano da Fase 1 continua byte a byte igual. Diff de projeto já materializado fica no bloco 7.

## Critérios de aceite

1. Documento salvo altera os tokens canônicos do arquivo gerado.
2. Página, região e componente do catálogo geram arquivos JSX, com props escapadas antes de entrar
   no fragmento; páginas viram rotas na ordem do documento.
3. Arquivos do design aparecem no plano com `template: studio-design`, portanto passam pelo mesmo
   dry-run, conflito e runner dos demais arquivos.
4. Mesmo documento produz o mesmo plano; nenhum documento preserva o fluxo existente.

## Auditoria

`server/modules/gerador/gerador.test.js` → “documento do Studio troca tokens e gera rota e
esqueleto de cada página” cobre os critérios 1 a 3, incluindo escape JSX e duas rotas. Os testes
existentes “gerar duas vezes produz exatamente o mesmo plano” e “nenhum placeholder sobra” cobrem
o critério 4 no caminho sem design. Validação final pendente de suíte e build.
