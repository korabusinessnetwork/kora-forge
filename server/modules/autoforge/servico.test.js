import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import { criarAppDeTeste } from '../../testes/apoio.js';
import { formatarLog, extrairResumo, ultimoErroDaIa } from './servico.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });

// Git e npm falsos: registram o que foi chamado e devolvem o estado pedido pelo teste.
function comandosFalsos({ commits = '1', testes = 'sucesso', build = 'sucesso' } = {}) {
  const chamadas = [];
  const executarCmd = ({ cmd, args, onLinha }) => {
    chamadas.push([cmd, ...args].join(' '));
    let estado = 'sucesso';
    let saida = '';
    if (cmd === 'git' && args.includes('rev-list')) saida = commits;
    if (cmd === 'git' && args.includes('log')) saida = '6851154 feat(ui): clareia o botao principal';
    if (cmd === 'git' && args.includes('diff')) saida = ' src/App.jsx | 2 +-';
    if (cmd === 'npm' && args[0] === 'test') { estado = testes; saida = 'Test Files  1 passed'; }
    if (cmd === 'npm' && args.join(' ') === 'run build') { estado = build; saida = 'built in 1s'; }
    if (saida && onLinha) onLinha('stdout', saida);
    return { terminou: Promise.resolve({ estado, exitCode: estado === 'sucesso' ? 0 : 1, erro: null }) };
  };
  return { chamadas, executarCmd };
}

function novo(opcoes = {}) {
  const falsos = comandosFalsos(opcoes);
  let soltar = () => {};
  const trava = opcoes.trava ? new Promise((resolver) => { soltar = resolver; }) : null;
  const iniciarAgente = opcoes.iniciarAgente ?? (async () => {
    if (trava) await trava;
    return { codigo: 0 };
  });
  ctx = criarAppDeTeste({
    config: {
      autoforge: {
        acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'sk-teste-do-proxy' }),
        executarCmd: falsos.executarCmd,
        iniciarAgente,
        prepararAmbiente: () => {},
      },
    },
  });
  return { ...falsos, soltar: () => { if (trava) soltar(); } };
}

const servico = () => ctx.app.servicos.autoforge;

describe('autoforge', () => {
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

  it('o resumo da carta sai só do que a IA escreveu, não do código que ela leu', () => {
    const cru = [
      JSON.stringify({ type: 'tool_use', part: { tool: 'read', state: { input: { filePath: 'servico.js' } } } }),
      'RESUMO PARA O DONO:',
      'Esse parágrafo é o que o dono lê primeiro: diga o que mudou na tela ou no uso.',
      JSON.stringify({
        type: 'text',
        part: {
          text: 'Fiz a mudança.\n\nRESUMO PARA O DONO:\n\nA tela de login ficou mais intuitiva,\nos campos agora explicam o que esperam.',
        },
      }),
      '== npm test ==',
    ].join('\n');
    expect(extrairResumo(cru)).toBe('A tela de login ficou mais intuitiva, os campos agora explicam o que esperam.');
  });

  it('sem o bloco marcado, o resumo é nulo', () => {
    expect(extrairResumo('')).toBeNull();
    expect(extrairResumo(JSON.stringify({ type: 'text', part: { text: 'terminei' } }))).toBeNull();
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
      iniciarAgente: async ({ arquivoLog: caminho }) => {
        arquivoLog = caminho;
        fs.writeFileSync(caminho, `${JSON.stringify({
          type: 'text',
          part: { text: 'Feito.\n\nRESUMO PARA O DONO:\n\nA tela de login ficou mais intuitiva.' },
        })}\n`);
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

  it('a IA que não commita nada também falha, com testes e build verdes', async () => {
    const { execucao } = await (async () => {
      const { executarCmd } = comandosFalsos({ commits: '0' });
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
    const final = await execucao;
    expect(final.status).toBe('falhou');
    expect(final.testes).toBe('ok');
    expect(final.erro).toMatch(/não commitou/i);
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
    const log = await req('GET', `/autoforge/rodadas/${criada.json().data.id}/log`);
    expect(log.statusCode).toBe(200);
    expect(typeof log.json().data.texto).toBe('string');
    soltar();
  });
});
