# 02, Design System

> **Regra que não pode ser quebrada:** existem **dois** design systems neste produto e
> eles nunca se misturam (padrão P-06).
>
> - `--forge-*`: a aparência da ferramenta. Fixa, definida aqui.
> - `--projeto-*`: a aparência do projeto que o usuário está criando, editada no Studio e exportada no blueprint.
>
> Componente do Forge nunca lê token de projeto. Preview do Studio roda em container
> isolado, com os tokens do projeto, e não vaza estilo para a UI da ferramenta.

## Princípio aplicado

Intuitividade (princípio nº 1). Densidade alta de informação, mas hierarquia clara.
Ferramenta de trabalho para sessões longas em desktop, não vitrine.

## Tokens do Forge

### Cor (tema escuro, padrão)

| Token | Valor | Uso |
|---|---|---|
| `--forge-bg` | `#0E0F12` | fundo da aplicação |
| `--forge-surface` | `#16181D` | painéis e cartões |
| `--forge-surface-2` | `#1D2026` | elementos elevados, popover |
| `--forge-border` | `#282C34` | divisórias |
| `--forge-text` | `#E8EAED` | texto primário |
| `--forge-text-muted` | `#9AA0A9` | texto secundário |
| `--forge-accent` | `#F2A65A` | ação primária, marca da forja |
| `--forge-accent-weak` | `#3A2A18` | fundo de destaque |
| `--forge-success` | `#4CAF7D` | comando concluído |
| `--forge-warning` | `#E0B341` | aviso do motor de regras |
| `--forge-danger` | `#E0574A` | erro, ação destrutiva |
| `--forge-info` | `#5B9BD5` | dica, sugestão do copiloto |
| `--forge-sidebar` | `#111317` | segunda camada neutra: barra lateral |
| `--forge-surface-3` | `#252931` | hover de elemento elevado, contador |
| `--forge-border-strong` | `#383D47` | borda em hover, tracejado de vazio, scrollbar |
| `--forge-text-subtle` | `#858B95` | texto terciário (≥4.5:1 sobre `bg`, `surface` e `surface-2`; nunca sobre `surface-3`) |
| `--forge-accent-hover` | `#F6B878` | hover da ação primária e de link |
| `--forge-on-accent` | `#1A1206` | texto sobre o acento |
| `--forge-success-weak` / `warning-weak` / `danger-weak` / `info-weak` | `#15281E` / `#2C2412` / `#2E1614` / `#15212D` | fundo tingido de selo e aviso, sempre com o texto no tom cheio |
| `--forge-danger-hover` | `#E86D61` | hover da ação destrutiva |
| `--forge-overlay` | `rgba(6,7,9,.72)` | fundo atrás de gaveta e diálogo |

Tema claro entra na Fase 5 (ver `docs/09_BACKLOG/README.md`) e usa os mesmos nomes de token com outros valores.
Nenhum componente pode ter cor fora de token.

### Tipografia

| Token | Valor |
|---|---|
| `--forge-font-ui` | `Inter, "Segoe UI", system-ui, sans-serif` |
| `--forge-font-mono` | `"JetBrains Mono", "Cascadia Code", monospace` |
| `--forge-text-xs` | `12px / 16px` |
| `--forge-text-sm` | `13px / 20px` |
| `--forge-text-md` | `15px / 24px` |
| `--forge-text-lg` | `20px / 28px` |
| `--forge-text-xl` | `28px / 36px` |

No CSS, tamanho e altura de linha são tokens separados: `--forge-text-*` e `--forge-leading-*`.

Mono é obrigatório em: caminho de arquivo, comando, log, nome de tabela, chave de env.

### Espaçamento, raio, sombra, motion

| Token | Valor |
|---|---|
| `--forge-space-1` a `--forge-space-8` | `4, 8, 12, 16, 24, 32, 48, 64` px |
| `--forge-radius-sm / md / lg` | `4 / 8 / 14` px |
| `--forge-shadow-1` | `0 1px 2px rgba(0,0,0,.4)` |
| `--forge-shadow-2` | `0 8px 24px rgba(0,0,0,.5)` |
| `--forge-motion-fast` | `120ms ease-out` |
| `--forge-motion-base` | `200ms ease-out` |
| `--forge-focus-ring` | `0 0 0 2px var(--forge-bg), 0 0 0 4px var(--forge-accent)` |
| `--forge-shadow-3` | `0 24px 64px rgba(0,0,0,.6)`: gaveta e diálogo |
| `--forge-ease-out` / `--forge-motion-enter` | `cubic-bezier(.16,1,.3,1)` / `240ms` com essa curva: entrada de painel |
| `--forge-radius-pill` | `999px`: selo e contador |
| `--forge-control-sm / md / lg` | `28 / 32 / 40` px de altura de controle |
| `--forge-sidebar-width`, `--forge-topbar-height` | `232`, `48` px |
| `--forge-content-width`, `--forge-content-narrow` | `1080`, `640` px; Studio, Chat e AutoForge usam a largura inteira |
| `--forge-measure` | `68ch`: largura máxima de parágrafo |
| `--forge-tracking-tight` | `-0.015em` em `h1` e `h2` |
| `--forge-z-sticky / overlay / toast` | `10 / 100 / 200` |

A guarda `src/styles/tokens.test.js` falha se algum `var(--forge-*)` usado no front não existir em
`tokens.css`: nome errado de token não quebra build, só apaga a declaração em silêncio.

### Ícones

Um conjunto só, desenhado para o Forge, em `src/components/shared/Icone/`: grade 24, traço 1.75,
pontas arredondadas, cor por `currentColor`. Decorativo por padrão (`aria-hidden`); com `rotulo`
vira imagem com nome. Emoji ou glifo Unicode no lugar de ícone não entra.

