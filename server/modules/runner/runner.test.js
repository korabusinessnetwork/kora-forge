import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { criarAppDeTeste, criarPastaTemporaria, apagarQuandoLiberar } from '../../testes/apoio.js';
import { criarServicoRunner, referenciaDeIdade, urlAnunciada } from './servico.js';
import { materializacaoSchema } from '../../../shared/schemas/materializacao.js';

let contexto;
const temporarias = [];
afterEach(async () => {
  if (contexto) {
    contexto.app.servicos.runner.encerrarTudo();
    await contexto.fechar();
    contexto = null;
  }
  // Matar árvore de processos no Windows é assíncrono: o `taskkill` que o `encerrarTudo` dispara
  // leva alguns milissegundos para derrubar os descendentes, e até lá eles seguram os arquivos.
  // Tentar de novo é a resposta certa; apagar de primeira era o que só funcionava quando o Forge
  // deixava neto vivo (R-12).
  while (temporarias.length > 0) await apagarQuandoLiberar(temporarias.pop());
});
function novo() { contexto = criarAppDeTeste(); return contexto; }
function workspace() {
  const p = criarPastaTemporaria('kora-forge-run-');
  temporarias.push(p);
  return p;
}

const post = (ctx, url, payload) => ctx.app.inject({ method: 'POST', url, headers: ctx.cabecalhos, payload });
const get = (ctx, url) => ctx.app.inject({ method: 'GET', url, headers: ctx.cabecalhos });
const patch = (ctx, url, payload) => ctx.app.inject({ method: 'PATCH', url, headers: ctx.cabecalhos, payload });

// Os scripts vão dentro do próprio plano: o runner escreve e depois executa, com cwd na raiz.
const arquivo = (caminho, conteudo, acao = 'criar') => ({ caminho, acao, tamanho: Buffer.byteLength(conteudo), tamanhoAtual: acao === 'criar' ? null : 1, template: 'teste', conteudo });
const comando = (id, args, extra = {}) => ({ id, cmd: 'node', args, obrigatorio: true, longaDuracao: false, timeoutMs: 20000, ...extra });

function plano(raiz, comandos, arquivosExtras = []) {
  const arquivos = [
    arquivo('CLAUDE.md', '# projeto de teste\n'),
    arquivo('docs/00_VISAO/README.md', '# visao\n'),
    arquivo('ok.js', 'console.log("feito");\n'),
    arquivo('falha.js', 'console.error("quebrou");process.exit(2);\n'),
    arquivo('longa.js', 'setInterval(() => {}, 1000);console.log("servindo");\n'),
    ...arquivosExtras,
  ];
  return {
    hashBlueprint: `sha256:${'a'.repeat(64)}`,
    raiz,
    arquivos,
    comandos,
    pendencias: [],
    totais: { arquivos: arquivos.length, bytes: 0, conflitos: arquivos.filter((a) => a.acao === 'sobrescrever').length, pulados: arquivos.filter((a) => a.acao === 'pular').length },
  };
}

async function esperar(condicao, limiteMs = 15000) {
  const fim = Date.now() + limiteMs;
  while (Date.now() < fim) {
    if (condicao()) return true;
    await new Promise((resolver) => setTimeout(resolver, 20));
  }
  return false;
}

async function projetoEm(ctx, ws) {
  await patch(ctx, '/api/settings', { workspace: ws });
  const criado = await post(ctx, '/api/projects', { nome: 'Alvo', presetId: 'criar-site' });
  return criado.json().data.projeto;
}

