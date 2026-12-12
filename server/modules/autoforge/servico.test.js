import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarAppDeTeste } from '../../testes/apoio.js';
import { formatarLog, extrairResumo, ultimoErroDaIa, falhasDosTestes, validarPropostasLote } from './servico.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });

// Git e npm falsos: registram o que foi chamado e devolvem o estado pedido pelo teste.
function comandosFalsos({ commits = '1', testes = 'sucesso', build = 'sucesso', diff = ' src/App.jsx | 2 +-',
  diffEstado = 'sucesso' } = {}) {
  const chamadas = [];
  const ambientes = [];
  const executarCmd = ({ cmd, args, onLinha, ambienteExtra }) => {
    chamadas.push([cmd, ...args].join(' '));
    ambientes.push({ comando: [cmd, ...args].join(' '), ambienteExtra });
    let estado = 'sucesso';
    let saida = '';
    if (cmd === 'git' && args.includes('rev-list')) saida = commits;
    if (cmd === 'git' && args.includes('log')) saida = '6851154 feat(ui): clareia o botao principal';
    if (cmd === 'git' && args.includes('diff')) { saida = diff; estado = diffEstado; }
    if (cmd === 'npm' && args[0] === 'test') { estado = testes; saida = 'Test Files  1 passed'; }
    if (cmd === 'npm' && args.join(' ') === 'run build') { estado = build; saida = 'built in 1s'; }
    if (saida && onLinha) onLinha('stdout', saida);
    return { terminou: Promise.resolve({ estado, exitCode: estado === 'sucesso' ? 0 : 1, erro: null }) };
  };
  return { chamadas, ambientes, executarCmd };
}

function novo(opcoes = {}) {
  const falsos = comandosFalsos(opcoes);
  const prompts = [];
  let soltar = () => {};
  const trava = opcoes.trava ? new Promise((resolver) => { soltar = resolver; }) : null;
  const iniciarAgente = async (entrada) => {
    prompts.push(entrada.prompt);
    if (opcoes.iniciarAgente) return opcoes.iniciarAgente(entrada);
    if (trava) await trava;
    return { codigo: 0 };
  };
  ctx = criarAppDeTeste({
    config: {
      supervisor: opcoes.supervisor ?? false,
      autoforge: {
        acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'sk-teste-do-proxy' }),
        executarCmd: falsos.executarCmd,
        iniciarAgente,
        prepararAmbiente: (caminhos, acesso) => {
          if (opcoes.prepararAmbiente) opcoes.prepararAmbiente(caminhos, acesso);
          else {
            const pasta = path.join(caminhos.iaHome, 'agente');
            fs.mkdirSync(pasta, { recursive: true });
            fs.writeFileSync(path.join(pasta, 'opencode.json'), JSON.stringify({ permission: {} }));
          }
        },
      },
    },
  });
  return { ...falsos, prompts, soltar: () => { if (trava) soltar(); } };
}

const servico = () => ctx.app.servicos.autoforge;

function propostasLoteTeste() {
  return Array.from({ length: 10 }, (_, indice) => ({
    ordem: indice + 1,
    tipo: indice % 2 ? 'Confiabilidade' : 'UX',
    titulo: `Melhoria fundamentada ${indice + 1}`,
    justificativa: `A evidência ${indice + 1} mostra um ponto de melhoria.`,
    evidencias: [{
      caminho: 'src/App.jsx',
      referencia: `ComponenteExemplo${indice + 1}`,
      motivo: 'A tela não explica o próximo passo.',
    }],
    impactoEsperado: 'Reduzir dúvidas durante o fluxo.',
    escopo: 'Ajustar somente o estado de erro identificado.',
    criteriosAceite: ['O estado explica como continuar.'],
    risco: 'Baixo.',
  }));
}