### Padrões de composição

- **Sem eyebrow.** Rótulo pequeno em caixa alta acima de título não entra. Exceção: o contador de
  progresso do wizard (`etapa x de y`), que carrega informação (regra 10).
- **Sem barra lateral colorida em caixa** (borda de um lado só). Estado vai por borda inteira,
  fundo tingido (`*-weak`) ou ícone na frente.
- **Cartão não aninha cartão.** Dentro de painel, separação é por divisória ou espaço.
- **Vazio** é caixa tracejada (`--forge-border-strong`) com a próxima ação dentro.
- **Navegação**: barra lateral (`--forge-sidebar`) com ícone + rótulo; topo com trilha do projeto
  ativo e o estado da API local. Abaixo de 860px a barra vira só ícones.

Animação é funcional (mostrar de onde algo veio, indicar progresso). Nada decorativo.
Respeitar `prefers-reduced-motion`.

## Regras de UI

1. **Uma etapa, uma tela.** Nunca duas perguntas grandes competindo pela atenção.
2. **Todo campo tem default visível** e a opção "usar o padrão Kora" vem primeiro.
3. **Todo campo tem microtexto** dizendo o que ele afeta no resultado, por exemplo "isso vira o nome da pasta e o slug do repositório".
4. **Quatro estados obrigatórios** em todo componente que carrega dado: carregando, vazio, erro, sucesso. Vazio nunca é tela em branco, sempre traz a próxima ação.
5. **Ação destrutiva** é vermelha, exige confirmação e diz exatamente o que será afetado.
6. **Log ao vivo** é sempre visível durante execução, com opção de parar. Nunca spinner mudo.
7. **Aviso do motor de regras** aparece perto do campo que o causou, não em uma lista no fim.
8. Alvo de clique mínimo de 32px de altura em desktop.
9. Foco de teclado sempre visível. O wizard inteiro é navegável só com teclado.
10. **Progresso sempre com número.** Barra de progresso vem com "x de y", e estimativa de término é rotulada como estimativa, com a base de cálculo no microtexto.

## Tokens do projeto (editados no Studio)

O Studio edita um conjunto paralelo, que **não** afeta a UI do Forge e que é exportado
para o projeto gerado como `src/styles/tokens.css`.

**O nome canônico é o do arquivo gerado** (ADR-009): `--cor-fundo`, `--cor-acento`,
`--fonte-ui`, `--espaco-1`, `--raio-md`, e assim por diante. São os mesmos nomes que os
cinco templates já consomem, e o documento de design grava `tokens.cor.fundo`,
`tokens.espaco[0]`, `tokens.fonte.ui`.

**Dentro do Forge, o preview usa um alias**, para não disputar espaço com `--forge-*`
(P-06). A regra é mecânica, e não uma segunda lista de nomes:

```
--cor-fundo   →   --projeto-cor-fundo
--espaco-1    →   --projeto-espaco-1
```

`aliasDePreview()` em `shared/schemas/design.js` é a regra, e `listarTokens()` devolve
`caminho`, `variavel` e `alias` de cada token. Segunda tabela de nomes seria uma segunda
coisa para sair de sincronia, e o preview passaria a mentir sem ninguém perceber.

Os grupos, todos editáveis no `PainelTokens`:

| Grupo | Tokens |
|---|---|
| Cor | `fundo`, `superficie`, `borda`, `texto`, `texto-secundario`, `acento`, `sucesso`, `aviso`, `perigo` |
| Cor no tema escuro | os cinco que o bloco `prefers-color-scheme: dark` sobrescreve |
| Fonte | `ui`, `mono` |
| Texto e altura | `xs` a `xl`, tamanho e entrelinha separados |
| Espaço | `--espaco-1` a `--espaco-8` |
| Raio | `sm`, `md`, `lg` |
| Sombra | `--sombra-1`, `--sombra-2` |
| Motion | `rapido`, `base` |

`--anel-foco` fica **fora** do painel: é composto de `--cor-fundo` e `--cor-acento`, e
editá-lo direto deixaria o arquivo gerado internamente incoerente.

Regra herdada do padrão Kora: no projeto gerado, esses tokens vêm do tenant em tempo de
execução, nunca hardcodados. O Studio produz o **default** do tenant, não uma marca fixa.

### Como a zona do projeto fica isolada

Tudo que mostra a cara do projeto roda dentro do `PalcoProjeto`, um container que declara
fundo, cor e fonte a partir dos tokens do projeto, em vez de herdar os da ferramenta. Os
valores entram como custom properties no próprio elemento, porque são dado em tempo de
execução e não têm como sair de arquivo estático; é a **única** exceção à regra de nada de
estilo inline, e ela vive em um arquivo só.

A zona do projeto é `src/components/studio/PreviewProjeto/` mais `src/components/studio/itens/`:
a amostra de tokens e os renderizadores dos itens do catálogo, que o canvas desenha. O palco
é o chão dos dois, para não existirem dois lugares onde o preview pode passar a mentir.

A guarda `src/components/studio/namespaces.test.js` varre os dois sentidos: nada de
`--forge-*` dentro da zona, nada de `--projeto-*` fora dela, e nenhum arquivo da zona
escrevendo em `:root`, `html` ou `body`.

A moldura de seleção que o canvas desenha em volta de cada nó é da **ferramenta**, não do
projeto: ela mora em `CanvasStudio/`, em `--forge-*`. Os dois namespaces se encostam em uma
linha só, a que renderiza o item dentro do envoltório.