describe('escrita de arquivos', () => {
  it('revalida o hash após checar requisitos e não escreve um plano obsoleto', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    fs.mkdirSync(raiz);
    fs.writeFileSync(path.join(raiz, 'CLAUDE.md'), 'alterado durante a checagem');
    const preset = { requisitos: [] };
    const planoAtual = plano(raiz, []);
    planoAtual.hashBlueprint = `sha256:${'b'.repeat(64)}`;

    await expect(ctx.app.servicos.runner.materializar({
      projeto,
      preset,
      plano: planoAtual,
      hashAprovado: `sha256:${'a'.repeat(64)}`,
      prepararPlanoAtual: () => ({ projeto, preset, plano: planoAtual }),
    })).rejects.toMatchObject({ codigo: 'FORGE_PLAN_STALE' });
    expect(fs.readFileSync(path.join(raiz, 'CLAUDE.md'), 'utf8')).toBe('alterado durante a checagem');
    expect(fs.existsSync(path.join(raiz, 'docs', '00_VISAO', 'README.md'))).toBe(false);
    await expect(ctx.app.servicos.runner.materializar({
      projeto, preset, plano: plano(raiz, []),
    })).resolves.toMatchObject({ projetoId: projeto.id });
  });

  it('cria pastas e arquivos, pula os idênticos e conta cada ação', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const { runner } = ctx.app.servicos;

    const resultado = await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(raiz, [], [arquivo('ja-existe.md', 'novo\n', 'pular')]),
    });

    expect(materializacaoSchema.safeParse(resultado).success).toBe(true);
    expect(resultado.arquivos).toEqual({ criados: 5, sobrescritos: 0, pulados: 1 });
    expect(fs.readFileSync(path.join(raiz, 'CLAUDE.md'), 'utf8')).toBe('# projeto de teste\n');
    expect(fs.readFileSync(path.join(raiz, 'docs/00_VISAO/README.md'), 'utf8')).toBe('# visao\n');
    expect(fs.existsSync(path.join(raiz, 'ja-existe.md'))).toBe(false);
    expect(resultado.estado).toBe('concluida');
  });

  it('sobrescreve o que o plano mandou sobrescrever e preserva o resto', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    fs.mkdirSync(raiz, { recursive: true });
    fs.writeFileSync(path.join(raiz, 'CLAUDE.md'), 'conteúdo antigo');
    fs.writeFileSync(path.join(raiz, 'meu-arquivo.md'), 'não mexer');

    const meuPlano = plano(raiz, []);
    meuPlano.arquivos[0] = arquivo('CLAUDE.md', '# novo\n', 'sobrescrever');
    const resultado = await ctx.app.servicos.runner.materializar({ projeto, preset: { requisitos: [] }, plano: meuPlano });

    expect(resultado.arquivos.sobrescritos).toBe(1);
    expect(fs.readFileSync(path.join(raiz, 'CLAUDE.md'), 'utf8')).toBe('# novo\n');
    expect(fs.readFileSync(path.join(raiz, 'meu-arquivo.md'), 'utf8')).toBe('não mexer');
  });

  it('caminho que tenta sair da raiz é recusado antes de escrever', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const malicioso = plano(raiz, [], [arquivo('../fora.md', 'não deveria existir\n')]);
    let erro;
    try { await ctx.app.servicos.runner.materializar({ projeto, preset: { requisitos: [] }, plano: malicioso }); } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
    expect(fs.existsSync(path.join(ws, 'fora.md'))).toBe(false);
  });

  it('recusa escrita por ancestral symlink externo antes de criar arquivos', async (contextoDeTeste) => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const fora = workspace();
    fs.mkdirSync(raiz, { recursive: true });

    try {
      fs.symlinkSync(fora, path.join(raiz, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
    } catch (erro) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(erro.code)) contextoDeTeste.skip();
      throw erro;
    }

    await expect(ctx.app.servicos.runner.materializar({
      projeto,
      preset: { requisitos: [] },
      plano: plano(raiz, [], [arquivo(path.join('escape', 'novo', 'arquivo.md'), 'não escrever')]),
    })).rejects.toMatchObject({ codigo: 'FORGE_PATH_FORBIDDEN' });
    expect(fs.existsSync(path.join(fora, 'novo', 'arquivo.md'))).toBe(false);
  });

  it('valida a raiz do projeto antes de criar uma raiz que seja symlink externo', async (contextoDeTeste) => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo-link');
    const fora = workspace();

    try {
      fs.symlinkSync(fora, raiz, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (erro) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(erro.code)) contextoDeTeste.skip();
      throw erro;
    }

    await expect(ctx.app.servicos.runner.materializar({
      projeto,
      preset: { requisitos: [] },
      plano: plano(raiz, [], [arquivo('arquivo.md', 'não escrever')]),
    })).rejects.toMatchObject({ codigo: 'FORGE_PATH_FORBIDDEN' });
    expect(fs.readdirSync(fora)).toEqual([]);
  });

  // TOCTOU: a raiz do projeto passa na primeira checagem e, logo depois de criada, vira junction
  // para fora. Antes, cada pasta era validada contra a raiz do projeto recanonizada, que já seguia
  // o link, e a escrita ia parar fora do workspace.
  it('recusa a escrita quando a raiz do projeto vira junction para fora entre validações', async (contextoDeTeste) => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const fora = workspace();
    const tipoDeLink = process.platform === 'win32' ? 'junction' : 'dir';

    // Sonda: sem permissão para criar link, o cenário não é reproduzível nesta máquina.
    try {
      fs.symlinkSync(fora, path.join(ws, 'sonda'), tipoDeLink);
      fs.unlinkSync(path.join(ws, 'sonda'));
    } catch (erro) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(erro.code)) contextoDeTeste.skip();
      throw erro;
    }

    const mkdirOriginal = fs.mkdirSync;
    let trocou = false;
    const espiao = vi.spyOn(fs, 'mkdirSync').mockImplementation((alvo, opcoes) => {
      const resultado = mkdirOriginal.call(fs, alvo, opcoes);
      if (!trocou && path.basename(String(alvo)) === 'alvo') {
        trocou = true;
        fs.rmSync(raiz, { recursive: true, force: true });
        fs.symlinkSync(fora, raiz, tipoDeLink);
      }
      return resultado;
    });

    try {
      await expect(ctx.app.servicos.runner.materializar({
        projeto,
        preset: { requisitos: [] },
        plano: plano(raiz, []),
      })).rejects.toMatchObject({ codigo: 'FORGE_PATH_FORBIDDEN' });
    } finally {
      espiao.mockRestore();
    }
    expect(trocou).toBe(true);
    expect(fs.readdirSync(fora)).toEqual([]);
  });

  it('reporta escritas e pendências quando a escrita parcial falha, sem reverter arquivos', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    fs.mkdirSync(path.join(raiz, 'bloqueado.txt'), { recursive: true });

    let erro;
    try {
      await ctx.app.servicos.runner.materializar({
        projeto,
        preset: { requisitos: [] },
        plano: plano(raiz, [], [
          arquivo('primeiro.txt', 'já escrito'),
          arquivo('bloqueado.txt', 'não pode escrever'),
          arquivo('depois.txt', 'aguardando'),
        ]),
      });
    } catch (falha) {
      erro = falha;
    }

    expect(erro?.codigo).toBe('FORGE_RUN_FAILED');
    expect(erro?.detalhe.relatorioParcial).toEqual({
      alvoEmFalha: 'bloqueado.txt',
      criados: ['CLAUDE.md', 'docs/00_VISAO/README.md', 'ok.js', 'falha.js', 'longa.js', 'primeiro.txt'],
      sobrescritos: [],
      pulados: [],
      pendentes: ['bloqueado.txt', 'depois.txt'],
    });
    expect(fs.readFileSync(path.join(raiz, 'primeiro.txt'), 'utf8')).toBe('já escrito');
    await expect(ctx.app.servicos.runner.materializar({
      projeto,
      preset: { requisitos: [] },
      plano: plano(raiz, []),
    })).resolves.toMatchObject({ projetoId: projeto.id });
  });
});

