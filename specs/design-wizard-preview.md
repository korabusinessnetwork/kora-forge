# Spec: Preview visual do design na etapa Design do wizard

## 1. Escopo
Adicionar um preview visual compacto na etapa Design do wizard que mostre o estado atual do design do projeto (se está usando o padrão Kora ou um design salvo) com as cores e tipografia principais, para que o usuário veja imediatamente como o projeto vai ficar sem precisar abrir o Studio.

## 2. Fora de escopo
- Não alterar o Studio nem o serviço de design
- Não criar novo endpoint de API
- Não mudar a lógica de materialização
- Não adicionar edição de tokens no wizard

## 3. Arquivos afetados
- `src/features/wizard/etapas/Design.jsx` — componente principal da etapa
- `src/features/wizard/etapas/Design.module.css` — estilos do preview
- `src/services/design.js` — possivelmente adicionar função para obter preview do design (se não existir)
- `src/mensagens.js` — textos para o novo preview

## 4. Critérios de aceite
1. A etapa Design mostra um card de preview com as cores principais (fundo, superfície, texto, acento) do design atual do projeto
2. Se o projeto tem design salvo, o preview usa os tokens salvos; se não tem, usa o padrão Kora
3. O preview mostra um texto de exemplo com a tipografia do projeto (tamanho md, fonte UI)
4. O botão "Abrir o Studio" continua funcionando igual
5. O texto "Usar o padrão Kora" aparece quando há design salvo, permitindo voltar ao padrão
6. O componente não quebra se o serviço de design falhar (estado de erro gracioso)
7. Testes cobrem: preview com design salvo, preview com padrão Kora, estado de carregamento, estado de erro
8. `npm test` e `npm run build` passam sem warnings novos

## 5. Edge cases conhecidos
- Projeto sem design salvo (usa padrão Kora)
- Serviço de design retorna erro (mostra fallback visual com padrão Kora + aviso)
- Design salvo mas incompleto (alguns tokens faltando - usa padrão para os faltantes)
- Projeto arquivado (etapa não acessível, mas componente não deve quebrar)

## 6. Definição de "aprovado sem ressalvas"
Todos os critérios de aceite marcados como sim, sem TODOs pendentes, sem `console.log` esquecido, sem regressão nos fluxos existentes, testes e build verdes.