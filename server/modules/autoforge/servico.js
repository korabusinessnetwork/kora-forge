import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { ErroForge } from '../../lib/erro.js';
import { executar as executarPadrao } from '../../lib/processo.js';
import { prepararAgente } from '../agenteCodigo/servico.js';
import { caminhosRuntime } from '../motorIa/runtime.js';

// AutoForge (ADR-014). A IA melhora o próprio Forge, mas nunca na main: cada rodada é uma worktree
// com branch própria, `npm test` e `npm run build` são a porteira, e o merge é um clique do dono.
// Os segredos do cofre nunca viram argumento nem log. O binário é o OpenCode do runtime, spawn sem
// shell e cwd preso à worktree (ADR-002, ADR-010).
const RAIZ = fileURLToPath(new URL('../../../', import.meta.url));
const LIMITE_LOG = 12_000;
const TIMEOUT_TESTES_MS = 900_000;
const TIMEOUT_BUILD_MS = 300_000;

const BRIEF = `Você é o AutoForge, o agente que melhora o próprio Kora Forge. Rode em Full Automático,
sem perguntar nada ao dono: decida, registre e siga. Trabalhe só nesta pasta, que é uma worktree
isolada, e faça no máximo uma melhoria por rodada, a de maior ganho real (bug, UX, performance,
acessibilidade ou uma feature pequena).

Leia CLAUDE.md, memory/ e os docs antes de escolher. Toda tarefa passa pelo loop spec, build e
review descrito em CLAUDE.md e nos comandos .claude/commands/spec.md, build.md e review.md:
siga os três. Guarde o estado em .full-auto/ (ESTADO, TAREFAS, DECISOES e LOG), como manda o Full
Automático, e responda você mesmo o que o dono responderia. Não instale hooks de continuidade.

Escreva a spec em specs/<slug>.md, construa o menor diff completo, audite item a item do critério
de aceite e corrija até aprovar sem ressalvas. Escreva ou ajuste um teste que cubra a mudança e
rode npm test e npm run build até passar. Em texto em português, sem travessão, use vírgula.

Não mexa em .env, .env.local, ~/.kora-forge, dist ou node_modules, e não commite .full-auto/.
Não rode git push, não faça merge e não altere versões do package.json.
Faça um único commit em português com prefixo convencional (feat, fix, refactor, test ou docs).
No fim, responda em três linhas: o que mudou, por quê e como você verificou. Escreva também o
arquivo .full-auto/RESUMO-DO-DONO.md, com 2 a 4 frases em português simples: é o texto que o dono
lê primeiro. Diga o que mudou na tela ou no uso, como era antes e o que fica melhor para quem usa.
Sem nome de arquivo, sem termo técnico, sem jargão. Por exemplo: "a tela de login ficou mais
intuitiva, os campos agora explicam o que esperam". Esse arquivo não entra no commit.`;

function erroCampo(caminho, mensagem) {
  return new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho, mensagem }] });
}

// Caminho com barra normal: a allowlist de argumento do processo recusa barra invertida.
const barra = (caminho) => String(caminho).replace(/\\/g, '/');

// O OpenCode em modo json escreve um evento por linha. Para o dono acompanhar a rodada isso vira
// texto curto e legível: o que a IA pensou, qual ferramenta usou e em quê. O arquivo cru continua
// no disco para depurar. Evento desconhecido some, para não poluir a tela.
// O recado em palavras simples a IA deixa num arquivo da worktree (que o git ignora) e o servidor
// copia para o log: pedir no texto da resposta se perde no meio dos outros formatos que ela segue.
const MARCADOR_RESUMO = '== o que mudou, em palavras simples ==';

export function extrairResumo(texto = '') {
  const linhas = String(texto).split('\n');
  const inicio = linhas.findLastIndex((linha) => linha.trim() === MARCADOR_RESUMO);
  if (inicio === -1) return null;
  const bloco = [];
  for (const linha of linhas.slice(inicio + 1)) {
    if (linha.startsWith('== ')) break;
    bloco.push(linha);
  }
  const resumo = bloco.join('\n').trim().replace(/\s+/g, ' ');
  return resumo || null;
}

export function lerResumoDaWorktree(worktree) {
  try {
    const bruto = fs.readFileSync(path.join(worktree, '.full-auto', 'RESUMO-DO-DONO.md'), 'utf8');
    return bruto.trim().replace(/\s+/g, ' ').slice(0, 1200) || null;
  } catch {
    return null;
  }
}

