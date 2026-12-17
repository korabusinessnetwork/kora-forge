# Bugs Conhecidos, KORA FORGE

## Objetivo
Registrar bugs conhecidos, não resolvidos ou resolvidos com gambiarra, para que não
sejam redescobertos do zero nem "corrigidos" por acidente sem entender o trade-off.

## Contexto
Projeto na Fase 0, sem código, portanto sem bug. Este arquivo nasce estruturado para ser
usado a partir da Fase 1, e já registra os riscos técnicos previstos, que viram bug
assim que aparecerem.

## Regras Gerais
- Entrada tem: id, título, severidade (crítica, alta, média, baixa), como reproduzir, workaround, status.
- Bug com workaround em produção fica aberto até a correção real, nunca é fechado por gambiarra.
- Bug recorrente que revele lição maior é promovido para `learnings.md`.

## Validações
- Severidade crítica exige registro no mesmo dia e workaround documentado.

## Permissões
- Aberto a qualquer dev ou agente.

## Exceções
- Bug em spike descartável não precisa de registro formal.

## Auditoria
- Data de abertura, autor e status atual.

## Eventos
- `bug.registrado`, `bug.corrigido`, `bug.promovido_para_learning`

## Configurações Futuras
- Sincronizar com issues do GitHub quando o repositório existir.

## Casos de Uso
- Antes de investigar comportamento estranho, ler aqui primeiro.

## Critérios de Aceite
- [ ] Id, severidade e status
- [ ] Reprodução ou condição de ocorrência
- [ ] Workaround, se houver

---

## Bugs abertos

Nenhum. Projeto ainda sem código.

## Riscos técnicos previstos (viram bug quando ocorrerem)

