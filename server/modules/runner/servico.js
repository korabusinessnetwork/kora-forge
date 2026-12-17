import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { ErroForge } from '../../lib/erro.js';
import { canonizar, diretorioDeExecucao, resolverNaRaizCanonica, resolverNoWorkspace } from '../../lib/caminhos.js';
import { executar, parar as pararProcesso, validarComando } from '../../lib/processo.js';
import { checarRequisitos } from './requisitos.js';

// Quando o log vai para o banco. São dois gatilhos, e cada um cobre um formato de saída.
//
// Em rajada, como o `npm install`, o lote manda: cinquenta linhas juntas gravam na hora e o
// temporizador nem chega a disparar. Em conta-gotas, como um dev server que imprime meia dúzia de
// linhas e cala, era o lote que nunca chegava, e sem o tempo o log daquele comando simplesmente
// não existia no banco enquanto ele rodasse (R-11).
//
// Um segundo porque o intervalo não governa a experiência de ninguém: quem olha o painel recebe
// pelo WebSocket, na hora. O banco serve para depois, e ali um segundo é invisível.
const LOTE_MAXIMO = 50;
const INTERVALO_DESPEJO_MS = 1000;

// Runs encerrados com mais de 30 dias e fora dos 30 mais recentes sao removidos no boot.
const RETENCAO_RUN_MS = 30 * 24 * 3600 * 1000;
const RUNS_COM_LOG_GARANTIDO = 30;
const LIMITE_RUNS_LISTADOS = 30;

// A URL que um dev server anuncia é o último passo entre materializar e ver o projeto rodando
// (B-02). Ela vem da saída de um processo, ou seja, de fora, então a aceitação é estreita: só
// loopback, sem caminho, sem domínio. O que sai daqui vira link na tela e nada além disso; nunca
// argumento de comando, porque conteúdo de fora é dado, nunca instrução.
const URL_DE_LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/?$/;

export function urlAnunciada(linha) {
  for (const pedaco of String(linha).split(/\s+/)) {
    const limpo = pedaco.replace(/[.,;:)\]]+$/, '');
    if (URL_DE_LOOPBACK.test(limpo)) return limpo;
  }
  return null;
}

// A idade de um run para a retenção é a do mais recente entre início e fim. Só o fim não basta:
// a reconciliação do boot grava o fim com o relógio do momento, e um relógio atrasado deixa o fim
// antes do início, o que faria um run de ontem parecer ter meses. Datas em ISO 8601 UTC comparam
// como texto, então o maior texto é o instante mais recente.
export function referenciaDeIdade(run) {
  const { iniciado_em: inicio, terminado_em: fim } = run;
  if (!fim) return inicio ?? null;
  if (!inicio) return fim;
  return fim > inicio ? fim : inicio;
}

function erroCampo(caminho, mensagem) {
  return new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho, mensagem }] });
}

