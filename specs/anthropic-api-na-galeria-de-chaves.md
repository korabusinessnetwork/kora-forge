# Chave da API Claude na galeria

## 1. Escopo

Adicionar um cartão “Claude API (Anthropic)” à galeria de provedores para cadastrar, testar sob ação explícita e remover uma chave Anthropic pelo cofre existente, sem habilitar chamadas de geração nem incluí-la nas filas atuais do motor.

## 2. Fora de escopo

- Enviar mensagens, prompts, completions ou qualquer chamada de geração à API Anthropic.
- Adicionar modelos Anthropic às filas, perfis, recomendações, copiloto ou AutoForge.
- Passar `ANTHROPIC_API_KEY` ao ambiente do motor local enquanto o Forge não oferecer uma função de uso explícita.
- Ativar o copiloto, iniciar o motor ou testar a chave automaticamente ao cadastrar ou reiniciar o Forge.
- Alterar preços, limites, teto mensal ou catálogo de modelos e eficiência.
- Criar outro cofre, tabela, migration ou caminho de persistência de segredo.
- Expor a chave, ou parte dela, à UI, resposta da API, log, evento ou relatório.

## 3. Arquivos afetados

Prováveis modificações:

- `shared/ia/provedores.json`
- `shared/ia/detectar.js`
- `shared/ia/detectar.test.js`
- `shared/ia/ranking.js`
- `shared/ia/ranking.test.js`
- `server/modules/motorIa/chaves.js`
- `server/modules/motorIa/conexoes.js`
- `server/modules/motorIa/conexoes.test.js`
- `server/modules/motorIa/servico.js`
- `server/modules/motorIa/servico.test.js`
- `server/modules/motorIa/rotas.test.js`
- `src/features/ia/PaginaIa.test.jsx`
- `src/mensagens.js`
- `docs/07_APIS/README.md`
- `docs/08_DECISOES/adr-013-fusao-com-ia-gratis.md`
- `memory/decisions.md`

O serviço e os componentes atuais da galeria devem ser reutilizados. Nenhuma migration é prevista.

## 4. Critérios de aceite

1. A página IA lista um cartão chamado “Claude API (Anthropic)” com link oficial para criar a chave, instrução clara e indicação de que o uso de geração é pago.
2. O cartão permite cadastrar uma chave pelo mesmo fluxo dos demais provedores, usando o cofre existente e sem mostrar o valor depois do salvamento.
3. A colagem geral reconhece o formato de chave Anthropic suportado pelo catálogo; o cadastro pelo cartão continua disponível se o formato mudar.
4. Chaves duplicadas são identificadas sem criar nova conexão, e chaves podem ser removidas pelo fluxo existente.
5. A resposta de listagem mostra somente alias, estado e data de teste; nenhuma rota serializa a chave ou parte dela.
6. Salvar, listar ou reiniciar o motor não faz chamada de geração à Anthropic, não ativa o copiloto e não encaminha `ANTHROPIC_API_KEY` ao ambiente do motor.
7. A chave não é incluída em `shared/ia/plano.json`, filas de roteamento, recomendações ou perfis de eficiência.
8. Se o dono clicar explicitamente em “Testar”, a verificação usa o endpoint de listagem de modelos da Anthropic e os cabeçalhos exigidos pelo provedor; não envia prompt nem cria completion.
9. Não existe teste automático da chave no cadastro, no boot ou ao ligar o motor.
10. Cadastrar, testar ou remover somente uma chave Anthropic não marca o motor local como pendente; mudanças em outros provedores continuam marcando-o normalmente.
11. Chave com cofre trancado segue o erro padrão existente e não é salva parcialmente.
12. Testes cobrem detecção por prefixo, cadastro/persistência cifrada, remoção, ausência da chave nas respostas, exclusão do ambiente do motor e cabeçalhos/URL da verificação explícita.
13. `npm test` e `npm run build` passam sem exigir chave real ou conexão externa.
14. A documentação deixa explícito que cadastrar a chave não habilita uso de Claude; integração de geração será uma tarefa futura, com decisão de custo e opt-in próprios.

## 5. Edge cases conhecidos

- Cofre inexistente ou trancado.
- Chave Anthropic já cadastrada, colada novamente ou inserida manualmente no cartão.
- Formato futuro de chave que não corresponda ao prefixo reconhecido.
- Chave revogada, inválida, sem permissão ou falha de rede durante o teste explícito.
- Provedor indisponível ou resposta HTTP inesperada no teste.
- Motor ligado quando a chave é cadastrada: a alteração não deve tornar a chave acessível ao processo nem mudar o roteamento.
- A UI atualiza o status do teste sem exibir detalhes que revelem o segredo.
- Usuário interpreta “chave cadastrada” como “Claude já está sendo usado”; a interface deve distinguir cadastro de integração ativa.

## 6. Definição de "aprovado sem ressalvas"

O cartão Claude pode guardar, testar somente sob clique e remover a chave pelo cofre, sem expô-la, encaminhá-la ao motor ou realizar geração paga; todos os critérios estão cobertos por testes e a suíte e o build passam.
