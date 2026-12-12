## Spec: Code Splitting das Rotas para Reduzir Bundle Inicial

### 1. Escopo
Implementar code splitting nas rotas do App.jsx usando React.lazy e Suspense para reduzir o tamanho do bundle JavaScript inicial, eliminando o aviso de chunk > 500KB no build.

### 2. Fora de escopo
- Mudar a estrutura de rotas
- Adicionar novas dependências
- Alterar o comportamento de navegação

### 3. Arquivos afetados
- `src/App.jsx` — substituir imports estáticos por React.lazy
- `src/components/layout/LayoutApp.jsx` — adicionar Suspense boundary ao redor do Outlet

### 4. Critérios de aceite
1. Todas as rotas (exceto a raiz) usam React.lazy para carregamento sob demanda
2. Suspense boundary envolve o Outlet no LayoutApp com fallback de carregamento
3. `npm run build` passa sem aviso de chunk > 500KB
4. `npm test` continua passando (1330 testes)
5. Navegação entre rotas funciona normalmente

### 5. Edge cases
- Fallback de carregamento deve ser leve e usar tokens do design system
- Erro no carregamento do chunk deve ser tratado graciosamente (fora de escopo desta rodada, mas não quebrar a navegação)

### 6. Definição de "aprovado sem ressalvas"
Todos os critérios de aceite marcados como sim, sem TODOs pendentes, sem regressão nos testes existentes.