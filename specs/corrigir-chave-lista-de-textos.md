# Spec: Corrigir chave de ListaDeTextos

## Objetivo
Corrigir bug no componente `ListaDeTextos` onde o uso de `key={indice}` causa dessincronização entre DOM e estado React quando itens são removidos do meio da lista.

## Contexto
`ListaDeTextos` é um atom usado em múltiplas etapas do wizard (Escopo: personas, não-objetivos; Arquitetura: stack) e em outros componentes (EditorEntidades, PainelTokens). Ele renderiza uma lista editável onde o usuário pode adicionar, editar e remover itens.

Atualmente usa `key={indice}` no `.map()`, o que funciona apenas se itens são apenas adicionados ao final. Ao remover item do meio, o React reutiliza nós DOM incorretos: o valor exibido no input não corresponde ao estado.

## Critérios de Aceite
1. **Teste de regressão**: Adicionar 3 itens, editar o do meio, remover o primeiro -> o item editado mantém seu valor correto na tela.
2. **API inalterada**: Callers continuam passando e recebendo `string[]` (zero breaking changes).
3. **Todos os testes passam**: `npm test` (1386 testes) e `npm run build` verdes.
4. **Foco preservado**: Editar um item não perde foco do input (a chave não muda ao editar).

## Escopo
- Arquivo: `src/components/shared/ListaDeTextos/ListaDeTextos.jsx`
- Teste: `src/components/shared/ListaDeTextos/ListaDeTextos.test.jsx` (adicionar caso que expõe o bug)

## Fora do Escopo
- Mudar `Campo`, `Selecao` ou outros atoms.
- Refatorar callers de `ListaDeTextos`.

## Detalhes Técnicos

### Estado Interno
Converter `itens: string[]` recebido via props para array de objetos internos:
```js
const [itensInternos, setItensInternos] = useState(() =>
  itens.map((value) => ({ id: crypto.randomUUID(), value }))
);
```

### Sincronização com Props
Quando `itens` prop muda (ex: pai fez reset), reconciliar preservando IDs existentes:
```js
useEffect(() => {
  setItensInternos((atual) => {
    const mapa = new Map(atual.map((item) => [item.value, item.id]));
    return itens.map((value) => ({
      id: mapa.get(value) ?? crypto.randomUUID(),
      value,
    }));
  });
}, [itens]);
```

### Handlers
- `adicionar`: cria `{ id: crypto.randomUUID(), value: texto }`
- `remover`: filtra por `id`
- `alterar`: atualiza `value` mantendo `id`

### onChange para o Pai
Converter de volta para `string[]`:
```js
onChange(itensInternos.map((item) => item.value));
```

### Key no Render
```jsx
<li key={item.id}>
```

## Verificação Manual
1. Abrir wizard → etapa Escopo
2. Adicionar "a", "b", "c"
3. Editar "b" para "b-editado"
4. Remover "a" (primeiro)
5. Verificar que "b-editado" e "c" aparecem corretamente