// Quando a IA morre no meio (rede, provedor), a mensagem crua dela é mais útil que "não terminou".
export function ultimoErroDaIa(bruto) {
  const linhas = String(bruto).trim().split('\n').reverse();
  for (const linha of linhas) {
    if (!linha.includes('"error"')) continue;
    try {
      const erro = JSON.parse(linha.trim()).error ?? {};
      const mensagem = erro.data?.message ?? erro.message ?? erro.name;
      if (mensagem) return mensagem;
    } catch {
      // linha cortada ao ler o arquivo: tenta a anterior
    }
  }
  return null;
}

export function formatarLog(texto) {
  const linhas = texto.split('\n').flatMap((linha) => {
    const limpa = linha.trim();
    if (!limpa || !limpa.startsWith('{')) return [linha];
    let evento;
    try {
      evento = JSON.parse(limpa);
    } catch {
      // Linha cortada no meio da leitura ao vivo: some até chegar inteira.
      return [];
    }
    const parte = evento.part ?? {};
    switch (evento.type) {
      case 'text':
        return [parte.text ?? ''];
      case 'reasoning':
        return [parte.text ? `pensando: ${parte.text}` : ''];
      case 'tool_use': {
        const entrada = parte.state?.input ?? {};
        const alvo = entrada.command ?? entrada.filePath ?? entrada.pattern ?? entrada.description ?? parte.state?.title ?? '';
        return [`${parte.tool ?? 'ferramenta'}: ${alvo}`.trim()];
      }
      case 'step_finish':
        return [parte.reason ? `(passo concluído: ${parte.reason})` : '(passo concluído)'];
      case 'error':
        return [`erro: ${evento.error?.message ?? parte.text ?? 'falha na IA'}`];
      case 'retry':
        return ['(tentando de novo)'];
      case 'background_wait':
        return ['(esperando tarefa em segundo plano)'];
      default:
        return [];
    }
  });
  return linhas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function iniciarAgentePadrao({ opencode, cwd, env, arquivoLog, spawnImpl = spawn }) {
  return new Promise((resolver) => {
    // shortcut: sem teto de tempo na sessão da IA, quando travar só reiniciando o Forge
    try {
      fs.writeFileSync(arquivoLog, '');
    } catch {
      resolver({ codigo: null });
      return;
    }
    // A saída vem por pipe, não pelo arquivo direto: com stdout apontando para arquivo o processo
    // segura os eventos no buffer e o log só aparece no fim, que é o contrário de acompanhar.
    const anexar = (pedaco) => {
      try {
        fs.appendFileSync(arquivoLog, pedaco);
      } catch {
        // sem espaço ou arquivo travado: o estado da rodada já conta a história
      }
    };
    let processo;
    try {
      processo = spawnImpl(opencode, ['run', '--auto', '--format', 'json', BRIEF], {
        cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
      });
    } catch {
      resolver({ codigo: null });
      return;
    }
    processo.stdout?.on('data', anexar);
    processo.stderr?.on('data', anexar);
    let respondido = false;
    const responder = (codigo) => {
      if (respondido) return;
      respondido = true;
      resolver({ codigo });
    };
    processo.on('error', () => responder(null));
    processo.on('exit', (codigo) => responder(codigo));
  });
}

export function criarServicoAutoForge({
  db,
  home,
  vault = null,
  acessoIa = () => null,
  executarCmd = executarPadrao,
  iniciarAgente = null,
  prepararAmbiente = null,
  registrarEvento = () => true,
}) {
  const stmts = {
    inserir: db.prepare(`
      INSERT INTO autoforge_rodadas (id, branch, status, commit_resumo, diff_estatistica, testes, build, erro, log_caminho, criado_em, atualizado_em)
      VALUES (@id, @branch, 'trabalhando', NULL, NULL, NULL, NULL, NULL, @logCaminho, @agora, @agora)
    `),
    listar: db.prepare('SELECT * FROM autoforge_rodadas ORDER BY criado_em DESC LIMIT 30'),
    obter: db.prepare('SELECT * FROM autoforge_rodadas WHERE id = ?'),
    contarTrabalhando: db.prepare("SELECT COUNT(*) AS n FROM autoforge_rodadas WHERE status = 'trabalhando'"),
    atualizar: db.prepare(`
      UPDATE autoforge_rodadas SET
        status = @status,
        commit_resumo = COALESCE(@commitResumo, commit_resumo),
        diff_estatistica = COALESCE(@diffEstatistica, diff_estatistica),
        testes = COALESCE(@testes, testes),
        build = COALESCE(@build, build),
        erro = @erro,
        atualizado_em = @agora
      WHERE id = @id
    `),
    interromper: db.prepare("UPDATE autoforge_rodadas SET status = 'interrompida', erro = ?, atualizado_em = ? WHERE status = 'trabalhando'"),
  };

  // Rodada que ficou "trabalhando" quando o Forge caiu não tem processo dono. Marcar é mais honesto
  // do que deixar a tela girando para sempre.
  stmts.interromper.run('O Forge reiniciou no meio da rodada.', new Date().toISOString());

  const pastaBase = path.join(home, 'autoforge');
  const paraDto = (linha) => linha && ({
    id: linha.id,
    branch: linha.branch,
    status: linha.status,
    commitResumo: linha.commit_resumo,
    diffEstatistica: linha.diff_estatistica,
    testes: linha.testes,
    build: linha.build,
    erro: linha.erro,
    criadoEm: linha.criado_em,
    atualizadoEm: linha.atualizado_em,
  });

  const caminhoDaWorktree = (id) => path.join(pastaBase, id);
  const caminhoDoLog = (id) => path.join(pastaBase, `${id}.log`);

  function atualizar(id, campos) {
    stmts.atualizar.run({
      id,
      status: campos.status,
      commitResumo: campos.commitResumo ?? null,
      diffEstatistica: campos.diffEstatistica ?? null,
      testes: campos.testes ?? null,
      build: campos.build ?? null,
      erro: campos.erro ?? null,
      agora: new Date().toISOString(),
    });
    return paraDto(stmts.obter.get(id));
  }

  async function rodar({ cmd, args, cwd, timeoutMs, aoLinha = null }) {
    const linhas = [];
    const { terminou } = executarCmd({
      cmd, args, cwd, timeoutMs,
      onLinha: (fluxo, linha) => {
        linhas.push(linha);
        aoLinha?.(linha);
      },
    });
    const resultado = await terminou;
    return { ...resultado, saida: linhas.join('\n').trim() };
  }

  const git = (args, timeoutMs = 120_000) => rodar({ cmd: 'git', args: ['-C', barra(RAIZ), ...args], cwd: RAIZ, timeoutMs });

  function ambiente(acesso, caminhos) {
    const dados = path.join(caminhos.iaHome, 'data');
    return {
      ...process.env,
      LITELLM_MASTER_KEY: acesso.chave,
      OPENCODE_CONFIG_DIR: path.join(caminhos.iaHome, 'agente'),
      OPENCODE_CONFIG: path.join(caminhos.iaHome, 'agente', 'opencode.json'),
      OPENCODE_DISABLE_CLAUDE_CODE: '1',
      XDG_DATA_HOME: path.join(dados, 'share'),
      XDG_CONFIG_HOME: path.join(dados, 'config'),
      XDG_CACHE_HOME: path.join(dados, 'cache'),
      XDG_STATE_HOME: path.join(dados, 'state'),
      FORGE_HOME: home,
      IA_HOME: caminhos.iaHome,
      IA_RUNTIME: caminhos.runtime,
      IA_PROXY_URL: acesso.url,
      IA_PROJETO: 'Kora Forge (AutoForge)',
      PYTHONIOENCODING: 'utf-8',
      PATH: [path.dirname(caminhos.opencode), path.dirname(caminhos.python), process.env.PATH ?? ''].join(path.delimiter),
    };
  }

  async function processar(rodada, acesso, worktree) {
    try {
      const caminhos = caminhosRuntime(home);
      const agente = iniciarAgente ?? iniciarAgentePadrao;
      const { codigo } = await agente({
        opencode: caminhos.opencode,
        cwd: worktree,
        env: ambiente(acesso, caminhos),
        arquivoLog: caminhoDoLog(rodada.id),
      });
      // O agente abriu o log com "w"; daqui em diante o servidor só acrescenta, para a rodada
      // inteira, comandos da IA e portões, ficar num lugar só. Síncrono de propósito: cada linha
      // já sai pronta para a tela que acompanha a rodada.
      const anotar = (linha) => fs.appendFileSync(caminhoDoLog(rodada.id), `${linha}\n`);
      if (codigo !== 0) {
        anotar('== a IA não terminou a rodada ==');
        registrarEvento('autoforge.falhou', null, null);
        let motivo = null;
        try { motivo = ultimoErroDaIa(fs.readFileSync(caminhoDoLog(rodada.id), 'utf8')); } catch { /* sem log */ }
        return atualizar(rodada.id, {
          status: 'falhou',
          erro: motivo ? `A IA parou no meio: ${motivo}` : 'A IA não terminou a rodada. Veja o log.',
        });
      }

      // O resumo em palavras simples entra no log antes dos portões, para a carta poder lê-lo
      // mesmo quando a saída do npm test empurra tudo para longe do fim do arquivo.
      const recado = lerResumoDaWorktree(worktree);
      if (recado) anotar(`${MARCADOR_RESUMO}\n${recado}`);

      anotar('\n== npm test ==');
      const testes = await rodar({ cmd: 'npm', args: ['test'], cwd: worktree, timeoutMs: TIMEOUT_TESTES_MS, aoLinha: anotar });
      if (testes.estado !== 'sucesso') {
        anotar('== testes falharam ==');
        registrarEvento('autoforge.falhou', null, null);
        return atualizar(rodada.id, { status: 'falhou', testes: 'falhou', erro: 'Os testes falharam nesta rodada. Veja o log.' });
      }
      anotar('\n== npm run build ==');
      const build = await rodar({ cmd: 'npm', args: ['run', 'build'], cwd: worktree, timeoutMs: TIMEOUT_BUILD_MS, aoLinha: anotar });
      if (build.estado !== 'sucesso') {
        anotar('== build falhou ==');
        registrarEvento('autoforge.falhou', null, null);
        return atualizar(rodada.id, { status: 'falhou', testes: 'ok', build: 'falhou', erro: 'O build falhou nesta rodada. Veja o log.' });
      }

      const commits = await git(['rev-list', '--count', `main..${rodada.branch}`]);
      if (commits.saida === '0') {
        anotar('== a IA não commitou nenhuma mudança ==');
        registrarEvento('autoforge.falhou', null, null);
        return atualizar(rodada.id, { status: 'falhou', testes: 'ok', build: 'ok', erro: 'A IA não commitou nenhuma mudança.' });
      }
      const resumo = await git(['log', '-1', '--oneline', rodada.branch]);
      const diff = await git(['diff', '--stat', `main...${rodada.branch}`]);
      // --oneline devolve "hash assunto"; o hash não interessa ao dono. O `%` que o formato
      // clássico usaria é recusado pela allowlist de argumento, e a rodada falhava no último passo.
      const commitResumo = resumo.saida.replace(/^[0-9a-f]{7,40}\s+/i, '').trim() || null;
      anotar('\n== pronto: testes e build verdes, aguardando sua revisão ==');
      registrarEvento('autoforge.concluido', null, null);
      return atualizar(rodada.id, {
        status: 'revisao',
        testes: 'ok',
        build: 'ok',
        commitResumo,
        diffEstatistica: diff.saida || null,
      });
    } catch (erro) {
      return atualizar(rodada.id, { status: 'falhou', erro: erro?.message ?? 'Erro inesperado no AutoForge.' });
    }
  }

  // Dois cliques rápidos chegam antes da linha existir no banco; a trava em memória cobre essa
  // janela, e a contagem no banco cobre o resto da rodada.
  let criando = false;

  async function criar() {
    if (criando) throw new ErroForge('FORGE_CONFLICT', 'Já existe uma rodada em andamento. Espere ela terminar.');
    criando = true;
    try {
      return await criarInterno();
    } finally {
      criando = false;
    }
  }

  async function criarInterno() {
    if (stmts.contarTrabalhando.get().n > 0) {
      throw new ErroForge('FORGE_CONFLICT', 'Já existe uma rodada em andamento. Espere ela terminar.');
    }
    if (!fs.existsSync(path.join(RAIZ, '.git'))) {
      throw erroCampo('raiz', 'Esta cópia do Forge não é um repositório git, então o AutoForge não pode isolar a rodada.');
    }
    const acesso = acessoIa();
    if (!acesso) throw new ErroForge('FORGE_IA_INDISPONIVEL');
    const caminhos = caminhosRuntime(home);
    // Prepara o OpenCode do runtime a cada rodada. Separado para o teste não copiar arquivos reais.
    const preparar = prepararAmbiente ?? ((c, a) => {
      if (!fs.existsSync(c.opencode)) {
        throw new ErroForge('FORGE_TOOL_MISSING', 'O OpenCode não está instalado. Rode "npm run ia:instalar".', { ferramentas: [{ nome: 'opencode', versao: null }] });
      }
      prepararAgente(c, vault, a.url);
    });
    preparar(caminhos, acesso);

    const id = randomUUID().slice(0, 12);
    const branch = `autoforge/${id}`;
    const worktree = caminhoDaWorktree(id);
    fs.mkdirSync(pastaBase, { recursive: true });

    const criada = await git(['worktree', 'add', '-b', branch, barra(worktree)]);
    if (criada.estado !== 'sucesso') {
      throw new ErroForge('FORGE_RUN_FAILED', 'Não consegui criar a worktree da rodada.', { saida: criada.saida });
    }
    // Worktree nova não tem node_modules. Um junction no Windows dá as dependências instaladas sem
    // copiar gigabytes e sem tocar no original.
    const nodeModules = path.join(RAIZ, 'node_modules');
    if (fs.existsSync(nodeModules)) {
      try { fs.symlinkSync(nodeModules, path.join(worktree, 'node_modules'), 'junction'); } catch { /* sem deps, os gates explicam */ }
    }

    const agora = new Date().toISOString();
    stmts.inserir.run({ id, branch, logCaminho: caminhoDoLog(id), agora });
    const rodada = paraDto(stmts.obter.get(id));
    registrarEvento('autoforge.iniciado', null, null);
    const execucao = processar(rodada, acesso, worktree);
    // O chamador (rota) não espera a rodada. Sem este catch, uma falha no meio viraria rejeição
    // não tratada; o estado da rodada já é gravado dentro de processar.
    execucao.catch(() => {});
    return { rodada, execucao };
  }

  function obterOuFalhar(id) {
    const rodada = paraDto(stmts.obter.get(id));
    if (!rodada) throw new ErroForge('FORGE_NOT_FOUND', 'Rodada do AutoForge não encontrada.');
    return rodada;
  }

  async function limpar(id, branch) {
    // No Windows o junction node_modules impede o git de apagar a pasta da worktree.
    try { fs.rmdirSync(path.join(caminhoDaWorktree(id), 'node_modules')); } catch { /* sem junction */ }
    await git(['worktree', 'remove', '--force', barra(caminhoDaWorktree(id))]);
    await git(['branch', '-D', branch]);
  }

  async function aprovar(id) {
    const rodada = obterOuFalhar(id);
    if (rodada.status !== 'revisao') throw new ErroForge('FORGE_CONFLICT', 'Esta rodada não está aguardando revisão.');
    if (rodada.testes !== 'ok' || rodada.build !== 'ok') throw new ErroForge('FORGE_CONFLICT', 'Testes e build precisam estar verdes para aprovar.');

    const ff = await git(['merge', '--ff-only', rodada.branch]);
    if (ff.estado !== 'sucesso') {
      const noFf = await git(['merge', '--no-ff', '-m', `autoforge/${id}`, rodada.branch]);
      if (noFf.estado !== 'sucesso') {
        throw new ErroForge('FORGE_RUN_FAILED', 'O merge falhou. O worktree continua lá para você revisar.', { saida: noFf.saida });
      }
    }
    // Depois do merge a worktree não serve mais. Se a limpeza falhar, o merge já aconteceu e o dono
    // não perde nada; a rodada fica aprovada do mesmo jeito.
    await limpar(id, rodada.branch);
    const atualizada = atualizar(id, { status: 'aprovada' });
    registrarEvento('autoforge.aprovado', null, null);
    return { rodada: atualizada, reiniciar: true };
  }

  async function descartar(id) {
    const rodada = obterOuFalhar(id);
    if (rodada.status === 'trabalhando') throw new ErroForge('FORGE_CONFLICT', 'Espere a rodada terminar antes de descartar.');
    await limpar(id, rodada.branch);
    const atualizada = atualizar(id, { status: 'descartada' });
    registrarEvento('autoforge.descartado', null, null);
    return atualizada;
  }

  function log(id) {
    const rodada = obterOuFalhar(id);
    const arquivo = caminhoDoLog(rodada.id);
    if (!fs.existsSync(arquivo)) return { texto: 'A IA ainda não escreveu nada.', resumo: null };
    const tamanho = fs.statSync(arquivo).size;
    // A cauda serve ao texto ao vivo. O resumo fica antes dos portões, e a saída do npm test o
    // empurra para fora da janela: quando a rodada fecha, o arquivo inteiro é lido para achá-lo.
    const inteiro = rodada.status === 'trabalhando' ? null : fs.readFileSync(arquivo, 'utf8');
    const resumo = inteiro ? extrairResumo(formatarLog(inteiro)) : null;
    if (tamanho <= LIMITE_LOG) {
      return { texto: formatarLog(inteiro ?? fs.readFileSync(arquivo, 'utf8')), resumo };
    }
    const fd = fs.openSync(arquivo, 'r');
    try {
      const buffer = Buffer.alloc(LIMITE_LOG);
      fs.readSync(fd, buffer, 0, LIMITE_LOG, tamanho - LIMITE_LOG);
      return { texto: `[...começo do log cortado...]\n${formatarLog(buffer.toString('utf8'))}`, resumo };
    } finally {
      fs.closeSync(fd);
    }
  }

  return {
    criar,
    listar: () => ({ rodadas: stmts.listar.all().map(paraDto) }),
    aprovar,
    descartar,
    log,
  };
}