describe('execução de comandos', () => {
  it('roda em ordem, grava run e log, emite eventos e conclui', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const { runner } = ctx.app.servicos;

    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(raiz, [comando('um', ['ok.js']), comando('dois', ['ok.js'])]) });
    expect(await esperar(() => runner.obter(projeto.id).estado === 'concluida')).toBe(true);

    const estado = runner.obter(projeto.id);
    expect(estado.comandos.map((c) => c.estado)).toEqual(['sucesso', 'sucesso']);
    expect(estado.comandos.every((c) => c.exitCode === 0 && c.runId)).toBe(true);

    const runs = ctx.db.prepare('SELECT comando_id, cmd, args_json, cwd, estado, exit_code FROM command_runs ORDER BY iniciado_em').all();
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({ comando_id: 'um', cmd: 'node', estado: 'sucesso', exit_code: 0 });
    expect(JSON.parse(runs[0].args_json)).toEqual(['ok.js']);
    // .native expande nome curto 8.3: o cwd gravado é o caminho real, e a raiz pode vir curta (CI).
    expect(fs.realpathSync.native(runs[0].cwd)).toBe(fs.realpathSync.native(raiz));

    const logs = ctx.db.prepare('SELECT stream, linha FROM command_logs ORDER BY id').all();
    expect(logs).toEqual([{ stream: 'stdout', linha: 'feito' }, { stream: 'stdout', linha: 'feito' }]);

    const eventos = ctx.db.prepare('SELECT nome FROM events WHERE project_id = ? ORDER BY id').all(projeto.id).map((e) => e.nome);
    expect(eventos.filter((n) => n === 'comando.executado')).toHaveLength(2);
    expect(eventos).toContain('projeto.materializado');

    const linha = ctx.db.prepare('SELECT status, caminho_disco FROM projects WHERE id = ?').get(projeto.id);
    expect(linha).toEqual({ status: 'materializado', caminho_disco: raiz });
  });

  it('falha para a fila, registra e espera decisão humana', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('quebra', ['falha.js']), comando('depois', ['ok.js'])]) });
    expect(await esperar(() => runner.obter(projeto.id).estado === 'parado_em_falha')).toBe(true);

    const estado = runner.obter(projeto.id);
    expect(estado.comandos[0]).toMatchObject({ estado: 'falha', exitCode: 2 });
    expect(estado.comandos[1].estado).toBe('pendente');
    expect(estado.indice).toBe(0);
    expect(ctx.db.prepare("SELECT count(*) AS n FROM events WHERE nome = 'comando.falhou'").get().n).toBe(1);
    expect(ctx.db.prepare("SELECT count(*) AS n FROM events WHERE nome = 'projeto.materializado'").get().n).toBe(0);
    expect(ctx.db.prepare('SELECT linha FROM command_logs WHERE stream = ?').all('stderr').map((l) => l.linha)).toEqual(['quebrou']);
  });

  it('pular segue para o próximo, repetir roda de novo, abortar encerra', async () => {
    const ctx = novo();
    const ws = workspace();
    const { runner } = ctx.app.servicos;

    const projeto = await projetoEm(ctx, ws);
    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('quebra', ['falha.js']), comando('depois', ['ok.js'])]) });
    await esperar(() => runner.obter(projeto.id).estado === 'parado_em_falha');

    runner.decidir(projeto.id, 'repetir');
    expect(await esperar(() => runner.obter(projeto.id).estado === 'parado_em_falha' && ctx.db.prepare('SELECT count(*) AS n FROM command_runs').get().n === 2)).toBe(true);

    runner.decidir(projeto.id, 'pular');
    expect(await esperar(() => runner.obter(projeto.id).estado === 'concluida')).toBe(true);
    expect(runner.obter(projeto.id).comandos.map((c) => c.estado)).toEqual(['pulado', 'sucesso']);
    expect(ctx.db.prepare('SELECT status FROM projects WHERE id = ?').get(projeto.id).status).toBe('materializado');
  });

  it('abortar encerra sem materializar e deixa o disco como está', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const { runner } = ctx.app.servicos;

    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(raiz, [comando('quebra', ['falha.js'])]) });
    await esperar(() => runner.obter(projeto.id).estado === 'parado_em_falha');
    const estado = runner.decidir(projeto.id, 'abortar');

    expect(estado.estado).toBe('abortada');
    expect(estado.terminadaEm).not.toBeNull();
    expect(fs.existsSync(path.join(raiz, 'CLAUDE.md'))).toBe(true);
    expect(ctx.db.prepare('SELECT status FROM projects WHERE id = ?').get(projeto.id).status).toBe('rascunho');
  });

  it('decidir fora de falha responde erro de validação', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;
    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]) });
    await esperar(() => runner.obter(projeto.id).estado === 'concluida');
    expect(() => runner.decidir(projeto.id, 'repetir')).toThrow(/parada em uma falha/);
    expect(() => runner.decidir('outro-projeto', 'repetir')).toThrow(/materialização em andamento/);
  });

  it('comando de longa duração não segura a fila e continua vivo', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('dev', ['longa.js'], { longaDuracao: true, obrigatorio: false })]),
    });
    expect(await esperar(() => runner.obter(projeto.id).estado === 'concluida')).toBe(true);
    const dev = runner.obter(projeto.id).comandos[0];
    expect(dev.estado).toBe('rodando');

    const parada = runner.pararRun(dev.runId);
    expect(parada).toEqual({ runId: dev.runId, estado: 'cancelado' });
    expect(await esperar(() => ctx.db.prepare('SELECT estado FROM command_runs WHERE id = ?').get(dev.runId).estado === 'cancelado')).toBe(true);
    expect(() => runner.pararRun(dev.runId)).toThrow(/já terminou/);
    expect(() => runner.pararRun('inexistente')).toThrow(/não encontrada/);
  });

  it('comando opcional que falha não segura a fila; obrigatório segura', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('opcional', ['falha.js'], { obrigatorio: false }), comando('depois', ['ok.js'])]),
    });
    expect(await esperar(() => runner.obter(projeto.id).estado === 'concluida')).toBe(true);
    expect(runner.obter(projeto.id).comandos.map((c) => c.estado)).toEqual(['falha', 'sucesso']);
    expect(ctx.db.prepare("SELECT count(*) AS n FROM events WHERE nome = 'comando.falhou'").get().n).toBe(1);
    expect(ctx.db.prepare('SELECT status FROM projects WHERE id = ?').get(projeto.id).status).toBe('materializado');
  });

  it('timeout mata o comando e para a fila', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;
    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('lento', ['longa.js'], { timeoutMs: 300 })]) });
    expect(await esperar(() => runner.obter(projeto.id).estado === 'parado_em_falha')).toBe(true);
    expect(runner.obter(projeto.id).comandos[0].estado).toBe('timeout');
    expect(ctx.db.prepare('SELECT estado FROM command_runs').get().estado).toBe('timeout');
  });

  it('materialização ainda rodando recusa uma segunda do mesmo projeto', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;
    // Comando que segura a fila: com dev server destacado a materialização já estaria concluída.
    const meuPlano = plano(path.join(ws, 'alvo'), [comando('preso', ['longa.js'], { timeoutMs: 5000 })]);
    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: meuPlano });
    expect(runner.obter(projeto.id).estado).toBe('rodando');
    await expect(runner.materializar({ projeto, preset: { requisitos: [] }, plano: meuPlano })).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
    runner.encerrarTudo();
  });

  it('reserva o projeto antes do primeiro await e só uma chamada concorrente escreve', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    const { runner } = ctx.app.servicos;
    const primeira = runner.materializar({
      projeto,
      preset: { requisitos: [] },
      plano: plano(raiz, [], [arquivo('corrida.txt', 'primeira')]),
    });
    const segunda = runner.materializar({
      projeto,
      preset: { requisitos: [] },
      plano: plano(raiz, [], [arquivo('corrida.txt', 'segunda')]),
    });

    await expect(segunda).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
    await expect(primeira).resolves.toMatchObject({ projetoId: projeto.id });
    expect(fs.readFileSync(path.join(raiz, 'corrida.txt'), 'utf8')).toBe('primeira');
  });

  it('materialização concluída não impede materializar de novo', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;
    const meuPlano = plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]);
    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: meuPlano });
    await esperar(() => runner.obter(projeto.id).estado === 'concluida');
    // materializar devolve o estado logo depois de começar: rodando, não concluída.
    const segunda = await runner.materializar({ projeto, preset: { requisitos: [] }, plano: meuPlano });
    expect(segunda.estado).toBe('rodando');
    expect(await esperar(() => runner.obter(projeto.id).estado === 'concluida')).toBe(true);
  });

  it('ferramenta ausente recusa antes de escrever qualquer byte', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const raiz = path.join(ws, 'alvo');
    let erro;
    try {
      await ctx.app.servicos.runner.materializar({ projeto, preset: { requisitos: [{ bin: 'docker' }] }, plano: plano(raiz, []) });
    } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_TOOL_MISSING');
    expect(erro.message).toContain('docker');
    expect(erro.detalhe.ferramentas.find((f) => f.bin === 'docker').ok).toBe(false);
    expect(fs.existsSync(raiz)).toBe(false);
    await expect(ctx.app.servicos.runner.materializar({
      projeto, preset: { requisitos: [] }, plano: plano(raiz, []),
    })).resolves.toMatchObject({ projetoId: projeto.id });
  });
});

