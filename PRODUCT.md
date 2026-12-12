# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Uma pessoa: o dono da Kora, que cria programas novos com frequência. Usa o Forge no próprio
desktop, em sessões longas de trabalho, para tirar uma ideia da cabeça e transformá-la em um
projeto rodando, sem repetir de memória estrutura, decisões e comandos.

## Product Purpose

Bancada local que faz nascer projeto novo no padrão Kora. Presets declarativos ligam etapas,
stack, skills, comandos e critérios de pronto; um wizard preenche um blueprint; um motor
determinístico valida; um runner materializa tudo em disco. Sucesso é o tempo curto entre a
ideia e o dev server do projeto gerado subindo.

## Positioning

O método da Kora (fundação documentada, ADRs, stack padrão, segurança como definição de pronto)
vira software que executa sozinho e de forma determinística: o mesmo blueprint gera sempre o
mesmo projeto. O copiloto de IA é opcional e nunca é engrenagem.

## Operating Context

Roda só em 127.0.0.1, aberto por um link com token de sessão impresso no terminal. Telas:
registro de projetos, novo projeto por menu (preset), página do projeto, wizard por etapas,
Studio (editor visual dos tokens e páginas do projeto gerado), chat com modelos, IA grátis e
cofre de chaves, AutoForge (a IA melhora o próprio Forge numa worktree), Eficiência (custo e
ranking de modelos) e Configurações. Gaveta de ideias global (Ctrl+I).

## Capabilities and Constraints

- Ferramenta local single-user, deliberadamente não multi-tenant (ADR-003). Todo projeto gerado nasce multi-tenant e white-label.
- Stack: React 18, Vite, React Router v6, React Query, CSS Modules com tokens em CSS vars, Zod, Vitest.
- Dois design systems que nunca se misturam: `--forge-*` (a ferramenta) e `--projeto-*` (o projeto em edição no Studio, isolado no PalcoProjeto).
- Todo texto de UI vive em `src/mensagens.js`, em português.
- Custo zero na fase bootstrap: nenhuma dependência paga.

## Brand Commitments

Identidade visual Kora confirmada pelo dono (memory/decisions.md, 2026-09-05) e documentada em
`docs/02_DESIGN_SYSTEM/README.md`: tema escuro por padrão, acento âmbar da forja, densidade alta,
estética de ferramenta de trabalho, com Linear, Raycast e Vercel Dashboard como tom e sem cópia
visual. Nome escrito KORA FORGE.

## Evidence on Hand

Nenhum depoimento, cliente ou métrica pública. Dados exibidos vêm do banco local do usuário.

## Product Principles

1. Intuitividade: o sistema nunca pede o que já sabe; toda pergunta tem default e "padrão Kora" vem primeiro.
2. Determinismo: nenhum fluxo essencial depende de LLM; tudo funciona offline.
3. Estados sempre visíveis: carregando, vazio, erro e sucesso, com a próxima ação no vazio.
4. Prevenção de erro acima de mensagem de erro; dry-run antes de escrever em disco.
5. Segurança como código privilegiado: o Forge escreve arquivos e roda processos.

## Accessibility & Inclusion

Navegável só com teclado (o wizard inteiro), foco sempre visível, alvo mínimo de 32px em
desktop, respeito a `prefers-reduced-motion`.
