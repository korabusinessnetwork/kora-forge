# Escritório visual de subagentes do AutoForge

## 1. Escopo

Substituir a cena simplificada do escritório por uma planta original em cartoon (SVG local), inspirada na referência enviada, exibida em uma página dedicada aberta pelo botão "Ver os Agentes Rodando", que mostre personagens humanos animados para cada subagente real do AutoForge e para o agente principal, e identifique, em tempo real, o papel, a tarefa e o estado de cada um.

## 2. Fora de escopo

- Exibir personagens fictícios, ou apresentar o agente principal como se fosse um subagente.
- Obrigar a criação de subagentes quando o trabalho for único, sequencial ou não puder ser dividido com segurança.
- Permitir que subagentes editem arquivos concorrentes sem isolamento e propriedade exclusiva.
- Alterar o fluxo de aprovação, merge, descarte ou reinício do AutoForge.
- Persistir o histórico de atividade dos subagentes depois que uma rodada termina ou é interrompida.
- Usar geração de imagens, serviços externos, dependências pagas ou modelos fora do motor de IA já configurado.
- Criar uma cena 3D ou fotográfica; os personagens devem parecer humanos dentro da estética cartoon em SVG local.

## 3. Arquivos afetados

Prováveis modificações:

- `src/features/autoforge/Escritorio.jsx`
- `src/features/autoforge/escritorio.module.css`
- `src/features/autoforge/Escritorio.test.jsx`
- `src/features/autoforge/PaginaAutoForge.jsx`
- `src/features/autoforge/PaginaAutoForge.test.jsx`
- `src/features/autoforge/PaginaAgentesAutoForge.jsx`
- `src/features/autoforge/PaginaAgentesAutoForge.test.jsx`
- `src/features/autoforge/pagina-agentes.module.css`
- `src/App.jsx`
- `src/services/autoforge.js`
- `shared/schemas/autoforge.js`
- `server/modules/autoforge/servico.js`
- `server/modules/autoforge/servico.test.js`
- `server/modules/autoforge/subagentes.js`
- `server/modules/autoforge/subagentes.test.js`
- `server/modules/autoforge/rotas.js`
- `src/mensagens.js`
- `docs/08_DECISOES/adr-014-autoforge.md`
- `specs/autoforge.md`
- `memory/decisions.md`

Possíveis novos arquivos locais para a arte original em cartoon:

- `src/features/autoforge/assets/escritorio-cartoon.svg`
- `src/features/autoforge/assets/subagentes-cartoon.svg`

Não deve ser necessária migration: a atividade é temporária e pertence somente à rodada em execução.

## 4. Critérios de aceite

1. A cena atual é substituída por um escritório em planta, com salas, áreas de trabalho e circulação visualmente distintas, seguindo a composição da referência sem copiá-la literalmente.
2. O cenário e os personagens são originais, locais ao projeto e em cartoon (SVG, sem geração externa); os personagens têm silhueta humana reconhecível e ciclo de caminhada visível.
3. Há exatamente um personagem para cada subagente real ativo reportado pelo OpenCode, além de um personagem próprio do agente principal, claramente identificado como tal; não há personagens decorativos apresentados como agentes.
4. O AutoForge delega partes independentes a subagentes reais quando a tarefa permitir, respeitando o padrão existente de isolamento, dependências e propriedade exclusiva de arquivos.
5. Se o trabalho não for paralelizável ou nenhum subagente estiver ativo, a interface informa isso claramente, mostra o agente principal trabalhando e não inventa bonecos nem atividade.
6. Cada personagem ativo exibe um identificador legível do papel ou subagente, um resumo curto da tarefa atual e um estado observável, como trabalhando, aguardando ou concluído.
7. Papel, tarefa e estado dos subagentes vêm de eventos reais de início, atualização e encerramento do subagente; o agente principal usa o estado real da rodada. O sistema não deduz atividade de texto genérico nem de animações.
8. A interface atualiza a atividade durante a rodada em até quatro segundos após receber um evento do runtime.
9. A posição e animação correspondem ao estado recebido: agentes trabalhando podem caminhar entre áreas; agentes aguardando ficam parados; agentes encerrados deixam de ser apresentados como ativos.
10. A página diferencia visual e textualmente: escritório sem rodada, rodada ativa sem subagentes, atividade indisponível e erro ao carregar os dados.
11. A atividade também está disponível como texto acessível fora da ilustração, com anúncios de atualização apropriados; cor e movimento não são os únicos meios de comunicar estado.
12. `prefers-reduced-motion` desativa a caminhada sem ocultar nem alterar o estado textual dos agentes.
13. Textos de tarefa são limitados, apresentados como texto seguro e não expõem prompts completos, saída de ferramenta, segredos ou conteúdo de arquivos.
14. A lista e a cena continuam utilizáveis em telas estreitas e quando há vários subagentes, sem sobreposição que impeça ler nome, tarefa ou estado.
15. O estado temporário dos subagentes é limpo ao terminar ou interromper a rodada e não aparece como atividade ativa depois de um reinício.
16. Testes cobrem eventos de início, atualização e término, eventos incompletos ou divididos entre blocos, ausência de subagentes, erros de telemetria, renderização dos estados e movimento reduzido.
17. A UI usa CSS Modules e tokens `--forge-*`, não adiciona dependências ou chamadas externas e preserva os fluxos existentes do AutoForge.
18. `npm test` e `npm run build` passam.
19. A tela principal do AutoForge tem o botão "Ver os Agentes Rodando", que abre uma página dedicada com o escritório ampliado e uma ação clara para voltar ao AutoForge.

## 5. Edge cases conhecidos

- A rodada está ativa, mas o agente principal ainda não iniciou nenhum subagente.
- O trabalho é pequeno ou sequencial e não deve ser dividido.
- O OpenCode encerra uma tarefa entre duas atualizações da tela.
- Eventos chegam repetidos, fora de ordem ou divididos entre blocos JSON.
- Um subagente falha, fica aguardando uma ferramenta ou termina sem enviar um resumo de tarefa.
- O runtime não fornece um evento estruturado suficiente para identificar um subagente; a tela não deve inventar uma atividade como fallback.
- O rótulo de tarefa é longo, contém quebras de linha ou inclui conteúdo sensível.
- Há muitos subagentes ativos para caberem simultaneamente na planta.
- O servidor reinicia enquanto uma rodada ou subagente está ativo.
- O navegador está offline, em tela estreita ou com movimento reduzido habilitado.
- Uma tarefa paralela não pode ser isolada em worktree ou ter arquivos de propriedade exclusiva; nesse caso, ela não pode editar concorrentemente.

## 6. Definição de "aprovado sem ressalvas"

Todos os critérios de aceite estão verificados; cada figura corresponde a um subagente real e sua atividade vem de telemetria do runtime, sem colisão de trabalho, vazamento de conteúdo ou regressão no AutoForge, e os testes e o build passam.