// R-11. O log ia para o banco em lote de cinquenta linhas, ou no fim do comando. Um dev server
// imprime meia dúzia de linhas e não termina nunca, então o log dele simplesmente não existia no
// banco enquanto ele rodava. Foi assim que a prova da Fase 1 achou zero linhas para um comando
// visivelmente em execução.
describe('retencao dos logs de comando', () => {
  it('apaga logs antigos fora dos 30 runs recentes e protege runs ativos', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const agora = Date.now();
    const inserirRun = ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES (?, ?, 'teste', 'node', '[]', ?, ?, NULL, ?, ?)
    `);
    const inserirLog = ctx.db.prepare(`
      INSERT INTO command_logs (run_id, stream, linha, ts)
      VALUES (?, 'stdout', 'log', ?)
    `);

    for (let i = 0; i < 34; i += 1) {
      const id = `run-${String(i).padStart(2, '0')}`;
      const idadeDias = 65 - i;
      const iniciadoEm = new Date(agora - idadeDias * 24 * 3600 * 1000).toISOString();
      const ativo = i === 33;
      const terminadoEm = ativo ? null : iniciadoEm;
      const estado = ativo ? 'rodando' : 'sucesso';
      inserirRun.run(id, projeto.id, ws, estado, iniciadoEm, terminadoEm);
      inserirLog.run(id, iniciadoEm);
    }

    const apagados = ctx.app.servicos.runner.limparLogsAntigos(agora);

    expect(apagados).toBe(3);
    for (const id of ['run-00', 'run-01', 'run-02']) {
      expect(ctx.db.prepare('SELECT count(*) AS n FROM command_logs WHERE run_id = ?').get(id).n).toBe(0);
      expect(ctx.db.prepare('SELECT count(*) AS n FROM command_runs WHERE id = ?').get(id).n).toBe(0);
    }
    for (const id of ['run-03', 'run-04', 'run-30', 'run-33']) {
      expect(ctx.db.prepare('SELECT count(*) AS n FROM command_logs WHERE run_id = ?').get(id).n).toBe(1);
      expect(ctx.db.prepare('SELECT count(*) AS n FROM command_runs WHERE id = ?').get(id).n).toBe(1);
    }

    inserirLog.run('run-33', new Date(agora).toISOString());
    ctx.app.servicos.runner.limparLogsAntigos(agora);
    expect(ctx.db.prepare('SELECT count(*) AS n FROM command_logs WHERE run_id = ?').get('run-33').n).toBe(2);
  });

  it('não apaga logs recentes nem logs quando existem menos de 30 runs', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);

    const runId = 'run-unico';
    const agora = new Date().toISOString();
    ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES (?, ?, 'teste', 'node', '[]', ?, 'sucesso', 0, ?, ?)
    `).run(runId, projeto.id, ws, agora, agora);
    ctx.db.prepare(`
      INSERT INTO command_logs (run_id, stream, linha, ts)
      VALUES (?, 'stdout', 'recente', ?)
    `).run(runId, agora);

    expect(ctx.app.servicos.runner.limparLogsAntigos(Date.now())).toBe(0);
    expect(ctx.db.prepare('SELECT count(*) AS n FROM command_logs WHERE run_id = ?').get(runId).n).toBe(1);
  });

  const DIA_MS = 24 * 3600 * 1000;
  const inserirRunEncerrado = (ctx, projetoId, cwd, id, iniciadoEm, terminadoEm) => ctx.db.prepare(`
    INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
    VALUES (?, ?, 'teste', 'node', '[]', ?, 'sucesso', 0, ?, ?)
  `).run(id, projetoId, cwd, iniciadoEm, terminadoEm);
  const existeRun = (ctx, id) => ctx.db.prepare('SELECT count(*) AS n FROM command_runs WHERE id = ?').get(id).n === 1;

  it('mantém todos os runs recentes, mesmo além dos 30, e só apaga os antigos', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const agora = Date.now();
    const recentes = [];
    for (let i = 0; i < 35; i += 1) {
      const id = `recente-${String(i).padStart(2, '0')}`;
      const quando = new Date(agora - 5 * DIA_MS - i * 1000).toISOString();
      inserirRunEncerrado(ctx, projeto.id, ws, id, quando, quando);
      recentes.push(id);
    }
    const antigos = ['antigo-0', 'antigo-1', 'antigo-2'];
    antigos.forEach((id, i) => {
      const quando = new Date(agora - 60 * DIA_MS - i * 1000).toISOString();
      inserirRunEncerrado(ctx, projeto.id, ws, id, quando, quando);
    });

    expect(ctx.app.servicos.runner.limparRunsAntigos(agora)).toBe(3);
    expect(recentes.every((id) => existeRun(ctx, id))).toBe(true);
    expect(antigos.some((id) => existeRun(ctx, id))).toBe(false);
  });

  it('usa o mais recente entre início e fim: relógio atrasado na reconciliação não apaga run novo', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const agora = Date.now();
    // Trinta runs de dois dias ocupam a proteção dos 30 mais recentes se a ordem usar só o fim.
    for (let i = 0; i < 30; i += 1) {
      const quando = new Date(agora - 2 * DIA_MS - i * 1000).toISOString();
      inserirRunEncerrado(ctx, projeto.id, ws, `normal-${String(i).padStart(2, '0')}`, quando, quando);
    }
    // Começou ontem; a reconciliação, com o relógio dois meses atrás, gravou o fim antes do início.
    inserirRunEncerrado(
      ctx, projeto.id, ws, 'relogio-atrasado',
      new Date(agora - DIA_MS).toISOString(),
      new Date(agora - 60 * DIA_MS).toISOString(),
    );

    expect(ctx.app.servicos.runner.limparRunsAntigos(agora)).toBe(0);
    expect(existeRun(ctx, 'relogio-atrasado')).toBe(true);
  });

  it('banco sem runs devolve zero', () => {
    const ctx = novo();
    expect(ctx.db.prepare('SELECT count(*) AS n FROM command_runs').get().n).toBe(0);
    expect(ctx.app.servicos.runner.limparRunsAntigos(Date.now())).toBe(0);
  });

  it('falha na retenção devolve zero, não derruba o boot e registra runner.retencao.falhou', () => {
    const ctx = novo();
    // Mesmo banco real, mas a consulta da retenção quebra como quebraria com o disco falhando.
    const dbFalho = {
      prepare: (sql) => (sql.includes('SELECT id, estado, iniciado_em, terminado_em')
        ? { all: () => { throw new Error('disk I/O error'); } }
        : ctx.db.prepare(sql)),
      transaction: (fn) => ctx.db.transaction(fn),
    };
    const registrarEvento = vi.fn(() => true);
    const log = { warn: vi.fn() };

    let runner;
    expect(() => {
      runner = criarServicoRunner({ db: dbFalho, transmissor: { publicar() {} }, registrarEvento, log });
    }).not.toThrow();
    registrarEvento.mockClear();

    expect(runner.limparRunsAntigos(Date.now())).toBe(0);
    expect(registrarEvento).toHaveBeenCalledWith('runner.retencao.falhou', null, null);
    expect(log.warn).toHaveBeenCalled();
    runner.encerrarTudo();
  });
});

