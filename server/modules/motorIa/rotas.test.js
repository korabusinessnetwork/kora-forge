import { describe, it, expect, afterEach } from 'vitest';
import { criarAppDeTeste } from '../../testes/apoio.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });
const GSK = `gsk_${'s'.repeat(40)}`;
const AIZA = `AIza${'q'.repeat(35)}`;
const ANTHROPIC = `sk-ant-api03-${'a'.repeat(40)}`;

function novo(fetchFn, opcoesConfig = {}) {
  ctx = criarAppDeTeste({ config: { motorIa: { gerarConfig: () => 0, verificarSaude: async () => true, criarProcesso: () => ({ on() {}, exitCode: null, signalCode: null }), pararProcesso: () => true, esperaMs: 1 }, fetchIa: fetchFn, ...opcoesConfig } });
  return ctx;
}

describe('rotas de IA', () => {
  it('lista os 20 provedores com link, dica e formato, sem chaves no começo', async () => {
    novo();
    const r = await req('GET', '/ia/provedores');
    expect(r.statusCode).toBe(200);
    const dados = r.json().data;
    expect(dados).toHaveLength(20);
    expect(dados.find((p) => p.id === 'groq')).toMatchObject({ nome: 'Groq', auto: true, chaves: [] });
    expect(dados.find((p) => p.id === 'anthropic')).toMatchObject({ nome: 'Claude API (Anthropic)', auto: true, chaves: [] });
  });

  it('expõe o estado da memória local sem bloquear quando não há vault configurado', async () => {
    novo();
    const status = await req('GET', '/ia/memoria');
    expect(status.statusCode).toBe(200);
    expect(status.json().data.estado).toBe('nao-configurado');
    const sync = await req('POST', '/ia/memoria/sincronizar');
    expect(sync.statusCode).toBe(200);
    expect(sync.json().data.estado).toBe('nao-configurado');
    const evento = ctx.db.prepare("SELECT payload_json FROM events WHERE nome = 'forge.acao' ORDER BY id DESC LIMIT 1").get();
    expect(JSON.parse(evento.payload_json)).toMatchObject({
      method: 'POST',
      route: '/api/ia/memoria/sincronizar',
      statusCode: 200,
    });
  });

  it('não registra mutações recusadas pela autenticação local', async () => {
    novo();
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/ia/memoria/sincronizar',
      headers: { ...ctx.cabecalhos, 'x-forge-token': 'token-incorreto' },
    });
    expect(r.statusCode).toBe(401);
    expect(ctx.db.prepare("SELECT count(*) AS total FROM events WHERE nome = 'forge.acao'").get().total).toBe(0);
  });

  it('colar com o cofre trancado devolve FORGE_VAULT_LOCKED', async () => {
    novo();
    const r = await req('POST', '/ia/chaves/colar', { texto: GSK });
    expect(r.json().error.codigo).toBe('FORGE_VAULT_LOCKED');
    const evento = ctx.db.prepare("SELECT payload_json FROM events WHERE nome = 'forge.acao' ORDER BY id DESC LIMIT 1").get();
    expect(JSON.parse(evento.payload_json)).toMatchObject({
      method: 'POST',
      route: '/api/ia/chaves/colar',
      erroCodigo: 'FORGE_VAULT_LOCKED',
    });
  });

  it('colar detecta provedores, conta repetidas e desconhecidas, e marca o motor como pendente', async () => {
    novo();
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    const r = await req('POST', '/ia/chaves/colar', { texto: `${GSK}\n${AIZA}\nabc123def456ghi789jkl012mno345pq` });
    expect(r.statusCode).toBe(200);
    expect(r.json().data).toEqual({
      adicionadas: [
        { alias: 'ia-groq-1', provedor: 'groq', nome: 'Groq' },
        { alias: 'ia-gemini-1', provedor: 'gemini', nome: 'Google Gemini' },
      ],
      repetidas: 0,
      desconhecidas: 1,
    });
    const de_novo = await req('POST', '/ia/chaves/colar', { texto: GSK });
    expect(de_novo.json().data.repetidas).toBe(1);
    expect((await req('GET', '/ia/motor')).json().data.pendente).toBe(true);
  });

  it('colar com provedor explícito usa esse provedor para chaves sem formato', async () => {
    novo();
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    const r = await req('POST', '/ia/chaves/colar', { texto: 'abc123def456ghi789jkl012mno345pq', provedor: 'mistral' });
    expect(r.json().data.adicionadas).toEqual([{ alias: 'ia-mistral-1', provedor: 'mistral', nome: 'Mistral' }]);
  });

  it('testar usa a rota do provedor e grava o status, remover apaga a chave', async () => {
    const chamadas = [];
    novo(async (url, opcoes) => {
      chamadas.push({ url, opcoes });
      return { ok: true, status: 200 };
    });
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    await req('POST', '/ia/chaves/colar', { texto: GSK });
    const [groq] = (await req('GET', '/ia/provedores')).json().data.filter((p) => p.id === 'groq');
    const id = groq.chaves[0].id;
    const t = await req('POST', `/ia/chaves/${id}/testar`);
    expect(t.json().data).toEqual({ ok: true, detalhe: 'funcionando' });
    const eventoTeste = ctx.db.prepare("SELECT payload_json FROM events WHERE nome = 'ia.chave_testada'").get();
    expect(JSON.parse(eventoTeste.payload_json)).toMatchObject({
      provedor: 'groq',
      operacao: 'teste_conexao',
      estado: 'sucesso',
    });
    expect(chamadas[0].url).toBe('https://api.groq.com/openai/v1/models');
    expect(chamadas[0].opcoes.headers.Authorization).toBe(`Bearer ${GSK}`);
    const depois = (await req('GET', '/ia/provedores')).json().data.find((p) => p.id === 'groq');
    expect(depois.chaves[0].status).toBe('ativa');
    expect((await req('DELETE', `/ia/chaves/${id}`)).json().data).toEqual({ ok: true });
    expect((await req('GET', '/ia/provedores')).json().data.find((p) => p.id === 'groq').chaves).toEqual([]);
  });

  it('testa Anthropic apenas pela rota de modelos e não marca o motor como pendente', async () => {
    const chamadas = [];
    novo(async (url, opcoes) => {
      chamadas.push({ url, opcoes });
      return { ok: true, status: 200 };
    });
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    const salvo = await req('POST', '/ia/chaves/colar', { texto: ANTHROPIC });
    expect(salvo.json().data.adicionadas).toEqual([
      { alias: 'ia-anthropic-1', provedor: 'anthropic', nome: 'Claude API (Anthropic)' },
    ]);
    expect((await req('GET', '/ia/motor')).json().data.pendente).toBe(false);

    const provedor = (await req('GET', '/ia/provedores')).json().data.find((p) => p.id === 'anthropic');
    const resposta = await req('POST', `/ia/chaves/${provedor.chaves[0].id}/testar`);
    expect(resposta.json().data).toEqual({ ok: true, detalhe: 'funcionando' });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0].url).toBe('https://api.anthropic.com/v1/models?limit=1');
    expect(chamadas[0].opcoes).toMatchObject({
      method: 'GET',
      headers: { 'x-api-key': ANTHROPIC, 'anthropic-version': '2023-06-01' },
    });
    expect(chamadas[0].opcoes.body).toBeUndefined();
    expect(resposta.body).not.toContain(ANTHROPIC);
    await req('DELETE', `/ia/chaves/${provedor.chaves[0].id}`);
    expect((await req('GET', '/ia/motor')).json().data.pendente).toBe(false);
  });

  it('ranking mantém somente os 19 provedores do motor gratuito', async () => {
    novo();
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    await req('POST', '/ia/chaves/colar', { texto: GSK });
    const r = (await req('GET', '/ia/ranking')).json().data;
    expect(r).toHaveLength(19);
    expect(r.some((provedor) => provedor.id === 'anthropic')).toBe(false);
    expect(r.find((x) => x.id === 'groq').chaves).toBe(1);
  });

  it('motor: iniciar liga e parar desliga', async () => {
    novo();
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    await req('POST', '/ia/chaves/colar', { texto: GSK });
    // sem runtime instalado no home de teste, iniciar responde sem-runtime
    expect((await req('POST', '/ia/motor/iniciar')).json().data.estado).toBe('sem-runtime');
    expect((await req('POST', '/ia/motor/parar')).json().data.estado).toBe('sem-runtime');
  });

  it('nenhuma resposta de IA contém a chave colada', async () => {
    novo(async () => ({ ok: false, status: 401 }));
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    const corpos = [(await req('POST', '/ia/chaves/colar', { texto: `${GSK} ${AIZA} ${ANTHROPIC}` })).body];
    const provs = (await req('GET', '/ia/provedores'));
    corpos.push(provs.body);
    const id = provs.json().data.find((p) => p.id === 'groq').chaves[0].id;
    corpos.push((await req('POST', `/ia/chaves/${id}/testar`)).body);
    const falhaTeste = ctx.db.prepare("SELECT payload_json FROM events WHERE nome = 'ia.chave_testada'").get();
    expect(JSON.parse(falhaTeste.payload_json)).toMatchObject({
      estado: 'erro',
      codigo: 'FORGE_PROVIDER_AUTH',
    });
    corpos.push((await req('GET', '/ia/ranking')).body, (await req('GET', '/ia/motor')).body);
    for (const c of corpos) {
      expect(c).not.toContain(GSK.slice(4, 20));
      expect(c).not.toContain(AIZA.slice(4, 20));
      expect(c).not.toContain(ANTHROPIC.slice(4, 20));
    }
  });
});