function agenteGeradorDeLote(propostas, aoPlanejar = () => {}) {
  return async ({ cwd, prompt, arquivoLog, env }) => {
    if (prompt.includes('planejador de melhorias')) {
      aoPlanejar(env);
      fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
      fs.writeFileSync(path.join(cwd, 'src', 'App.jsx'), 'export default function App() { return null; }');
      fs.writeFileSync(
        arquivoLog,
        JSON.stringify({ type: 'text', part: { text: JSON.stringify({ propostas }) } }),
      );
    }
    return { codigo: 0 };
  };
}

describe('lotes do autoforge', () => {
  it('gera e persiste dez propostas fundamentadas sem criar uma rodada', async () => {
    const propostas = propostasLoteTeste();
    let permissaoPlanejamento;
    const { prompts } = novo({
      iniciarAgente: agenteGeradorDeLote(propostas, (env) => {
        permissaoPlanejamento = JSON.parse(fs.readFileSync(env.OPENCODE_CONFIG, 'utf8')).permission;
      }),
    });
    const { lote, execucao } = await servico().gerarLote();
    expect(lote.status).toBe('gerando');

    const final = await execucao;
    expect(final.status).toBe('revisao');
    expect(final.propostas).toHaveLength(10);
    expect(final.propostas.map((p) => p.ordem)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(final.propostas[0]).toMatchObject({
      tipo: 'UX',
      evidencias: [{ caminho: 'src/App.jsx' }],
      status: 'proposta',
    });
    expect(servico().listar().rodadas).toHaveLength(0);
    expect(prompts[0]).toContain('Não implemente, edite, apague nem renomeie arquivos de produto');
    expect(permissaoPlanejamento).toMatchObject({
      edit: 'deny',
      bash: 'deny',
      task: 'deny',
      external_directory: 'deny',
    });
  });

  it('recusa caminho de evidência fora do worktree sem persistir propostas parciais', async () => {
    const propostas = propostasLoteTeste();
    propostas[0].evidencias[0].caminho = '../../fora-do-repositorio.txt';
    novo({ iniciarAgente: agenteGeradorDeLote(propostas) });
    const { lote, execucao } = await servico().gerarLote();

    const final = await execucao;
    expect(final).toMatchObject({ id: lote.id, status: 'falhou', propostas: [] });
    expect(final.erro).toMatch(/dez propostas válidas/i);
  });

  it('pede uma correção do JSON ao modelo antes de desistir do lote', async () => {
    const propostas = propostasLoteTeste();
    const prompts = [];
    let chamadas = 0;
    novo({
      iniciarAgente: async ({ cwd, prompt, arquivoLog }) => {
        chamadas += 1;
        prompts.push(prompt);
        if (chamadas === 1) {
          fs.mkdirSync(path.join(cwd, 'src'), { recursive: true });
          fs.writeFileSync(path.join(cwd, 'src', 'App.jsx'), 'export default function App() {}');
          fs.writeFileSync(arquivoLog, JSON.stringify({ type: 'text', part: { text: '{"propostas":[{"ordem1"]}' } }));
          return { codigo: 0 };
        }
        fs.writeFileSync(
          arquivoLog,
          JSON.stringify({ type: 'text', part: { text: JSON.stringify({ propostas }) } }),
        );
        return { codigo: 0 };
      },
    });

    const { execucao } = await servico().gerarLote();
    const final = await execucao;
    expect(final.status).toBe('revisao');
    expect(final.propostas).toHaveLength(10);
    expect(chamadas).toBe(2);
    expect(prompts[1]).toContain('A resposta anterior');
  });

  it('nomeia o teste que derrubou a rodada', () => {    const saida = [
      '\u001b[31m FAIL \u001b[39m |server| server/modules/motorIa/servico.test.js > sobe o proxy de verdade',
      ' Test Files  1 failed | 119 passed (120)',
    ].join('\n');
    expect(falhasDosTestes(saida)).toEqual([
      '|server| server/modules/motorIa/servico.test.js > sobe o proxy de verdade',
    ]);
    expect(falhasDosTestes('Test Files  1 passed')).toEqual([]);
  });

  it('proposta que falhou não executa de novo', async () => {
    novo({ iniciarAgente: agenteGeradorDeLote(propostasLoteTeste()), testes: 'falha' });
    const { lote, execucao: gerar } = await servico().gerarLote();
    await gerar;

    const [primeira] = servico().listar().lotes.find((item) => item.id === lote.id).propostas;
    servico().aprovarProposta(lote.id, primeira.id);
    const { execucao } = await servico().executarProposta(lote.id, primeira.id);
    await execucao;

    const falhada = servico().listar().lotes[0].propostas.find((p) => p.id === primeira.id);
    expect(falhada.status).toBe('falhou');
    await expect(servico().executarProposta(lote.id, primeira.id)).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
  });

  it('exige aprovação da proposta e aprovação do merge antes de concluir ou iniciar a próxima', async () => {
    novo({ iniciarAgente: agenteGeradorDeLote(propostasLoteTeste()) });
    const { lote, execucao: gerar } = await servico().gerarLote();
    await gerar;

    const [primeira, segunda] = servico().listar().lotes.find((item) => item.id === lote.id).propostas;
    await expect(servico().executarProposta(lote.id, primeira.id)).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
    servico().aprovarProposta(lote.id, primeira.id);
    servico().aprovarProposta(lote.id, segunda.id);

    const resultado = await servico().executarProposta(lote.id, primeira.id);
    await resultado.execucao;
    const emRevisao = servico().listar().lotes[0].propostas.find((p) => p.id === primeira.id);
    expect(emRevisao.status).toBe('revisao');
    await expect(servico().executarProposta(lote.id, segunda.id)).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });

    await servico().aprovar(resultado.rodada.id);
    const concluida = servico().listar().lotes[0].propostas.find((p) => p.id === primeira.id);
    expect(concluida.status).toBe('concluida');
  });

  it('desmarca a escolha e roda as propostas marcadas em ordem, uma rodada por vez', async () => {
    novo({ iniciarAgente: agenteGeradorDeLote(propostasLoteTeste()) });
    const { lote, execucao: gerar } = await servico().gerarLote();
    await gerar;

    const [primeira, segunda] = servico().listar().lotes.find((item) => item.id === lote.id).propostas;
    expect(servico().aprovarProposta(lote.id, primeira.id).status).toBe('aprovada');
    expect(servico().desaprovarProposta(lote.id, primeira.id).status).toBe('proposta');
    expect(() => servico().executarSelecionadas(lote.id)).toThrow(/ao menos uma/i);

    servico().aprovarProposta(lote.id, primeira.id);
    servico().aprovarProposta(lote.id, segunda.id);
    const { lote: emFila, execucao } = servico().executarSelecionadas(lote.id);
    expect(emFila.emExecucao).toBe(true);
    expect(() => servico().executarSelecionadas(lote.id)).toThrow(/sequência de melhorias em andamento/i);
    await execucao;

    const final = servico().listar().lotes.find((item) => item.id === lote.id);
    expect(final.emExecucao).toBe(false);
    expect(final.propostas.map((p) => p.status)).toEqual([
      'revisao', 'revisao',
      ...Array(8).fill('proposta'),
    ]);
    expect(servico().listar().rodadas).toHaveLength(2);
  });

  it('permite planejar um lote novo enquanto uma rodada espera o merge', async () => {
    novo({ iniciarAgente: agenteGeradorDeLote(propostasLoteTeste()) });
    const { lote, execucao } = await servico().gerarLote();
    await execucao;

    const [primeira] = servico().listar().lotes.find((item) => item.id === lote.id).propostas;
    servico().aprovarProposta(lote.id, primeira.id);
    const { execucao: rodada } = await servico().executarProposta(lote.id, primeira.id);
    await rodada;
    expect(servico().listar().rodadas[0].status).toBe('revisao');

    const { execucao: planejar } = await servico().gerarLote();
    const segundo = await planejar;
    expect(segundo.status).toBe('revisao');
    expect(servico().listar().lotes).toHaveLength(2);
  });

  it('rejeita dados inválidos e evidências fora da raiz', () => {
    const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'lote-autoforge-'));
    try {
      fs.mkdirSync(path.join(pasta, 'src'), { recursive: true });
      fs.writeFileSync(path.join(pasta, 'src', 'App.jsx'), 'export default function App() {}');
      const propostas = propostasLoteTeste();
      expect(() => validarPropostasLote({ propostas: propostas.slice(0, 9) }, pasta)).toThrow(/dez propostas válidas/i);
      propostas[0].evidencias[0].caminho = 'C:segredo.txt';
      expect(() => validarPropostasLote({ propostas }, pasta)).toThrow(/dez propostas válidas/i);
    } finally {
      fs.rmSync(pasta, { recursive: true, force: true });
    }
  });
});

