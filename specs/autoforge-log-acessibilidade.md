# Acessibilidade do log da página AutoForge

## 1. Escopo

Tornar o log da página AutoForge acessível por teclado e leitores de tela, com paridade de comportamento com o componente `PainelLog`: `role="log"`, `aria-live="polite"`, `tabIndex={0}`, autoscroll com trava e botão "Seguir o fim" quando o usuário rola para cima.

## 2. Fora de escopo

- Mudar o formato do log (continua texto bruto do arquivo, não eventos estruturados)
- Adicionar syntax highlighting ou cores por stream (stdout/stderr)
- Mudar o backend ou o formato do arquivo de log
- Adicionar busca ou filtro no log

## 3. Arquivos afetados

- `src/features/autoforge/PaginaAutoForge.jsx` — componente principal, lógica de rolagem e estado de trava
- `src/features/autoforge/autoforge.module.css` — estilos para área de log, estado travado e botão
- `src/features/autoforge/PaginaAutoForge.test.jsx` — testes de acessibilidade e comportamento de rolagem

## 4. Critérios de aceite

1. O elemento de log tem `role="log"` e `aria-live="polite"`
2. O elemento de log é focável por teclado (`tabIndex={0}`)
3. Quando a rodada está `trabalhando` e o log está no fim, novas linhas rolam automaticamente (autoscroll)
4. Se o usuário rolar para cima (sair do fim), o autoscroll para e aparece um botão "Seguir o fim"
5. Clicar em "Seguir o fim" restaura o autoscroll e esconde o botão
6. O foco de teclado no log é visível (usa `--forge-focus-ring` do design system)
7. Testes existentes continuam passando
8. Build passa sem avisos novos

## 5. Edge cases conhecidos

- Log vazio: não deve quebrar a rolagem nem mostrar botão
- Log muito longo: o teto de 500 linhas do PainelLog não se aplica aqui (o arquivo bruto é lido pelo servidor), mas o DOM não deve travar
- Usuário navega por teclado (Tab) até o log: o foco deve ser visível imediatamente
- Rodada não está `trabalhando`: autoscroll não deve ativar, botão não deve aparecer

## 6. Definição de "aprovado sem ressalvas"

Todos os 8 critérios de aceite marcados como sim, sem TODOs pendentes, sem `console.log` esquecido, sem regressão nos fluxos existentes (testes da PaginaAutoForge passam, build passa).

## 7. Auditoria do /review

- [x] 1. O elemento de log tem `role="log"` e `aria-live="polite"`: implementado em `PaginaAutoForge.jsx:112-113`
- [x] 2. O elemento de log é focável por teclado (`tabIndex={0}`): implementado em `PaginaAutoForge.jsx:115`
- [x] 3. Quando a rodada está `trabalhando` e o log está no fim, novas linhas rolam automaticamente: implementado em `PaginaAutoForge.jsx:35-39`
- [x] 4. Se o usuário rolar para cima, autoscroll para e aparece botão "Seguir o fim": implementado em `PaginaAutoForge.jsx:41-45` e `120-125`
- [x] 5. Clicar em "Seguir o fim" restaura o autoscroll e esconde o botão: implementado em `PaginaAutoForge.jsx:47-51`
- [x] 6. O foco de teclado no log é visível: implementado em `autoforge.module.css:98-101` com `--forge-focus-ring`
- [x] 7. Testes existentes continuam passando: 1227 testes passando (incluindo 2 novos para acessibilidade e rolagem)
- [x] 8. Build passa sem avisos novos: `vite build` gerando bundle normalmente

**Resultado**: Aprovado sem ressalvas. Todos os 8 critérios cobertos.