describe('relatório do motor', () => {
  it('lê os logs gravados e devolve os números e o texto do relatório', async () => {
    novo();
    const { caminhosRuntime } = await import('./runtime.js');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const logs = path.join(caminhosRuntime(ctx.home).iaHome, 'logs');
    fs.mkdirSync(logs, { recursive: true });
    fs.writeFileSync(path.join(logs, 'proxy.jsonl'), '{"provedor":"groq","status":"ok","seg":2}\n{"provedor":"groq","status":"erro","tipo":"cota-diaria"}\nlixo\n');
    fs.writeFileSync(path.join(logs, 'RELATORIO.md'), '# Relatório');
    const r = (await req('GET', '/ia/relatorio')).json().data;
    expect(r.chamadas).toEqual({ total: 2, falhas: 1 });
    expect(r.porProvedor[0]).toMatchObject({ provedor: 'groq', tiposFalha: { 'cota-diaria': 1 } });
    expect(r.relatorio).toBe('# Relatório');
    expect(r.acoes).toEqual({ total: 0, falhas: 0 });
  });

  it('gerar sem runtime instalado devolve FORGE_TOOL_MISSING', async () => {
    novo();
    expect((await req('POST', '/ia/relatorio/gerar')).json().error.codigo).toBe('FORGE_TOOL_MISSING');
  });
});