| Id | Risco | Severidade prevista | Mitigação já planejada |
|---|---|---|---|
| R-01 | Caminho do Windows com espaço ou acento quebrando o runner | alta | argumentos sempre em array, testes com `C:\Users\Meu Usuário\` |
| R-02 | `better-sqlite3` exigindo build nativo e falhando no Windows | alta | fixar versão com binário pré-compilado, documentar fallback em `INSTALACAO.md` |
| R-03 | Comando de dev server não termina, travando o runner | média | processo de longa duração roda destacado, com log em stream e botão de parar |
| R-04 | Preset antigo incompatível com motor novo | média | preset versionado, migração explícita, recusa com mensagem clara em vez de erro silencioso |
| R-05 | Cofre trancado no meio do fluxo, quebrando a etapa de APIs | média | etapa detecta cofre trancado antes de começar e pede a senha uma vez só |
| R-06 | Copiloto devolvendo JSON inválido | baixa | saída validada por schema, uma tentativa de reparo, depois fallback determinístico |

## Bugs e riscos registrados

### R-07, `npm install` do projeto gerado falha com npm 10.9.7

**Severidade**: alta. **Status**: fechado em 2026-09-05 por decisão do dono, e não reproduz desde npm 11. **Registrado em**: 2026-09-03.
**Reavaliado em**: 2026-09-08.

`npm install` falha com `Cannot read properties of null (reading 'edgesOut')` em qualquer
`package.json` que dependa de `vitest@4.1.11`. Repro mínimo, sem nada do Forge:

```json
{ "name": "t", "version": "1.0.0", "devDependencies": { "vitest": "4.1.11" } }
```

Atinge o **próprio Forge** do mesmo jeito: um `npm install` do zero, sem lockfile, falha. O
repositório só instala porque o `package-lock.json` está versionado, e `npm ci` funciona.

O projeto gerado ainda não tem lockfile, então herda o problema no primeiro `npm install`, que é
justamente o comando que o runner (bloco 7) vai executar.

**Workaround**: `npm install --legacy-peer-deps`. Com ele o projeto gerado instala, `npm run build`
passa e `npm run dev` responde 200, verificado em 2026-09-03.

**Causa provável**: bug do resolvedor do npm 10.9.7 com os doze peers opcionais que o vitest 4
declara. Não é defeito do template: o `package.json` gerado é válido e a mesma falha atinge o
Forge.

**O que fazer no bloco 7**: decidir se o runner detecta a falha e tenta o fallback, ou se o preset
passa a declarar a flag. Nenhuma das duas foi decidida, e a decisão é do dono, porque
`--legacy-peer-deps` afrouxa a resolução de peers em todo projeto gerado.

### Reavaliação em 2026-09-08: a decisão deixou de ser necessária

O repro mínimo do bug **não falha mais**, medido nas duas versões de npm que existem nesta máquina:

| npm | Onde | Resultado do repro |
|---|---|---|
| 12.0.1 | global, em `%APPDATA%
pm` | instalou, exit 0 |
| 11.16.0 | o que vem com o Node, e é o que o runner executa | instalou, exit 0 |

O `package.json` que o Forge gera continua declarando `vitest@4.1.11`, exatamente o repro, e o
`npm install` do projeto gerado passou em todas as execuções de `npm run verificar:fase1`.

Era bug do resolvedor do npm 10.9.7, e o npm o corrigiu. Nada mudou no Forge.

**Consequência**: a pergunta que estava aberta, `--legacy-peer-deps` no preset ou fallback no
runner, não precisa mais ser respondida, a menos que o dono queira dar suporte explícito a quem
ainda está no npm 10.9.7. Como o Forge já exige Node 20 ou maior, e o npm que vem com ele é bem
mais novo, o custo de não fazer nada é baixo. Fechar isto é decisão do dono; o registro fica aqui
com a medição.

### R-08, o runner não executava `npm` no Windows

**Severidade**: crítica. **Status**: corrigido em 2026-09-08. **Registrado em**: 2026-09-08.

`server/lib/processo.js` fazia `spawn('npm', args, { shell: false })`. No Windows isso falha com
`ENOENT`, porque `npm` é `npm.cmd` e o Node não consulta o `PATHEXT` quando o shell está
desligado. `git` e `node` funcionavam, porque são `.exe`. Resultado: o bloco 7 rodava a fila
inteira no Linux e não rodava nada na máquina do dono, que é Windows, o que derrubava três itens
do critério de aceite da Fase 1 sem nenhum teste ficar vermelho.

Duas saídas foram testadas e descartadas: `shell: true` viola o controle C3 do ADR-002, e apontar
o `spawn` direto para `npm.cmd` falha com `EINVAL`, porque o Node recusa executar `.cmd` e `.bat`
sem shell desde a correção do CVE-2024-27980.

**Correção**: `server/lib/binarios.js` resolve o executável antes do `spawn`. Para `npm` e `npx`
executa o próprio Node apontando para o CLI em JavaScript (`npm-cli.js`), que é o que o `.cmd` faz
por dentro. Para o resto procura no `PATH` respeitando o `PATHEXT` e aceitando só `.com` e `.exe`.
Fora do Windows nada muda. A resolução roda **depois** de `validarComando`, e por isso a allowlist
de argumento continua estrita: o caminho absoluto que ela produz é interno, nunca declarado.

**Guarda de regressão**: `server/lib/processo.test.js` executa o `npm` de verdade, e
`server/modules/runner/requisitos.test.js` exige que a checagem encontre o npm. Sem isso o bug
volta invisível, que foi exatamente como ele entrou.

### R-09, oito testes verdes no Linux falhavam no Windows

**Severidade**: média. **Status**: corrigido em 2026-09-08. **Registrado em**: 2026-09-08.

O handoff do bloco 7 registrou 435 testes verdes. Na primeira execução em Windows, oito falharam,
por quatro causas independentes:

1. Seis eram o R-08 acima, com o agravante de que o teste passava o caminho absoluto do arquivo
   temporário como argumento, e caminho absoluto do Windows tem barra invertida e dois-pontos de
   unidade, que a allowlist recusa de propósito. Corrigido passando o nome relativo, resolvido
   pelo `cwd`, sem afrouxar a allowlist.
2. `server/boot.test.js` usava `RAIZ.pathname`, que em Windows devolve `/C:/...` e produz
   `C:\C:\Users\...` depois do `path.join`. O código de produção já usava `fileURLToPath`
   corretamente; era defeito só do teste.
3. `server/lib/caminhos.test.js` criava symlink, que no Windows exige modo desenvolvedor ou
   privilégio de administrador e falha com `EPERM`. O caso passou a ser pulado quando o sistema
   recusa, em vez de falhar.
4. A captura de saída exigia ordem entre `stdout` e `stderr`. São canos separados e essa ordem
   nunca foi garantida; no Linux ela só era estável por acaso. O teste passou a exigir ordem
   dentro de cada stream.

**O que muda na próxima vez**: suíte verde em uma plataforma não diz nada sobre a outra. O Forge é
ferramenta local que roda em Windows, então Windows é a plataforma principal, não a secundária.

### R-10, `mutationFn` do bloco 7 passa contexto do React Query para o serviço

**Severidade**: baixa, latente. **Status**: corrigido em 2026-09-08. **Registrado em**: 2026-09-08.

`src/features/wizard/etapas/Materializar.jsx` faz `useMutation({ mutationFn: pararRun })`. O React
Query chama a função com `(variaveis, contexto)`, então `pararRun` recebe um segundo argumento com
`client`, `meta` e `mutationKey`, que ela não pediu e ignora.

Hoje não causa nada, porque nenhum serviço lê o segundo parâmetro. Vira defeito silencioso no dia
em que algum ler, por exemplo para receber opções.

**Descoberto** na rodada 3, quando o mesmo padrão em `GavetaIdeias.jsx` fez um teste falhar com
`toHaveBeenCalledWith('i1')` recebendo dois argumentos. Lá já foi corrigido.

**Correção**: encapsular, `mutationFn: (runId) => pararRun(runId)`, feita na rodada 9.

**Eram três, não uma.** O registro apontava só o `pararRun`. A varredura antes de escrever a spec
achou também `atualizarSettings` em `FormularioConfig.jsx` e `criarProjeto` em
`PaginaNovoProjeto.jsx`.

**Guarda de regressão**: `src/services/api.test.js` varre `src/` e falha listando arquivo e linha de
qualquer `mutationFn` que receba identificador nu. Vista ficando vermelha com o padrão
reintroduzido de propósito. Ver A-11 em `memory/learnings.md` e o padrão P-09.

### R-11, log de comando de longa duração nunca chega ao banco

**Severidade**: média. **Status**: corrigido em 2026-09-08. **Registrado em**: 2026-09-08.

`server/modules/runner/servico.js` acumula as linhas em `pendentes` e só grava em `command_logs`
quando junta 50 ou quando o comando termina. Um `npm run dev`, que por definição não termina,
cospe umas dez linhas e nenhuma é gravada.

O painel não sofre: ele recebe pelo WebSocket, e o transmissor guarda o histórico em memória. O
que se perde é a persistência. Reiniciar o Forge apaga o log daquele comando, e a tabela
`command_logs` mente sobre o que aconteceu.

**Descoberto** na prova do critério de aceite da Fase 1, que tentou ler a URL do dev server em
`command_logs` e encontrou zero linhas para um comando visivelmente rodando.

**Correção**: a fila passou a esvaziar também por tempo, com `INTERVALO_DESPEJO_MS` de um segundo,
agendado só quando há linha esperando e cancelado ao despejar, sempre com `unref` para não segurar
o processo vivo. O teto de cinquenta linhas virou `LOTE_MAXIMO` e continua mandando em rajada.
`encerrarTudo` passou a gravar o que está na fila **antes** de marcar encerrado, porque depois
disso `gravarComCuidado` recusa escrever e as linhas seriam descartadas.

**O intervalo, e por quê um segundo**: ele não governa a experiência de ninguém. Quem olha o painel
recebe pelo WebSocket, na hora. O banco serve para depois, e ali um segundo é invisível. Em rajada
o lote dispara antes e o temporizador nem chega a ser usado.

**Guarda de regressão**: quatro testes em `server/modules/runner/runner.test.js`, sob "log persiste
sem esperar o comando terminar". Os dois centrais foram vistos ficando vermelhos com a correção
revertida de propósito.

**Correção de retenção em 2026-12-13**: `command_logs` passou a limpar no boot runs encerrados com
mais de 30 dias fora dos 30 mais recentes, sem alterar a experiência do WebSocket.

**Extensão em 2026-12-14**: a retenção passou a remover também o registro de `command_runs` quando
ele é encerrado há mais de 30 dias e está fora dos 30 runs encerrados mais recentes do Forge; seus
logs são removidos em cascata. Runs ativos e os 30 runs encerrados mais recentes ficam protegidos.

### R-12, parar um comando deixa o processo real vivo no Windows

**Severidade**: alta. **Status**: corrigido em 2026-09-08. **Registrado em**: 2026-09-08.

`parar()` em `server/lib/processo.js` mata o processo que o Forge criou. No Windows isso não mata
os filhos dele. Como `npm run dev` é `node npm-cli.js` que cria o `vite`, matar o npm deixa o vite
rodando, segurando a porta e os arquivos da pasta.

Medido diretamente: filho morto, neto vivo.

```
pid do npm (filho): 6600
pids dos netos: [ 8548, 13416 ]
chamando parar()...
filho vivo depois do parar: false
  neto 8548 vivo depois do parar: true
