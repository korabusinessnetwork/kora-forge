# ADR-013, Fusão com o IA Grátis: motor de IA local, gratuito e com fila de provedores

**Status**: Aceito em 2026-12-09, quando o dono pediu para unificar e rodar como um app só
**Data**: 2026-12-05
**Decisores**: Matheus Bonato
**Supersede**: nenhum. Complementa o ADR-004 (copiloto opcional), o ADR-006 (cofre) e o ADR-008
(harness), e usa o critério do ADR-010 (capacidades próprias). A decisão sobre memória Obsidian
na seção 6 foi supersedida pelo ADR-015.

---

## Contexto

Em paralelo ao Forge nasceu o **IA Grátis** (`D:\projetos\iagratis`), um sistema local e portátil que:

- roda um proxy LiteLLM em `127.0.0.1:4000` com **dezenove provedores de IA gratuitos ou com crédito**
  (Groq, Gemini, OpenRouter, Cerebras, Mistral, GitHub Models e outros), organizados num **plano de
  chaves por área** (frontend, design, backend, dados, revisão, docs, agente): melhor modelo primeiro,
  pior por último, descendo quando a cota grátis acaba;
- tira da fila, até o horário de volta informado pelo provedor, o modelo que esgotou a cota diária;
- roteia cada passo de um agente para a área certa (`.css` → frontend, `.sql` → dados, traceback →
  revisão, imagem → design), sem chamar outro modelo;
- abre um agente de programação (OpenCode) por projeto, só para código, com as skills do dono e o ciclo
  `spec → build → review → aprender`;
- registra cada ação do agente e cada chamada de API, gera relatório dos erros recorrentes e grava as
  lições no Obsidian, com um aprendiz automático que roda ao fim de cada sessão;
- tem chat web com projetos, imagens e histórico, e um menu de chaves com ranking de prioridade.

Pedido do dono em 2026-12-05: **"faz um merge desse sistema com o Kora Forge"**, na forma de **um app só**.

O encaixe é natural. O IA Grátis já resolve, de graça, três fases que o Forge planejou e ainda não
construiu:

| Fase do Forge | O que o IA Grátis já tem |
|---|---|
| 3, cofre e API Hub | catálogo de provedores, teste de chave, menu para colar várias chaves (falta: cofre) |
| 4, copiloto | um endpoint compatível com OpenAI, custo zero, com fila e teto natural (cota grátis) |
| 6, harness e painel | agente por projeto, log de cada ação, relatório de erros, ciclo de aprendizado |

E bate de frente com duas regras do Forge, que esta decisão precisa resolver em vez de ignorar:

1. **S-05 e ADR-006**: chave de API nunca em `.env`. O IA Grátis guarda as chaves em `.env`.
2. **ADR-001**: a stack é Node. O proxy e o roteador do IA Grátis são Python (LiteLLM).

## Decisão

1. **O Forge passa a ser a casa de tudo.** A tela, o servidor, os projetos e as configurações do
   IA Grátis viram partes do Forge. O painel Python do IA Grátis (`painel.py`) é aposentado ao fim da
   fusão.

2. **O motor de IA continua Python, como processo auxiliar gerenciado pelo Forge.** Reescrever o
   LiteLLM em Node não tem retorno. O Forge sobe, observa e derruba o proxy como uma **capacidade
   própria** (ADR-010), cumprindo os cinco controles:
   - CP-1: o binário é o Python do runtime do Forge, caminho fixo em código;
   - CP-2: `spawn` com `shell: false` e argumentos em array;
   - CP-3: argumentos e arquivos de configuração são produzidos pelo próprio Forge;
   - CP-4: falha do proxy vira estado `erro` na UI, nunca derruba o Forge;
   - CP-5: nem chave, nem ambiente, nem corpo de resposta vão para log.

   O código Python mora em `motor-ia/` no repositório. O runtime (Python portátil, OpenCode) é
   instalado por script em `~/.kora-forge/runtime/` e fica fora do git. Dados, logs e caches do motor
   ficam em `~/.kora-forge/ia/`.

3. **As chaves dos provedores vão para o cofre (ADR-006), nunca para `.env`.** O Forge destranca o
   cofre, lê as chaves sob demanda e as entrega ao proxy **só como variáveis de ambiente do processo**,
   no momento de subir. Nada é escrito em disco em claro. A UI continua vendo só alias, provedor,
   máscara e status. A migração do `.env` atual do IA Grátis é um passo explícito, com confirmação, que
   apaga o `.env` ao fim.

   Consequência direta: **o cofre, previsto para a Fase 3, é antecipado e vira o primeiro bloco da fusão.**