describe('autoforge', () => {
  it('persiste o pedido normalizado e o entrega ao agente sem shell', async () => {
    const { prompts } = novo();
    const { rodada, execucao } = await servico().criar({
      modo: 'melhoria',
      pedido: '  Deixe o AutoForge mais claro.  ',
    });

    expect(rodada).toMatchObject({
      modo: 'melhoria',
      pedido: 'Deixe o AutoForge mais claro.',
      atualizarPrograma: false,
    });
    await execucao;
    expect(prompts[0]).toContain(JSON.stringify('Deixe o AutoForge mais claro.'));
    expect(prompts[0]).toContain('A revisão final é sempre de outro agente');
    expect(prompts[0]).toContain('subagente revisao');
    expect(prompts[0]).not.toContain('shell: true');
  });

  it('auditoria entrega o prompt operacional e pode concluir sem mudanças', async () => {
    const { prompts } = novo({
      commits: '0',
      iniciarAgente: async ({ cwd }) => {
        fs.mkdirSync(path.join(cwd, '.full-auto'), { recursive: true });
        fs.writeFileSync(
          path.join(cwd, '.full-auto', 'RESUMO-DO-DONO.md'),
          'Revisei os fluxos pedidos. Não encontrei falha reproduzível, testes e build passaram.',
        );
        return { codigo: 0 };
      },
    });
    const { rodada, execucao } = await servico().criar({ modo: 'audit', pedido: 'Este texto deve ser ignorado.' });

    expect(rodada).toMatchObject({ modo: 'audit', pedido: null });
    const final = await execucao;
    expect(final).toMatchObject({ status: 'revisao', testes: 'ok', build: 'ok', commitResumo: null });
    expect(prompts[0]).toContain('Faça uma auditoria operacional do Kora Forge');
    expect(prompts[0]).toContain('fronteira de segurança');
    expect(prompts[0]).not.toContain('Este texto deve ser ignorado.');
    expect(prompts[0]).not.toContain('Escolha no máximo uma melhoria por rodada');
  });

  it('aprovação só pede atualização quando existe diff real', async () => {
    const { soltar } = novo({ trava: true, diff: '' });
    const { rodada, execucao } = await servico().criar();
    soltar();
    await execucao;

    const aprovada = await servico().aprovar(rodada.id);
    expect(aprovada.rodada).toMatchObject({ status: 'aprovada', atualizarPrograma: false });
    expect(aprovada.reiniciar).toBe(false);
  });

  it('não permite revisão quando o diff não pôde ser verificado', async () => {
    const { execucao } = await (async () => {
      const { executarCmd } = comandosFalsos({ diffEstado: 'falha' });
      ctx = criarAppDeTeste({
        config: {
          autoforge: {
            acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'sk-teste' }),
            executarCmd,
            iniciarAgente: async () => ({ codigo: 0 }),
            prepararAmbiente: () => {},
          },
        },
      });
      return servico().criar();
    })();

    await expect(execucao).resolves.toMatchObject({
      status: 'falhou',
      erro: 'Não foi possível confirmar as mudanças da rodada. Ela não pode ser aprovada ainda.',
    });
  });

  it('sinaliza reinício supervisionado somente após merge com diff aprovado', async () => {
    const { soltar } = novo({ trava: true, supervisor: true });
    const { rodada, execucao } = await servico().criar();
    soltar();
    await execucao;

    const aprovada = await servico().aprovar(rodada.id);
    expect(aprovada.rodada.atualizarPrograma).toBe(true);
    expect(servico().solicitarAtualizacao()).toEqual({ solicitado: true });
    expect(fs.existsSync(path.join(ctx.home, 'autoforge', 'reiniciar'))).toBe(true);
  });

  it('não sinaliza reinício sem supervisor ou sem atualização aprovada', () => {
    novo({ supervisor: true });
    expect(() => servico().solicitarAtualizacao()).toThrow(/Não há atualização aprovada/);
  });

  it('cria a rodada numa worktree e para em revisão quando testes e build passam', async () => {
    const { chamadas, soltar } = novo({ trava: true });
    const { rodada, execucao } = await servico().criar();
    expect(rodada.status).toBe('trabalhando');
    expect(chamadas.some((c) => c.includes('worktree add'))).toBe(true);
    // Uma rodada em andamento por vez.
    await expect(servico().criar()).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });

    soltar();
    const pronta = await execucao;
    expect(pronta.status).toBe('revisao');
    expect(pronta.testes).toBe('ok');
    expect(pronta.build).toBe('ok');
    expect(pronta.commitResumo).toBe('feat(ui): clareia o botao principal');
    expect(pronta.diffEstatistica).toContain('src/App.jsx');
    expect(chamadas).toContain('npm test');
    expect(chamadas).toContain('npm run build');

    // O log da rodada cobre a IA e os portões, do começo ao fim.
    const { texto } = servico().log(rodada.id);
    expect(texto).toContain('== npm test ==');
    expect(texto).toContain('Test Files  1 passed');
    expect(texto).toContain('aguardando sua revisão');
  });

  it('o log traduz os eventos JSON da IA para texto legível', () => {
    const cru = [
      JSON.stringify({ type: 'tool_use', part: { tool: 'bash', state: { input: { command: 'npm test' } } } }),
      JSON.stringify({ type: 'text', part: { text: 'mudei o botão principal' } }),
      '== npm test ==',
    ].join('\n');
    const texto = formatarLog(cru);
    expect(texto).toContain('bash: npm test');
    expect(texto).toContain('mudei o botão principal');
    expect(texto).toContain('== npm test ==');
    expect(texto).not.toContain('"type"');
  });

  it('o resumo sai do bloco que o servidor escreve no log, não do texto da IA', () => {
    const texto = [
      'bash: npm test',
      'o dono clicou e viu o código com RESUMO PARA O DONO: dentro',
      '== o que mudou, em palavras simples ==',
      'A tela de login ficou mais intuitiva,',
      'os campos agora explicam o que esperam.',
      '== npm test ==',
      'Test Files  1 passed',
    ].join('\n');
    expect(extrairResumo(texto)).toBe('A tela de login ficou mais intuitiva, os campos agora explicam o que esperam.');
    expect(extrairResumo('bash: npm test')).toBeNull();
  });

  it('quando a IA morre, o motivo dela vira a mensagem da rodada', () => {
    const cru = [
      JSON.stringify({ type: 'step_finish', part: { reason: 'tool-calls' } }),
      JSON.stringify({
        type: 'error',
        error: { name: 'APIError', data: { message: 'Provider response headers timed out after 300000ms' } },
      }),
      '== a IA não terminou a rodada ==',
    ].join('\n');
    expect(ultimoErroDaIa(cru)).toBe('Provider response headers timed out after 300000ms');
    expect(ultimoErroDaIa('== a IA não terminou a rodada ==')).toBeNull();
  });

  it('o resumo sai mesmo quando a saída dos testes empurra o texto para fora da cauda', async () => {
    let arquivoLog;
    novo({
      iniciarAgente: async ({ cwd, arquivoLog: caminho }) => {
        arquivoLog = caminho;
        fs.mkdirSync(path.join(cwd, '.full-auto'), { recursive: true });
        fs.writeFileSync(
          path.join(cwd, '.full-auto', 'RESUMO-DO-DONO.md'),
          'A tela de login ficou mais intuitiva.\n',
        );
        return { codigo: 0 };
      },
    });
    const { rodada, execucao } = await servico().criar();
    await execucao;
    fs.appendFileSync(arquivoLog, `${'x'.repeat(20_000)}\n`);
    expect(servico().log(rodada.id)).toMatchObject({ resumo: 'A tela de login ficou mais intuitiva.' });
  });

  it('dois pedidos simultâneos não criam duas rodadas', async () => {
    novo({ trava: true });
    const resultados = await Promise.allSettled([servico().criar(), servico().criar()]);
    expect(resultados.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(resultados.find((r) => r.status === 'rejected').reason.codigo).toBe('FORGE_CONFLICT');
  });

  it('testes vermelhos seguram a rodada em falhou e não rodam o build', async () => {
    const { chamadas } = novo({ testes: 'falha' });
    const { execucao } = await servico().criar();
    const final = await execucao;
    expect(final.status).toBe('falhou');
    expect(final.testes).toBe('falhou');
    expect(final.build).toBeNull();
    expect(final.erro).toMatch(/testes/i);
    expect(chamadas).not.toContain('npm run build');
  });

  it('a IA que termina sem commit falha antes dos portões e libera a worktree', async () => {
    const { chamadas } = novo({ commits: '0' });
    const { rodada, execucao } = await servico().criar();
    const final = await execucao;
    expect(final.status).toBe('falhou');
    expect(final.testes).toBeNull();
    expect(final.build).toBeNull();
    expect(final.erro).toMatch(/sem alterar nenhum arquivo/i);
    expect(chamadas).not.toContain('npm test');
    expect(chamadas).not.toContain('npm run build');
    expect(chamadas.some((c) => c.includes('worktree remove'))).toBe(true);
    expect(chamadas.some((c) => c.includes(`branch -D ${rodada.branch}`))).toBe(true);
    expect(servico().log(rodada.id).texto).toMatch(/sem alterar nenhum arquivo/i);
  });

  it('rodada que falha com commit mantém a worktree para o dono olhar o código', async () => {
    const { chamadas } = novo({ testes: 'falha' });
    const { execucao } = await servico().criar();
    expect((await execucao).status).toBe('falhou');
    expect(chamadas.some((c) => c.includes('worktree remove'))).toBe(false);
    expect(chamadas.some((c) => c.includes('branch -D'))).toBe(false);
  });

  it('os portões rodam npm test sem os testes de processo real', async () => {
    const { ambientes } = novo();
    const { execucao } = await servico().criar();
    await execucao;
    const testes = ambientes.find((a) => a.comando === 'npm test');
    expect(testes.ambienteExtra).toEqual({ FORGE_TESTES_REAIS: '0' });
  });

  it('a rodada registra um único resumo das ferramentas usadas, não um evento por chamada', async () => {
    novo({
      iniciarAgente: async ({ aoEvento, aoEstado }) => {
        aoEstado('disponivel');
        aoEvento({ type: 'session.created', properties: { info: { id: 'raiz' } } });
        const ferramenta = (id, tool, status) => aoEvento({
          type: 'message.part.updated',
          properties: { sessionID: 'raiz', part: { id, type: 'tool', tool, state: { status } } },
        });
        ferramenta('p1', 'read', 'running');
        ferramenta('p1', 'read', 'completed');
        ferramenta('p2', 'edit', 'running');
        ferramenta('p2', 'edit', 'completed');
        ferramenta('p3', 'edit', 'running');
        ferramenta('p3', 'edit', 'error');
        return { codigo: 0 };
      },
    });
    const { rodada, execucao } = await servico().criar();
    await execucao;
    const eventos = ctx.db.prepare("SELECT nome, payload_json FROM events WHERE nome LIKE 'autoforge.ferramenta%'").all();
    expect(eventos.map((e) => e.nome)).toEqual(['autoforge.ferramentas']);
    expect(JSON.parse(eventos[0].payload_json)).toEqual({
      id: rodada.id,
      total: 3,
      falhas: 1,
      porFerramenta: { read: 1, edit: 2 },
    });
  });

  it('apaga só logs antigos de rodadas encerradas fora das 30 mais recentes', () => {
    novo();
    const pasta = path.join(ctx.home, 'autoforge');
    fs.mkdirSync(pasta, { recursive: true });
    const velho = new Date(Date.now() - 40 * 24 * 3600 * 1000);
    const inserir = ctx.db.prepare(`INSERT INTO autoforge_rodadas (id, branch, status, log_caminho, criado_em, atualizado_em)
      VALUES (?, ?, ?, ?, ?, ?)`);
    const ids = [];
    for (let i = 0; i < 34; i += 1) {
      const id = `r${String(i).padStart(2, '0')}`;
      // r00 é a mais antiga; r33 a mais recente.
      const criado = new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString();
      const status = id === 'r01' ? 'revisao' : 'aprovada';
      inserir.run(id, `autoforge/${id}`, status, path.join(pasta, `${id}.log`), criado, criado);
      fs.writeFileSync(path.join(pasta, `${id}.log`), 'log');
      if (id !== 'r02') fs.utimesSync(path.join(pasta, `${id}.log`), velho, velho);
      ids.push(id);
    }
    fs.writeFileSync(path.join(pasta, 'lote1-planejamento.log'), 'plano');
    fs.utimesSync(path.join(pasta, 'lote1-planejamento.log'), velho, velho);
    fs.writeFileSync(path.join(pasta, 'lote2-reparo.log'), 'reparo');

    const apagados = servico().limparLogsAntigos();

    // r00 e r03 saem: encerradas, velhas e fora das 30 mais recentes. r01 está em revisão,
    // r02 foi mexida há pouco e r04 em diante estão entre as 30 mais recentes.
    expect(apagados).toBe(3);
    expect(fs.existsSync(path.join(pasta, 'r00.log'))).toBe(false);
    expect(fs.existsSync(path.join(pasta, 'r03.log'))).toBe(false);
    for (const id of ['r01', 'r02', 'r04', 'r33']) expect(fs.existsSync(path.join(pasta, `${id}.log`))).toBe(true);
    expect(fs.existsSync(path.join(pasta, 'lote1-planejamento.log'))).toBe(false);
    expect(fs.existsSync(path.join(pasta, 'lote2-reparo.log'))).toBe(true);
  });

  it('aprovar só vale em revisão, com testes e build verdes, e pede reinício', async () => {
    const { chamadas, soltar } = novo({ trava: true });
    const { rodada, execucao } = await servico().criar();
    await expect(servico().aprovar(rodada.id)).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
    soltar();
    await execucao;

    const aprovada = await servico().aprovar(rodada.id);
    expect(aprovada.reiniciar).toBe(true);
    expect(aprovada.rodada.status).toBe('aprovada');
    expect(chamadas.some((c) => c.includes('merge --ff-only'))).toBe(true);
  });

  it('descartar remove a worktree e a branch', async () => {
    const { chamadas, soltar } = novo({ trava: true });
    const { rodada, execucao } = await servico().criar();
    await expect(servico().descartar(rodada.id)).rejects.toMatchObject({ codigo: 'FORGE_CONFLICT' });
    soltar();
    await execucao;

    const descartada = await servico().descartar(rodada.id);
    expect(descartada.status).toBe('descartada');
    expect(chamadas.some((c) => c.includes('worktree remove'))).toBe(true);
    expect(chamadas.some((c) => c.includes('branch -D'))).toBe(true);
  });

  it('as rotas listam, criam e devolvem o log', async () => {
    const { soltar } = novo({ trava: true });
    const criada = await req('POST', '/autoforge/rodadas');
    expect(criada.statusCode).toBe(201);
    const lista = (await req('GET', '/autoforge')).json().data.rodadas;
    expect(lista.map((r) => r.id)).toContain(criada.json().data.id);
    expect((await req('GET', '/autoforge')).json().data.atualizacaoPendente).toBe(false);
    const log = await req('GET', `/autoforge/rodadas/${criada.json().data.id}/log`);
    expect(log.statusCode).toBe(200);
    expect(typeof log.json().data.texto).toBe('string');
    soltar();
  });

  it('expõe atividade de subagente real enquanto a rodada está ativa e limpa ao terminar', async () => {
    let liberar;
    let notificarEstado;
    const espera = new Promise((resolver) => { liberar = resolver; });
    novo({
      iniciarAgente: async ({ aoEvento, aoEstado }) => {
        notificarEstado = aoEstado;
        aoEstado('disponivel');
        aoEvento({ type: 'session.created', properties: { info: { id: 'sessao-raiz' } } });
        aoEvento({
          type: 'message.part.updated',
          properties: {
            sessionID: 'sessao-raiz',
            part: {
              id: 'chamada-task',
              type: 'tool',
              tool: 'task',
              state: {
                status: 'running',
                input: { subagent_type: 'dev', description: 'Atualizar o escritorio' },
              },
            },
          },
        });
        aoEvento({
          type: 'session.created',
          properties: { info: { id: 'sessao-filha', parentID: 'sessao-raiz' } },
        });
        aoEvento({
          type: 'message.part.updated',
          properties: {
            sessionID: 'sessao-filha',
            part: { type: 'tool', tool: 'edit', state: { status: 'running' } },
          },
        });
        await espera;
        return { codigo: 0 };
      },
    });

    const { rodada, execucao } = await servico().criar();
    const ativa = (await req('GET', '/autoforge')).json().data.rodadas.find((item) => item.id === rodada.id);
    expect(ativa).toMatchObject({
      atividadeEstado: 'disponivel',
      atividadeErro: null,
      subagentes: [{
        id: 'sessao-filha',
        papel: 'dev',
        tarefa: 'Atualizar o escritorio',
        atividade: 'Editando arquivos',
        estado: 'trabalhando',
      }],
    });

    notificarEstado('indisponivel', 'fluxo de eventos interrompido');
    const semTelemetria = (await req('GET', '/autoforge')).json().data.rodadas.find((item) => item.id === rodada.id);
    expect(semTelemetria).toMatchObject({
      atividadeEstado: 'indisponivel',
      atividadeErro: 'fluxo de eventos interrompido',
      subagentes: [],
    });

    liberar();
    await execucao;
    const encerrada = servico().listar().rodadas.find((item) => item.id === rodada.id);
    expect(encerrada.subagentes).toEqual([]);
  });

  it('a rota valida e persiste pedido e modo', async () => {
    const { soltar } = novo({ trava: true });
    const criada = await req('POST', '/autoforge/rodadas', {
      modo: 'melhoria',
      pedido: 'Melhore o fluxo de inicialização.',
    });

    expect(criada.statusCode).toBe(201);
    expect(criada.json().data).toMatchObject({
      modo: 'melhoria',
      pedido: 'Melhore o fluxo de inicialização.',
      atualizarPrograma: false,
    });
    const grande = await req('POST', '/autoforge/rodadas', {
      modo: 'melhoria',
      pedido: 'x'.repeat(2001),
    });
    expect(grande.statusCode).toBe(400);
    expect(grande.json().error.codigo).toBe('FORGE_VALIDATION');
    soltar();
  });

  it('a rota solicita reinício apenas com atualização aprovada', async () => {
    const { soltar } = novo({ trava: true, supervisor: true });
    const { rodada, execucao } = await servico().criar();
    soltar();
    await execucao;
    await servico().aprovar(rodada.id);

    const reinicio = await req('POST', '/autoforge/atualizar', {});
    expect(reinicio.statusCode).toBe(202);
    expect(reinicio.json().data).toEqual({ solicitado: true });
    expect(fs.existsSync(path.join(ctx.home, 'autoforge', 'reiniciar'))).toBe(true);
  });
});