```

**Consequência para quem usa**: o botão Parar do bloco 7 não para o dev server, e fechar o Forge
também não. O processo fica órfão até a máquina reiniciar. Confirmado no mundo real: o dev server
de um teste da rodada 2 ainda estava vivo horas depois, ocupando a porta 5173.

**Por que não foi corrigido aqui**: matar árvore de processos no Windows pede `taskkill /T`, que
seria um binário novo executando com privilégio, ou objeto de Job do Windows, que é mudança
estrutural no runner. As duas mexem no ADR-002 e no controle C3. É decisão do dono, não minha.

**Correção**: `server/lib/arvore.js`. No Windows, `taskkill /T /F /PID`, chamado por `spawn` com
array de argumentos, solto e sem stdio, para completar mesmo se o Forge sair em seguida. Em POSIX o
filho passa a nascer com `detached`, liderando o próprio grupo, e o sinal vai para o grupo por
`process.kill(-pid, sinal)`, mantendo os dois estágios. Vale para o botão Parar, para o timeout e
para o encerramento do Forge, que passam todos pelo mesmo caminho.

A whitelist **não** foi ampliada. `COMANDOS_PERMITIDOS` limita o que um preset manda executar, e o
`taskkill` é capacidade do próprio Forge, com binário fixo em código e um argumento só, que é um
pid que o Forge criou. Mesma forma do abridor de pasta do bloco 8. Proposto como ADR-010.

**Guarda de regressão**: `server/lib/processo.test.js` roda um `npm run dev` de verdade, captura o
pid do processo que o npm criou, chama `parar` e exige que ele morra. Um teste com pai `node`
simples **não** serviria: nesse formato o filho morre junto, e o teste passaria mesmo com o defeito.
Medido antes de escrever, e confirmado revertendo a correção para ver o teste ficar vermelho.

**Alternativas descartadas**: grupo de processo com `detached` não existe no Windows; Job Object
resolveria mas o Node não expõe e exigiria dependência nativa.

### R-13, o runner usa o npm que vem com o Node, não o que está no PATH

**Severidade**: baixa. **Status**: corrigido em 2026-12-13. **Registrado em**: 2026-09-08.

A correção do R-08 resolve o `npm` procurando o `npm-cli.js` ao lado de `process.execPath`. Isso
acha sempre o npm **empacotado com o Node**, e ignora um npm mais novo que o dono tenha instalado
globalmente, que é o que responde no terminal dele.

Medido nesta máquina:

| Quem | Versão |
|---|---|
| `npm --version` no terminal do dono | 12.0.1, de `%APPDATA%
pm` |
| o que o runner do Forge executa | 11.16.0, de `C:\Program Files
odejs` |

Nada quebra: as duas versões instalam o projeto gerado sem erro. O problema é de surpresa. Quem
depura uma falha de instalação vai comparar com o npm do terminal e olhar para outra versão, e
uma correção que o dono ganhou ao atualizar o npm não chega ao Forge.

**Descoberto** na rodada 9, ao reavaliar o R-07 e notar que o repro rodava numa versão e o runner
noutra.

**Correção candidata**: procurar primeiro o `npm-cli.js` do npm global, em
`%APPDATA%
pm
ode_modules
pmin`, e só então cair para o empacotado. O caminho do global não
é fixo em toda instalação, então vale checar `npm_config_prefix` antes de assumir a pasta.
### R-02, atualização de 2026-09-03: `npm ci` puro falha nesta máquina

`npm ci` tenta `node-gyp rebuild` do `better-sqlite3` 13.0.3 e morre com
`Could not find any Visual Studio installation`. A máquina não tem toolchain C++. O pacote não
declara script de `install`, mas tem `binding.gyp`, e o npm roda o rebuild por conta disso, mesmo
existindo o prebuild N-API em `prebuilds/win32-x64.node`.

**Workaround verificado**: `npm ci --ignore-scripts`. O `better-sqlite3` carrega e funciona pelo
prebuild, e o `forge:init` cria o banco normalmente.


### R-14, cinco testes falhavam por relógio, não por defeito

**Severidade**: baixa, mas corrosiva. **Status**: corrigido em 2026-09-14.

Na primeira rodada depois do merge da linha Eficiência, quatro arquivos e cinco testes falharam,
entre eles `PaginaWizard.test.jsx:246`, em `findByRole` esperando o título da etapa Escopo. As três
rodadas seguintes, com o mesmo código, passaram 1079 de 1079. A suíte monta 96 arquivos em paralelo,
cada um com o seu jsdom, e o relatório mostra o custo: `environment` entre 230s e 422s de tempo
somado. O padrão de `findBy*` e `waitFor` da testing-library é 1s, e sob essa carga 1s não é
suficiente para uma espera legítima.

O defeito não é do produto e não é do teste: é da configuração da suíte, que cronometrava a máquina
junto com o código.

**Correção**: `configure({ asyncUtilTimeout: 5000 })` em `src/testes/setup.js` e `testTimeout: 20000`
no projeto `web` do `vitest.config.js`, porque uma espera de até 5s não cabe no teto padrão de 5s por
teste. O teto continua existindo para pegar teste travado, que é o que teto de teste deve pegar.

**Segunda causa, achada ao verificar a primeira correção**: no projeto `server`, o teste do timeout
do R-12 nunca coube no teto. Ele usa `timeoutMs: 4000` de propósito e só então espera até 6s para
conferir que a árvore de processos morreu, tudo dentro de um teto de 5s, depois de subir um `npm`
de verdade, que no Windows custa segundos. O teste passava por sorte, não por folga. Teto do projeto
`server` foi a 30000.

Junto veio o efeito colateral que mascarava a causa: com o processo ainda vivo, o `afterEach`
apagava a pasta temporária e recebia `EPERM`, derrubando o arquivo de teste inteiro por um motivo
que não tinha relação com o que estava sendo provado. O `fs.rmSync` ganhou `maxRetries: 10` e
`retryDelay: 100`, porque no Windows a pasta fica presa por um instante depois da morte do processo.

**Terceira causa, achada na verificação seguinte**: `binário inexistente vira falha com a mensagem
do sistema` dava ao próprio comando `timeoutMs: 5000`. Sob carga, o runner devolvia `timeout`, um
terceiro estado que a asserção recusa. Subiu para 30000, e a asserção **não** ganhou `timeout` na
lista: o teste prova que binário ausente vira falha limpa, e aceitar `timeout` faria um travamento
de verdade passar despercebido.

**A lição**: "passa quase sempre" escondia três defeitos de natureza diferente, um de carga na suíte
web e dois de folga mal dimensionada desde que os testes nasceram. Os três só apareceram porque a
suíte foi rodada várias vezes de propósito, em vez de uma vez e seguir em frente. Quando um teste
falha por tempo, a pergunta certa é qual é o teto e o que ele deveria estar medindo, não se a
máquina estava ocupada.

**Por que vale registrar**: falso vermelho é pior que suíte lenta. A memória deste projeto já diz
que os defeitos sérios apareceram rodando o produto e que merge grande só é seguro com suíte verde
antes e depois. Uma suíte que falha sozinha destrói as duas coisas, porque ensina a olhar o vermelho
e seguir em frente.

### R-15, pasta de trabalho com nome curto 8.3 fazia o Vite do projeto gerado responder 403

**Severidade**: alta. **Status**: corrigido em 2026-12-17. **Registrado em**: 2026-12-17.

A primeira CI no GitHub roda com `TEMP` em `C:\Users\RUNNER~1\...`. O Runner iniciava o processo
com o cwd no nome curto, o Vite resolvia a raiz pelo nome longo e recusava os arquivos como fora da
raiz. `fs.realpathSync` **não** expande nome 8.3; `fs.realpathSync.native` expande.
`diretorioDeExecucao` (`server/lib/caminhos.js`) agora devolve o caminho real nativo e confere de
novo que ele continua dentro do workspace. Reproduz localmente criando uma pasta com nome longo e
apontando `TEMP` para o nome curto dela (`dir /x`).

**A lição**: em Windows, comparar caminho exige o caminho real nativo dos dois lados, também nos
testes.

### R-16, quatro defeitos deixados pela revisão de 2026-12-16

**Severidade**: baixa a média. **Status**: corrigido em 2026-12-17.

- **Seletor de projetos do Chat por OFFSET.** Editar ou arquivar um projeto entre duas cargas
  pulava outro. Trocar só por cursor não bastava: com a ordem por `atualizado_em`, o projeto
  editado subiria para antes do cursor e sumiria. A rota `/projects/cursor` ordena por
  `(criado_em, id)`, que nunca mudam.
- **Alerta duplicado no Chat.** A falha aparecia na resposta interrompida e de novo no aviso
  geral, e o leitor de tela anunciava duas vezes. O aviso geral só aparece quando traz texto novo.
- **Ciclo: falha de limpeza sobrescrevia o motivo da parada** e liberava um novo início com o
  trabalho temporário ainda no disco. Agora são duas colunas, e a limpeza pendente ocupa o sistema.
- **Runner: fim gravado antes do início** com relógio atrasado. O fim agora é
  `max(agora, iniciado_em)`, e a listagem usa a mesma referência de idade da retenção.
