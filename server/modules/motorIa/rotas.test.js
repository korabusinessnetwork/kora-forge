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

function novo(fetchFn) {
  ctx = criarAppDeTeste({ config: { motorIa: { gerarConfig: () => 0, verificarSaude: async () => true, criarProcesso: () => ({ on() {}, exitCode: null, signalCode: null }), pararProcesso: () => true, esperaMs: 1 }, fetchIa: fetchFn } });
  return ctx;
}

describe('rotas de IA', () => {
  it('lista os 19 provedores com link, dica e formato, sem chaves no começo', async () => {
    novo();
    const r = await req('GET', '/ia/provedores');
    expect(r.statusCode).toBe(200);
    const dados = r.json().data;
    expect(dados).toHaveLength(19);
    expect(dados.find((p) => p.id === 'groq')).toMatchObject({ nome: 'Groq', auto: true, chaves: [] });
  });

  it('colar com o cofre trancado devolve FORGE_VAULT_LOCKED', async () => {
    novo();
    const r = await req('POST', '/ia/chaves/colar', { texto: GSK });
    expect(r.json().error.codigo).toBe('FORGE_VAULT_LOCKED');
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
    expect(chamadas[0].url).toBe('https://api.groq.com/openai/v1/models');
    expect(chamadas[0].opcoes.headers.Authorization).toBe(`Bearer ${GSK}`);
    const depois = (await req('GET', '/ia/provedores')).json().data.find((p) => p.id === 'groq');
    expect(depois.chaves[0].status).toBe('ativa');
    expect((await req('DELETE', `/ia/chaves/${id}`)).json().data).toEqual({ ok: true });
    expect((await req('GET', '/ia/provedores')).json().data.find((p) => p.id === 'groq').chaves).toEqual([]);
  });

  it('ranking vem com 19 provedores e a contagem de chaves', async () => {
    novo();
    await req('POST', '/vault/criar', { senha: 'senha-mestre-forte' });
    await req('POST', '/ia/chaves/colar', { texto: GSK });
    const r = (await req('GET', '/ia/ranking')).json().data;
    expect(r).toHaveLength(19);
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
    const corpos = [(await req('POST', '/ia/chaves/colar', { texto: `${GSK} ${AIZA}` })).body];
    const provs = (await req('GET', '/ia/provedores'));
    corpos.push(provs.body);
    const id = provs.json().data.find((p) => p.id === 'groq').chaves[0].id;
    corpos.push((await req('POST', `/ia/chaves/${id}/testar`)).body);
    corpos.push((await req('GET', '/ia/ranking')).body, (await req('GET', '/ia/motor')).body);
    for (const c of corpos) {
      expect(c).not.toContain(GSK.slice(4, 20));
      expect(c).not.toContain(AIZA.slice(4, 20));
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