describe('referenciaDeIdade', () => {
  it.each([
    ['fim depois do início', { iniciado_em: '2026-12-01T00:00:00.000Z', terminado_em: '2026-12-02T00:00:00.000Z' }, '2026-12-02T00:00:00.000Z'],
    ['fim antes do início (relógio atrasado)', { iniciado_em: '2026-12-10T00:00:00.000Z', terminado_em: '2026-10-01T00:00:00.000Z' }, '2026-12-10T00:00:00.000Z'],
    ['ainda sem fim', { iniciado_em: '2026-12-01T00:00:00.000Z', terminado_em: null }, '2026-12-01T00:00:00.000Z'],
    ['iguais', { iniciado_em: '2026-12-01T00:00:00.000Z', terminado_em: '2026-12-01T00:00:00.000Z' }, '2026-12-01T00:00:00.000Z'],
    ['sem nenhuma data', { iniciado_em: null, terminado_em: null }, null],
  ])('%s', (_rotulo, run, esperado) => {
    expect(referenciaDeIdade(run)).toBe(esperado);
  });
});

describe('recuperação e histórico persistido', () => {
  it('migra o estado interrompida sem perder runs ou linhas já persistidos', () => {
    const db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    try {
      db.exec(`
        CREATE TABLE projects (id TEXT PRIMARY KEY);
        INSERT INTO projects (id) VALUES ('projeto-migracao');
        CREATE TABLE command_runs (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          comando_id TEXT NOT NULL,
          cmd TEXT NOT NULL,
          args_json TEXT NOT NULL,
          cwd TEXT NOT NULL,
          estado TEXT NOT NULL DEFAULT 'rodando'
            CHECK (estado IN ('rodando','sucesso','falha','cancelado','timeout')),
          exit_code INTEGER,
          iniciado_em TEXT NOT NULL,
          terminado_em TEXT
        );
        CREATE TABLE command_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          run_id TEXT NOT NULL REFERENCES command_runs(id) ON DELETE CASCADE,
          stream TEXT NOT NULL CHECK (stream IN ('stdout','stderr')),
          linha TEXT NOT NULL,
          ts TEXT NOT NULL
        );
        INSERT INTO command_runs VALUES ('run-antigo','projeto-migracao','install','npm','[]','.', 'sucesso',0,'2026-12-01T00:00:00.000Z','2026-12-01T00:01:00.000Z');
        INSERT INTO command_logs (run_id, stream, linha, ts) VALUES ('run-antigo','stdout','preservada','2026-12-01T00:00:01.000Z');
      `);

      const migration = fs.readFileSync(new URL('../../db/migrations/20261214_recuperacao_retencao_runs.sql', import.meta.url), 'utf8');
      db.transaction(() => db.exec(migration))();

      expect(db.prepare('SELECT estado FROM command_runs WHERE id = ?').get('run-antigo').estado).toBe('sucesso');
      expect(db.prepare('SELECT linha FROM command_logs WHERE run_id = ?').get('run-antigo').linha).toBe('preservada');
      expect(() => db.prepare("UPDATE command_runs SET estado = 'interrompida' WHERE id = 'run-antigo'").run()).not.toThrow();
      db.prepare("DELETE FROM command_runs WHERE id = 'run-antigo'").run();
      expect(db.prepare('SELECT count(*) AS total FROM command_logs').get().total).toBe(0);
    } finally {
      db.close();
    }
  });

  it('relógio atrasado no boot não grava fim antes do início', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const iniciadoEm = '2026-12-14T10:00:00.000Z';
    ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES ('run-atrasado', ?, 'instalar', 'npm', '[]', ?, 'rodando', NULL, ?, NULL)
    `).run(projeto.id, ws, iniciadoEm);

    expect(ctx.app.servicos.runner.reconciliarRunsInterrompidos('2026-12-01T00:00:00.000Z')).toBe(1);
    expect(ctx.db.prepare('SELECT estado, terminado_em FROM command_runs WHERE id = ?').get('run-atrasado')).toEqual({
      estado: 'interrompida',
      terminado_em: iniciadoEm,
    });
  });

  it('a listagem ordena pela mesma referência da retenção, mesmo com fim antigo gravado antes do início', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const inserirRun = ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES (?, ?, 'instalar', 'npm', '[]', ?, ?, ?, ?, ?)
    `);
    // Linha de antes da correção: começou por último, mas o fim veio de um relógio atrasado.
    inserirRun.run('run-recente-fim-errado', projeto.id, ws, 'interrompida', null, '2026-12-14T10:00:00.000Z', '2026-12-01T00:00:00.000Z');
    inserirRun.run('run-meio', projeto.id, ws, 'sucesso', 0, '2026-12-10T00:00:00.000Z', '2026-12-10T00:01:00.000Z');

    const { runs } = ctx.app.servicos.runner.listarRuns(projeto.id);
    expect(runs.map((r) => r.id)).toEqual(['run-recente-fim-errado', 'run-meio']);
    expect(runs[0].duracaoMs).toBe(0);
  });

  it('marca runs rodando como interrompidos com evento e mantém a reconciliação idempotente', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const iniciadoEm = '2026-12-13T23:00:00.000Z';
    const inserirRun = ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES (?, ?, 'instalar', 'npm', '[]', ?, ?, ?, ?, ?)
    `);
    inserirRun.run('run-ativo', projeto.id, ws, 'rodando', null, iniciadoEm, null);
    inserirRun.run('run-concluido', projeto.id, ws, 'sucesso', 0, iniciadoEm, iniciadoEm);

    const agora = '2026-12-14T01:00:00.000Z';
    expect(ctx.app.servicos.runner.reconciliarRunsInterrompidos(agora)).toBe(1);
    expect(ctx.app.servicos.runner.reconciliarRunsInterrompidos(agora)).toBe(0);
    expect(ctx.db.prepare('SELECT estado, terminado_em FROM command_runs WHERE id = ?').get('run-ativo')).toEqual({
      estado: 'interrompida',
      terminado_em: agora,
    });
    expect(ctx.db.prepare('SELECT estado, terminado_em FROM command_runs WHERE id = ?').get('run-concluido')).toEqual({
      estado: 'sucesso',
      terminado_em: iniciadoEm,
    });
    const eventos = ctx.db.prepare("SELECT nome, project_id, payload_json FROM events WHERE nome = 'comando.interrompido'").all();
    expect(eventos).toHaveLength(1);
    expect(eventos[0].project_id).toBe(projeto.id);
    expect(JSON.parse(eventos[0].payload_json)).toMatchObject({ runId: 'run-ativo', comandoId: 'instalar', recuperadoNoBoot: true });
  });

  it('lista runs e consulta logs em páginas autenticadas, com aviso quando não há linhas', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const agora = new Date().toISOString();
    ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES ('run-historico', ?, 'instalar', 'npm', '[]', ?, 'interrompida', NULL, ?, ?)
    `).run(projeto.id, ws, agora, agora);
    ctx.db.prepare(`
      INSERT INTO command_logs (run_id, stream, linha, ts) VALUES ('run-historico', 'stderr', 'erro recuperável', ?)
    `).run(agora);

    const lista = await get(ctx, `/api/projects/${projeto.id}/runs`);
    expect(lista.statusCode).toBe(200);
    expect(lista.json().data.runs[0]).toMatchObject({ id: 'run-historico', estado: 'interrompida', exitCode: null });
    expect(lista.json().data.runs[0].duracaoMs).toBe(0);

    const pagina = await get(ctx, `/api/projects/${projeto.id}/runs/run-historico/logs?limite=1&deslocamento=0`);
    expect(pagina.statusCode).toBe(200);
    expect(pagina.json().data.linhas).toMatchObject([{ stream: 'stderr', linha: 'erro recuperável' }]);
    expect(pagina.json().data.paginacao).toMatchObject({ limite: 1, deslocamento: 0, total: 1, temMais: false });

    const errado = await get(ctx, `/api/projects/${projeto.id}/runs/run-inexistente/logs`);
    expect(errado.statusCode).toBe(404);
    expect((await get(ctx, `/api/projects/${projeto.id}/runs/run-historico/logs?limite=201`)).statusCode).toBe(400);
    const semToken = await ctx.app.inject({
      method: 'GET',
      url: `/api/projects/${projeto.id}/runs`,
      headers: { host: '127.0.0.1:7337', origin: 'http://127.0.0.1:5173' },
    });
    expect(semToken.statusCode).toBe(401);
  });

  it('explica quando o run existe, mas não há linhas persistidas', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const agora = new Date().toISOString();
    ctx.db.prepare(`
      INSERT INTO command_runs (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
      VALUES ('run-sem-log', ?, 'instalar', 'npm', '[]', ?, 'sucesso', 0, ?, ?)
    `).run(projeto.id, ws, agora, agora);

    const resposta = await get(ctx, `/api/projects/${projeto.id}/runs/run-sem-log/logs`);
    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().data.semLogsPersistidos).toBe(true);
    expect(resposta.json().data.aviso).toMatch(/retenção/);
  });
});