// O runner é a única parte do Forge que escreve em disco e executa processo. Ele recebe um plano
// já aprovado e regenerado pelo servidor: nunca conteúdo vindo do cliente (ADR-002, P-02).
export function criarServicoRunner({ db, transmissor, registrarEvento = () => true, log = null }) {
  const stmts = {
    inserirRun: db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES (@id, @project_id, @comando_id, @cmd, @args_json, @cwd, 'rodando', NULL, @agora, NULL)
    `),
    // O fim nunca é gravado antes do início: com o relógio atrasado (boot ou ajuste durante o run),
    // o fim fica igual ao início, e a duração aparece como zero em vez de negativa.
    fecharRun: db.prepare('UPDATE command_runs SET estado = @estado, exit_code = @exit_code, terminado_em = max(@agora, iniciado_em) WHERE id = @id'),
    run: db.prepare('SELECT id, project_id, estado FROM command_runs WHERE id = ?'),
    runPorProjeto: db.prepare('SELECT id FROM command_runs WHERE id = ? AND project_id = ?'),
    inserirLog: db.prepare('INSERT INTO command_logs (run_id, stream, linha, ts) VALUES (?, ?, ?, ?)'),
    // Mesma referência de `referenciaDeIdade`: o `max` de várias colunas do SQLite devolve NULL se
    // alguma for NULL, por isso o COALESCE no fim.
    listarRunsParaRetencao: db.prepare(`
      SELECT id, estado, iniciado_em, terminado_em
      FROM command_runs
      ORDER BY max(iniciado_em, COALESCE(terminado_em, iniciado_em)) DESC, id DESC
    `),
    apagarRun: db.prepare('DELETE FROM command_runs WHERE id = ?'),
    rodando: db.prepare("SELECT id, project_id, comando_id FROM command_runs WHERE estado = 'rodando'"),
    interromperRun: db.prepare("UPDATE command_runs SET estado = 'interrompida', terminado_em = max(@agora, iniciado_em) WHERE id = @id AND estado = 'rodando'"),
    runsProjeto: db.prepare(`
      SELECT id, comando_id, cmd, estado, exit_code, iniciado_em, terminado_em
      FROM command_runs
      WHERE project_id = ?
      ORDER BY max(iniciado_em, COALESCE(terminado_em, iniciado_em)) DESC, id DESC
      LIMIT ${LIMITE_RUNS_LISTADOS}
    `),
    contarRunsProjeto: db.prepare('SELECT count(*) AS total FROM command_runs WHERE project_id = ?'),
    contarLogs: db.prepare('SELECT count(*) AS total FROM command_logs WHERE run_id = ?'),
    listarLogs: db.prepare('SELECT id, stream, linha, ts FROM command_logs WHERE run_id = ? ORDER BY id ASC LIMIT ? OFFSET ?'),
    marcarMaterializado: db.prepare("UPDATE projects SET status = 'materializado', caminho_disco = @caminho, atualizado_em = @agora WHERE id = @id"),
  };
  const gravarLogs = db.transaction((runId, linhas) => {
    for (const { stream, linha, ts } of linhas) stmts.inserirLog.run(runId, stream, linha, ts);
  });
  const apagarRuns = db.transaction((runIds) => {
    let apagados = 0;
    for (const runId of runIds) apagados += stmts.apagarRun.run(runId).changes;
    return apagados;
  });

  function limparRunsAntigos(agora = Date.now()) {
    try {
      const limite = new Date(agora - RETENCAO_RUN_MS).toISOString();
      const runs = stmts.listarRunsParaRetencao.all();
      const protegidos = new Set(
        runs
          .filter((run) => run.estado === 'rodando')
          .map((run) => run.id),
      );
      const encerradosRecentes = runs
        .filter((run) => run.estado !== 'rodando' && run.terminado_em)
        .slice(0, RUNS_COM_LOG_GARANTIDO);
      for (const run of encerradosRecentes) protegidos.add(run.id);

      const elegiveis = runs
        .filter((run) => (
          run.estado !== 'rodando'
          && run.terminado_em
          && referenciaDeIdade(run) < limite
          && !protegidos.has(run.id)
        ))
        .map((run) => run.id);

      return apagarRuns(elegiveis);
    } catch (erro) {
      log?.warn({ err: erro }, 'falha ao aplicar retencao de runs do runner');
      registrarEvento('runner.retencao.falhou', null, null);
      return 0;
    }
  }

  function reconciliarRunsInterrompidos(agora = new Date().toISOString()) {
    const antigos = stmts.rodando.all();
    const atualizados = db.transaction(() => antigos.filter((run) => (
      stmts.interromperRun.run({ id: run.id, agora }).changes > 0
    )))();
    for (const run of atualizados) {
      registrarEvento('comando.interrompido', {
        runId: run.id,
        comandoId: run.comando_id,
        recuperadoNoBoot: true,
      }, run.project_id);
    }
    return atualizados.length;
  }

  function listarRuns(projetoId) {
    const agora = Date.now();
    const runs = stmts.runsProjeto.all(projetoId).map((run) => {
      const inicio = Date.parse(run.iniciado_em);
      const fim = run.terminado_em ? Date.parse(run.terminado_em) : agora;
      return {
        id: run.id,
        comandoId: run.comando_id,
        cmd: run.cmd,
        estado: run.estado,
        exitCode: run.exit_code,
        iniciadoEm: run.iniciado_em,
        terminadoEm: run.terminado_em,
        duracaoMs: Number.isFinite(inicio) && Number.isFinite(fim) ? Math.max(0, fim - inicio) : null,
      };
    });
    return { runs, total: stmts.contarRunsProjeto.get(projetoId).total };
  }

  function listarLogs(projetoId, runId, { limite, deslocamento }) {
    if (!stmts.runPorProjeto.get(runId, projetoId)) {
      throw new ErroForge('FORGE_NOT_FOUND', 'Execução não encontrada para este projeto.');
    }
    const total = stmts.contarLogs.get(runId).total;
    return {
      runId,
      linhas: stmts.listarLogs.all(runId, limite, deslocamento),
      paginacao: {
        limite,
        deslocamento,
        total,
        temMais: deslocamento + limite < total,
      },
      semLogsPersistidos: total === 0,
      aviso: total === 0
        ? 'Este run não tem linhas armazenadas. Pode não ter produzido saída ou o log pode ter sido removido pela retenção.'
        : null,
    };
  }

  const emAndamento = new Map();
  const reservasMaterializacao = new Set();
  const processos = new Map();
  // Despejo pendente por run, para o encerramento gravar o que sobrou em vez de descartar.
  const despejos = new Map();
  let encerrado = false;

  // O callback de um processo pode chegar depois de o servidor começar a encerrar, com o banco
  // já fechado. Gravar aqui é registro, não a operação principal: falhar não pode derrubar nada.
  function gravarComCuidado(acao, contexto) {
    if (encerrado) return false;
    try {
      acao();
      return true;
    } catch (erro) {
      log?.warn({ err: erro, ...contexto }, 'falha ao gravar estado do runner');
      return false;
    }
  }

  const publico = (materializacao) => ({
    projetoId: materializacao.projetoId,
    raiz: materializacao.raiz,
    estado: materializacao.estado,
    arquivos: materializacao.arquivos,
    comandos: materializacao.comandos.map((comando) => ({
      id: comando.id, cmd: comando.cmd, args: comando.args, obrigatorio: comando.obrigatorio,
      longaDuracao: comando.longaDuracao, estado: comando.estado, runId: comando.runId,
      exitCode: comando.exitCode, erro: comando.erro, url: comando.url,
    })),
    indice: materializacao.indice,
    iniciadaEm: materializacao.iniciadaEm,
    terminadaEm: materializacao.terminadaEm,
  });

  function obter(projetoId) {
    const materializacao = emAndamento.get(projetoId);
    return materializacao ? publico(materializacao) : null;
  }

  // Escrita: pastas primeiro, depois os arquivos na ordem do plano (RN-05.4). Todo caminho é
  // revalidado aqui, e não só no plano: defesa em profundidade (C4).
  //
  // A âncora é o workspace canônico, resolvido uma vez, e não a raiz do projeto. Validar contra a
  // raiz do projeto recanonizava essa raiz a cada chamada: se a pasta do projeto virasse junction
  // para fora depois da primeira checagem, as seguintes seguiam o link e aprovavam a escrita lá
  // fora (TOCTOU). Cada destino é revalidado imediatamente antes do mkdir ou do write; a janela
  // que sobra entre a checagem e a chamada ao sistema está registrada como risco residual em C4.
  function escreverArquivos(plano) {
    const relatorio = { criados: [], sobrescritos: [], pulados: [], pendentes: [] };
    const workspaceCanonico = canonizar(path.dirname(plano.raiz));
    const nomeProjeto = path.basename(plano.raiz);
    const destino = (...partes) => resolverNaRaizCanonica(workspaceCanonico, nomeProjeto, ...partes);
    const falhaEscrita = (erro, caminho, indice = 0) => new ErroForge(
      'FORGE_RUN_FAILED',
      `Não deu para escrever ${caminho}: ${erro.message}`,
      {
        issues: [{ caminho, mensagem: erro.message }],
        relatorioParcial: {
          alvoEmFalha: caminho,
          criados: relatorio.criados,
          sobrescritos: relatorio.sobrescritos,
          pulados: relatorio.pulados,
          pendentes: plano.arquivos
            .slice(indice)
            .filter((pendente) => pendente.acao !== 'pular')
            .map((pendente) => pendente.caminho),
        },
      },
    );
    try {
      fs.mkdirSync(destino(), { recursive: true });
      const pastas = new Set(plano.arquivos.map((arquivo) => path.dirname(arquivo.caminho)).filter((pasta) => pasta !== '.'));
      for (const pasta of [...pastas].sort()) fs.mkdirSync(destino(pasta), { recursive: true });
    } catch (erro) {
      if (erro instanceof ErroForge) throw erro;
      throw falhaEscrita(erro, plano.raiz);
    }

    for (let indice = 0; indice < plano.arquivos.length; indice += 1) {
      const arquivo = plano.arquivos[indice];
      if (arquivo.acao === 'pular') {
        relatorio.pulados.push(arquivo.caminho);
        continue;
      }
      const alvo = destino(arquivo.caminho);
      try {
        fs.writeFileSync(alvo, arquivo.conteudo, 'utf8');
      } catch (erro) {
        throw falhaEscrita(erro, arquivo.caminho, indice);
      }
      relatorio[arquivo.acao === 'criar' ? 'criados' : 'sobrescritos'].push(arquivo.caminho);
    }
    return {
      criados: relatorio.criados.length,
      sobrescritos: relatorio.sobrescritos.length,
      pulados: relatorio.pulados.length,
    };
  }

  function finalizar(materializacao, estado) {
    materializacao.estado = estado;
    materializacao.terminadaEm = new Date().toISOString();
    if (estado === 'concluida') {
      if (encerrado) return;
      stmts.marcarMaterializado.run({ id: materializacao.projetoId, caminho: materializacao.raiz, agora: materializacao.terminadaEm });
      registrarEvento('projeto.materializado', { raiz: materializacao.raiz, comandos: materializacao.comandos.length }, materializacao.projetoId);
    }
  }

  function rodarProximo(materializacao) {
    const comando = materializacao.comandos[materializacao.indice];
    if (!comando) return finalizar(materializacao, 'concluida');

    validarComando(comando);
    const workspace = path.dirname(materializacao.raiz);
    let cwd;
    try {
      cwd = diretorioDeExecucao(resolverNoWorkspace(workspace, path.basename(materializacao.raiz)), workspace);
    } catch (erro) {
      // Esta função também roda no fim de um processo filho, fora de qualquer try do chamador:
      // lançar aqui derrubaria o servidor. A recusa para a fila e espera decisão, como uma falha.
      if (!(erro instanceof ErroForge)) throw erro;
      comando.estado = 'falha';
      comando.erro = erro.message;
      materializacao.estado = 'parado_em_falha';
      registrarEvento('comando.falhou', { comandoId: comando.id, estado: 'falha', exitCode: null, codigo: erro.codigo }, materializacao.projetoId);
      return;
    }
    const runId = randomUUID();
    const agora = new Date().toISOString();
    stmts.inserirRun.run({ id: runId, project_id: materializacao.projetoId, comando_id: comando.id, cmd: comando.cmd, args_json: JSON.stringify(comando.args), cwd, agora });

    comando.runId = runId;
    comando.estado = 'rodando';
    materializacao.estado = 'rodando';

    const pendentes = [];
    let temporizadorDespejo = null;

    // `splice` esvazia a fila numa tacada, então o despejo por tempo e o do fim nunca dividem o
    // mesmo lote: quem chega primeiro leva tudo o que estava lá, e o outro encontra a fila vazia.
    const despejar = () => {
      if (temporizadorDespejo) {
        clearTimeout(temporizadorDespejo);
        temporizadorDespejo = null;
      }
      if (pendentes.length === 0) return;
      const lote = pendentes.splice(0, pendentes.length);
      gravarComCuidado(() => gravarLogs(runId, lote), { runId });
    };

    // Só agenda quando há linha esperando, e nunca segura o processo vivo.
    const agendarDespejo = () => {
      if (temporizadorDespejo) return;
      temporizadorDespejo = setTimeout(despejar, INTERVALO_DESPEJO_MS);
      temporizadorDespejo.unref?.();
    };

    despejos.set(runId, despejar);

    const { processo, terminou } = executar({
      cmd: comando.cmd,
      args: comando.args,
      cwd,
      timeoutMs: comando.timeoutMs,
      longaDuracao: comando.longaDuracao,
      onLinha: (stream, linha) => {
        const evento = { tipo: 'linha', stream, linha, ts: new Date().toISOString() };
        pendentes.push({ stream, linha, ts: evento.ts });
        // Só comando de longa duração anuncia servidor, e vale a primeira URL: o Vite imprime a
        // Local antes da Network, e é a Local que interessa.
        if (comando.longaDuracao && comando.url === null) comando.url = urlAnunciada(linha);
        if (pendentes.length >= LOTE_MAXIMO) despejar();
        else agendarDespejo();
        transmissor.publicar(runId, evento);
      },
    });
    processos.set(runId, processo);

    const concluir = (resultado) => {
      despejar();
      despejos.delete(runId);
      processos.delete(runId);
      comando.estado = resultado.estado;
      comando.exitCode = resultado.exitCode;
      comando.erro = resultado.erro;
      gravarComCuidado(() => stmts.fecharRun.run({ id: runId, estado: resultado.estado, exit_code: resultado.exitCode, agora: new Date().toISOString() }), { runId });
      transmissor.publicar(runId, { tipo: 'fim', estado: resultado.estado, exitCode: resultado.exitCode, erro: resultado.erro });
      if (encerrado) return;

      const deuCerto = resultado.estado === 'sucesso' || resultado.estado === 'cancelado';
      registrarEvento(deuCerto ? 'comando.executado' : 'comando.falhou', { comandoId: comando.id, estado: resultado.estado, exitCode: resultado.exitCode }, materializacao.projetoId);

      // Comando obrigatório que falha para a fila e espera decisão humana (RN-05.5). Comando
      // opcional que falha fica registrado e o fluxo segue: exigir decisão sobre algo que o
      // próprio preset marcou como dispensável só adicionaria carga mental.
      if (deuCerto || !comando.obrigatorio) {
        materializacao.indice += 1;
        rodarProximo(materializacao);
        return;
      }
      materializacao.estado = 'parado_em_falha';
    };

    if (comando.longaDuracao) {
      // Processo destacado: não seguramos a fila esperando um dev server que nunca termina.
      comando.estado = 'rodando';
      terminou.then((resultado) => {
        despejar();
        despejos.delete(runId);
        processos.delete(runId);
        gravarComCuidado(() => stmts.fecharRun.run({ id: runId, estado: resultado.estado, exit_code: resultado.exitCode, agora: new Date().toISOString() }), { runId });
        transmissor.publicar(runId, { tipo: 'fim', estado: resultado.estado, exitCode: resultado.exitCode, erro: resultado.erro });
        if (comando.estado === 'rodando') comando.estado = resultado.estado;
      });
      registrarEvento('comando.executado', { comandoId: comando.id, estado: 'rodando', exitCode: null }, materializacao.projetoId);
      materializacao.indice += 1;
      rodarProximo(materializacao);
      return;
    }

    terminou.then(concluir);
  }

  async function materializar({ projeto, preset, plano, hashAprovado, prepararPlanoAtual }) {
    if (reservasMaterializacao.has(projeto.id)
      || (emAndamento.has(projeto.id) && !['concluida', 'abortada'].includes(emAndamento.get(projeto.id).estado))) {
      throw new ErroForge('FORGE_CONFLICT', 'Este projeto já está sendo materializado.');
    }
    reservasMaterializacao.add(projeto.id);

    try {
      const ferramentas = await checarRequisitos(preset, process.cwd());
      const ausentes = ferramentas.filter((ferramenta) => !ferramenta.ok);
      if (ausentes.length > 0) {
        throw new ErroForge('FORGE_TOOL_MISSING', `Falta instalar: ${ausentes.map((f) => f.bin).join(', ')}.`, { ferramentas });
      }

      const atual = prepararPlanoAtual ? prepararPlanoAtual() : { projeto, preset, plano };
      if (hashAprovado && atual.plano.hashBlueprint !== hashAprovado) {
        throw new ErroForge('FORGE_PLAN_STALE', 'O blueprint, o design ou os arquivos do projeto mudaram depois do plano. Gere o plano de novo e confira antes de aprovar.');
      }

      const arquivos = escreverArquivos(atual.plano);
      const materializacao = {
        projetoId: atual.projeto.id,
        raiz: atual.plano.raiz,
        estado: 'escrevendo',
        arquivos,
        comandos: atual.plano.comandos.map((comando) => ({ ...comando, estado: 'pendente', runId: null, exitCode: null, erro: null, url: null })),
        indice: 0,
        iniciadaEm: new Date().toISOString(),
        terminadaEm: null,
      };
      emAndamento.set(atual.projeto.id, materializacao);
      rodarProximo(materializacao);
      return publico(materializacao);
    } finally {
      reservasMaterializacao.delete(projeto.id);
    }
  }

  function decidir(projetoId, acao) {
    const materializacao = emAndamento.get(projetoId);
    if (!materializacao) throw new ErroForge('FORGE_NOT_FOUND', 'Não há materialização em andamento para este projeto.');
    if (materializacao.estado !== 'parado_em_falha') {
      throw erroCampo('acao', 'Só dá para decidir quando a materialização está parada em uma falha.');
    }
    const comando = materializacao.comandos[materializacao.indice];
    if (acao === 'abortar') {
      finalizar(materializacao, 'abortada');
      return publico(materializacao);
    }
    if (acao === 'pular') {
      comando.estado = 'pulado';
      materializacao.indice += 1;
    } else {
      comando.estado = 'pendente';
      comando.exitCode = null;
      comando.erro = null;
    }
    rodarProximo(materializacao);
    return publico(materializacao);
  }

  function pararRun(runId) {
    const linha = stmts.run.get(runId);
    if (!linha) throw new ErroForge('FORGE_NOT_FOUND', 'Execução não encontrada.');
    const processo = processos.get(runId);
    if (linha.estado !== 'rodando' || !processo) throw erroCampo('runId', 'Essa execução já terminou.');
    pararProcesso(processo);
    return { runId, estado: 'cancelado' };
  }

  function encerrarTudo() {
    // Grava o que está na fila **antes** de marcar encerrado: depois disso `gravarComCuidado`
    // recusa escrever, porque o banco pode estar fechando, e as linhas seriam descartadas (R-11).
    for (const despejar of despejos.values()) despejar();
    despejos.clear();

    encerrado = true;
    for (const processo of processos.values()) pararProcesso(processo);
    processos.clear();
  }

  reconciliarRunsInterrompidos();
  limparRunsAntigos();

  return {
    materializar,
    obter,
    decidir,
    pararRun,
    encerrarTudo,
    reconciliarRunsInterrompidos,
    listarRuns,
    listarLogs,
    limparRunsAntigos,
    limparLogsAntigos: limparRunsAntigos,
    checarRequisitos: (preset) => checarRequisitos(preset, process.cwd()),
  };
}