4. **O copiloto (ADR-004) ganha o provedor "IA Grátis (local)", e ele é o padrão.** A chave da
   Anthropic pode ser guardada no cofre pela galeria, mas isso não integra Claude à geração: ela não
   entra no ambiente nem nas filas do motor. O botão de teste consulta apenas a lista de modelos,
   sob ação explícita do dono. Qualquer integração de geração continua futura, paga e dependente de
   opt-in próprio. Os princípios nº 1 e nº 2 não mudam: copiloto desligado por padrão, enfeite e
   nunca engrenagem, todo fluxo funcionando sem ele. O teto mensal em dólar continua valendo para
   provedores pagos; para o IA Grátis o limite é a cota gratuita, registrada em `copilot_calls` com
   custo zero.

5. **O harness da Fase 6 (ADR-008) aceita dois motores de build:** o Claude Code, como já previsto, e o
   **OpenCode com o IA Grátis**, já funcionando. O Forge despacha, observa e registra; quem constrói
   continua sendo o agente. O log de ações, o relatório e o aprendiz do IA Grátis viram a base do
   painel de relatórios e do ciclo de aprendizado por modelo.

6. **A memória no Obsidian continua opcional.** A pasta do vault é uma configuração do Forge; sem ela,
   as lições ficam em `~/.kora-forge/ia/aprendizados/`. Esta decisão foi supersedida pelo ADR-015:
   o Forge mantém um vault operacional dedicado sob `FORGE_HOME`.

## Alternativas Consideradas

### 1. Integrar sem fundir: dois sistemas conversando pela rede local
- **Prós**: muito menos trabalho, nenhum ADR do Forge muda, cada sistema evolui sozinho
- **Contras**: duas telas, duas configurações e dois lugares para chaves
- **Descartado porque**: o dono escolheu explicitamente um app só

### 2. Reescrever o motor de IA em Node
- **Prós**: stack única, sem processo Python
- **Contras**: reimplementar roteamento, fallbacks, cooldowns e dezenove adaptadores de provedor que o
  LiteLLM já tem testados; meses de trabalho para chegar ao que existe
- **Descartado porque**: custo alto sem ganho para o usuário; o processo auxiliar resolve com os
  mesmos controles de segurança

### 3. Inverter: o IA Grátis absorve o Forge
- **Prós**: o painel portátil já existe
- **Contras**: o Forge é o projeto com fundação, testes (684), ADRs e design system; o IA Grátis é um
  protótipo sem testes automatizados
- **Descartado porque**: a casa deve ser o sistema mais sólido

### 4. Manter chaves em `.env` na pasta do motor
- **Prós**: zero trabalho de migração
- **Contras**: viola S-05 e o ADR-006, que existem exatamente para isso
- **Descartado porque**: restrição de segurança não é suspensa (`memory/restrictions.md`)

## Consequências

### Positivas
- O copiloto e o harness passam a ter um motor de custo zero desde o primeiro dia
- O cofre sai do papel, beneficiando também a Fase 3 inteira
- Uma tela, um lugar para chaves, projetos e relatórios

### Negativas e trade-offs
- O Forge passa a depender de um runtime Python para as funções de IA. Sem o runtime instalado, o
  Forge funciona normalmente e só a área de IA fica indisponível, com instrução de instalação
- Dois runtimes para manter (Node e Python)
- A cota grátis é instável: provedores mudam modelos e limites. O plano de chaves precisa de manutenção,
  e a descoberta automática de modelos reduz, sem eliminar, esse trabalho
- A portabilidade do IA Grátis (rodar de um pendrive) não vem junto na primeira entrega: o Forge exige
  Node instalado. Reavaliar com o Tauri, já previsto na Fase 5

## Notas de Implementação
- Ordem dos blocos e critérios em `docs/09_BACKLOG/fusao-iagratis.md`
- Cada bloco entra pelo loop `spec → build → review → aprender`, com spec em `specs/`
- Nenhum código do IA Grátis é copiado sem passar pelos padrões do Forge (Zod na fronteira, envelope
  `{ data, error, meta }`, CSS Modules, camada de serviços, testes para função pura)