describe('log persiste sem esperar o comando terminar', () => {
  const linhasDe = (ctx, runId) => ctx.db.prepare('SELECT stream, linha FROM command_logs WHERE run_id = ? ORDER BY id').all(runId);

  it('comando de longa duração grava enquanto roda, sem juntar cinquenta nem terminar', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('dev', ['longa.js'], { longaDuracao: true })]),
    });

    const runId = runner.obter(projeto.id).comandos[0].runId;
    expect(runId).toBeTruthy();

    // Uma linha só, e o comando não termina: antes da correção isto nunca chegava ao banco.
    await esperar(() => linhasDe(ctx, runId).length > 0, 8000);
    expect(linhasDe(ctx, runId)).toEqual([{ stream: 'stdout', linha: 'servindo' }]);
    expect(runner.obter(projeto.id).comandos[0].estado).toBe('rodando');

    runner.encerrarTudo();
  });

  it('rajada grava na hora pelo lote, sem esperar o intervalo', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    const corpo = ['for (let i = 0; i < 60; i += 1) console.log("linha " + i);', 'setInterval(() => {}, 1000);'].join('');
    const rajada = arquivo('rajada.js', corpo);
    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('dev', ['rajada.js'], { longaDuracao: true })], [rajada]),
    });

    const runId = runner.obter(projeto.id).comandos[0].runId;
    // O lote é cinquenta. Se só o intervalo de um segundo gravasse, não haveria nada tão cedo.
    await esperar(() => linhasDe(ctx, runId).length >= 50, 900);
    expect(linhasDe(ctx, runId).length).toBeGreaterThanOrEqual(50);

    runner.encerrarTudo();
  });

  it('encerrar o Forge grava o que estava na fila, em vez de descartar', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner, transmissor } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('dev', ['longa.js'], { longaDuracao: true })]),
    });

    const runId = runner.obter(projeto.id).comandos[0].runId;
    // O transmissor recebe a linha no mesmo instante em que ela sai do processo, antes de qualquer
    // despejo. Encerrar aqui cai dentro da janela de um segundo, com folga.
    await esperar(() => transmissor.historico(runId).some((e) => e.tipo === 'linha'), 8000);

    runner.encerrarTudo();
    expect(linhasDe(ctx, runId)).toEqual([{ stream: 'stdout', linha: 'servindo' }]);
  });

  it('não duplica linha quando o comando termina logo depois de gravar', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]),
    });

    await esperar(() => runner.obter(projeto.id).estado === 'concluida');
    const runId = runner.obter(projeto.id).comandos[0].runId;
    expect(linhasDe(ctx, runId)).toEqual([{ stream: 'stdout', linha: 'feito' }]);
  });
});