describe('gastos especulativos', () => {
  it('calcula cenários Claude com os tokens do proxy e identifica dados incompletos', async () => {
    novo(undefined, { relatorioIa: { agora: () => new Date('2026-12-10T12:00:00.000Z') } });
    const { caminhosRuntime } = await import('./runtime.js');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const logs = path.join(caminhosRuntime(ctx.home).iaHome, 'logs');
    fs.mkdirSync(logs, { recursive: true });
    fs.writeFileSync(path.join(logs, 'proxy.jsonl'), [
      JSON.stringify({ ts: '2026-12-10T11:00:00.000Z', tokens_in: 100, tokens_out: 50 }),
      JSON.stringify({ ts: '2026-12-10T10:00:00.000Z', tokens_in: 7, tokens_out: null }),
      JSON.stringify({ ts: '2026-11-20T10:00:00.000Z', tokens_in: 13, tokens_out: 2 }),
      JSON.stringify({ ts: '2026-10-01T10:00:00.000Z', tokens_in: 900, tokens_out: 900 }),
      '{}',
      'lixo',
    ].join('\n'));

    const resposta = await req('GET', '/eficiencia/gastos-especulativos?periodo=30d');
    expect(resposta.statusCode).toBe(200);
    expect(resposta.json().data).toEqual({
      periodo: '30d',
      catalogoVersao: 2,
      catalogoAtualizadoEm: '2026-12-10',
      catalogoFonte: 'https://platform.claude.com/docs/en/about-claude/pricing',
      tokensEntrada: 120,
      tokensSaida: 52,
      chamadasTotal: 3,
      chamadasComUso: 2,
      chamadasIncompletas: 1,
      linhasInvalidas: 2,
      modelos: [
        { id: 'claude-haiku-4-5', nome: 'Claude Haiku 4.5', custoEstimadoUsd: 0.00038, padraoKora: false },
        { id: 'claude-sonnet-5', nome: 'Claude Sonnet 5', custoEstimadoUsd: 0.00076, padraoKora: true },
        { id: 'claude-opus-5', nome: 'Claude Opus 5', custoEstimadoUsd: 0.0019, padraoKora: false },
      ],
    });
    const mes = await req('GET', '/eficiencia/gastos-especulativos?periodo=mes');
    expect(mes.json().data).toMatchObject({
      tokensEntrada: 107,
      tokensSaida: 50,
      chamadasTotal: 2,
      chamadasComUso: 1,
      chamadasIncompletas: 1,
    });
  });

  it('log ausente devolve zero e período inválido é recusado', async () => {
    novo();
    const vazio = await req('GET', '/eficiencia/gastos-especulativos?periodo=tudo');
    expect(vazio.statusCode).toBe(200);
    expect(vazio.json().data).toMatchObject({
      chamadasTotal: 0,
      chamadasComUso: 0,
      chamadasIncompletas: 0,
      linhasInvalidas: 0,
      tokensEntrada: 0,
      tokensSaida: 0,
    });
    expect((await req('GET', '/eficiencia/gastos-especulativos?periodo=ano')).statusCode).toBe(400);
  });

  it('lê o histórico além das últimas 20 mil linhas', async () => {
    novo(undefined, { relatorioIa: { agora: () => new Date('2026-12-10T12:00:00.000Z') } });
    const { caminhosRuntime } = await import('./runtime.js');
    const fs = await import('node:fs');
    const path = await import('node:path');
    const logs = path.join(caminhosRuntime(ctx.home).iaHome, 'logs');
    fs.mkdirSync(logs, { recursive: true });
    const chamada = JSON.stringify({ ts: '2026-12-10T11:00:00.000Z', tokens_in: 1, tokens_out: 0 });
    fs.writeFileSync(path.join(logs, 'proxy.jsonl'), `${chamada}\n`.repeat(20001));

    const resposta = await req('GET', '/eficiencia/gastos-especulativos?periodo=tudo');
    expect(resposta.json().data).toMatchObject({ chamadasTotal: 20001, chamadasComUso: 20001, tokensEntrada: 20001 });
  });
});