// B-02. O último passo entre materializar e ver o projeto rodando era ler o log atrás da URL.
describe('URL anunciada pelo dev server', () => {
  describe('urlAnunciada', () => {
    it.each([
      ['linha do Vite, Local', '  ➜  Local:   http://localhost:5273/', 'http://localhost:5273/'],
      ['sem barra no fim', 'servindo em http://127.0.0.1:5273', 'http://127.0.0.1:5273'],
      ['sem porta', 'abra http://localhost', 'http://localhost'],
      ['pontuação colada', 'rodando em http://localhost:5273/.', 'http://localhost:5273/'],
      ['https em loopback', 'https://127.0.0.1:5273/', 'https://127.0.0.1:5273/'],
    ])('aceita %s', (_rotulo, linha, esperado) => {
      expect(urlAnunciada(linha)).toBe(esperado);
    });

    it.each([
      ['endereço de rede', '  ➜  Network: http://192.168.1.52:5273/'],
      ['domínio externo', 'documentação em https://vitejs.dev'],
      ['loopback com caminho', 'painel em http://localhost:5273/admin'],
      ['texto que só parece', 'localhost:5273 sem esquema'],
      ['linha sem nada', 'Initialized empty Git repository'],
      ['vazio', ''],
    ])('recusa %s', (_rotulo, linha) => {
      expect(urlAnunciada(linha)).toBeNull();
    });

    it('vale a primeira, e o Vite imprime a Local antes da Network', () => {
      expect(urlAnunciada('http://localhost:5273/ e http://127.0.0.1:9999/')).toBe('http://localhost:5273/');
    });
  });

  it('comando de longa duração guarda a URL que anunciou', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    const servidor = arquivo('servidor.js', ['console.log("  -> Local:   http://localhost:5273/");', 'setInterval(() => {}, 1000);'].join(''));
    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('dev', ['servidor.js'], { longaDuracao: true })], [servidor]),
    });

    await esperar(() => runner.obter(projeto.id).comandos[0].url !== null, 8000);
    expect(runner.obter(projeto.id).comandos[0].url).toBe('http://localhost:5273/');
    runner.encerrarTudo();
  });

  it('comando comum não vira link, mesmo imprimindo endereço', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    const falante = arquivo('falante.js', 'console.log("http://localhost:5273/");');
    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('um', ['falante.js'])], [falante]),
    });

    await esperar(() => runner.obter(projeto.id).estado === 'concluida');
    expect(runner.obter(projeto.id).comandos[0].url).toBeNull();
  });

  it('comando que não anuncia nada fica com url nula, e isso não é erro', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner } = ctx.app.servicos;

    await runner.materializar({
      projeto, preset: { requisitos: [] },
      plano: plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]),
    });

    await esperar(() => runner.obter(projeto.id).estado === 'concluida');
    const estado = runner.obter(projeto.id);
    expect(estado.comandos[0].url).toBeNull();
    expect(materializacaoSchema.safeParse(estado).success).toBe(true);
  });
});

describe('transmissor de log', () => {
  it('entrega o histórico a quem conecta depois e as linhas novas ao vivo', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const { runner, transmissor } = ctx.app.servicos;

    await runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]) });
    await esperar(() => runner.obter(projeto.id).estado === 'concluida');

    const runId = runner.obter(projeto.id).comandos[0].runId;
    const recebidos = [];
    const cancelar = transmissor.assinar(runId, (evento) => recebidos.push(evento));
    expect(recebidos.map((e) => e.tipo)).toEqual(['linha', 'fim']);
    expect(recebidos[0]).toMatchObject({ stream: 'stdout', linha: 'feito' });
    expect(recebidos[1]).toMatchObject({ estado: 'sucesso', exitCode: 0 });
    cancelar();
  });

  it('ouvinte que quebra não derruba os outros nem a execução', () => {
    const ctx = novo();
    const { transmissor } = ctx.app.servicos;
    const bons = [];
    transmissor.assinar('r1', () => { throw new Error('socket morreu'); });
    transmissor.assinar('r1', (evento) => bons.push(evento));
    expect(() => transmissor.publicar('r1', { tipo: 'linha', linha: 'oi' })).not.toThrow();
    expect(bons).toHaveLength(1);
  });
});

describe('rotas de materialização', () => {
  it('hash diferente responde FORGE_PLAN_STALE sem escrever nada', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const resposta = await post(ctx, `/api/projects/${projeto.id}/materializar`, { hashBlueprint: `sha256:${'b'.repeat(64)}` });
    expect(resposta.statusCode).toBe(409);
    expect(resposta.json().error.codigo).toBe('FORGE_PLAN_STALE');
    expect(fs.readdirSync(ws)).toEqual([]);
  });

  it('corpo com campo a mais, hash malformado ou ausente responde 400', async () => {
    const ctx = novo();
    const projeto = await projetoEm(ctx, workspace());
    for (const corpo of [{}, { hashBlueprint: 'nao-e-hash' }, { hashBlueprint: `sha256:${'a'.repeat(64)}`, arquivos: [] }]) {
      expect((await post(ctx, `/api/projects/${projeto.id}/materializar`, corpo)).statusCode).toBe(400);
    }
  });

  it('estado começa nulo e passa a existir depois de materializar', async () => {
    const ctx = novo();
    const ws = workspace();
    const projeto = await projetoEm(ctx, ws);
    const antes = await get(ctx, `/api/projects/${projeto.id}/materializar`);
    expect(antes.statusCode).toBe(200);
    expect(antes.json().data.materializacao).toBeNull();

    await ctx.app.servicos.runner.materializar({ projeto, preset: { requisitos: [] }, plano: plano(path.join(ws, 'alvo'), [comando('um', ['ok.js'])]) });
    const depois = await get(ctx, `/api/projects/${projeto.id}/materializar`);
    expect(depois.json().data.materializacao.projetoId).toBe(projeto.id);
  });

  it('decidir sem materialização responde 404, e ação inválida 400', async () => {
    const ctx = novo();
    const projeto = await projetoEm(ctx, workspace());
    expect((await post(ctx, `/api/projects/${projeto.id}/materializar/decidir`, { acao: 'repetir' })).statusCode).toBe(404);
    expect((await post(ctx, `/api/projects/${projeto.id}/materializar/decidir`, { acao: 'voar' })).statusCode).toBe(400);
    expect((await post(ctx, '/api/projects/nao-existe/materializar/decidir', { acao: 'repetir' })).statusCode).toBe(404);
  });

  it('as rotas de materialização exigem a mesma guarda das outras', async () => {
    const ctx = novo();
    const projeto = await projetoEm(ctx, workspace());
    const semToken = { host: '127.0.0.1:7337', origin: 'http://127.0.0.1:5173' };
    for (const url of [`/api/projects/${projeto.id}/materializar`, `/api/projects/${projeto.id}/materializar/decidir`, '/api/runs/qualquer/parar']) {
      const resposta = await ctx.app.inject({ method: 'POST', url, headers: semToken, payload: {} });
      expect(resposta.statusCode).toBe(401);
    }
    expect((await ctx.app.inject({ method: 'GET', url: '/api/ws/runs/qualquer', headers: semToken })).statusCode).toBe(401);
  });
});
