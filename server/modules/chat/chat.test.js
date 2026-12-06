import { describe, it, expect, afterEach } from 'vitest';
import { criarAppDeTeste } from '../../testes/apoio.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });

// Proxy falso: devolve um streaming no formato do OpenAI e guarda o que recebeu.
function proxyFalso(pedacos = ['Olá', ', tudo certo.'], { status = 200 } = {}) {
  const recebidos = [];
  const fetchFn = async (url, opcoes) => {
    recebidos.push({ url, opcoes, corpo: JSON.parse(opcoes.body) });
    if (status !== 200) return new Response(JSON.stringify({ error: { message: 'cota acabou' } }), { status });
    const linhas = pedacos.map((p) => `data: ${JSON.stringify({ model: 'inteligente', choices: [{ delta: { content: p } }] })}\n\n`);
    linhas.push('data: [DONE]\n\n');
    return new Response(new ReadableStream({
      start(c) {
        for (const l of linhas) c.enqueue(new TextEncoder().encode(l));
        c.close();
      },
    }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  return { fetchFn, recebidos };
}

function novo({ ligado = true, ...proxy } = {}) {
  const p = proxyFalso(proxy.pedacos, proxy);
  ctx = criarAppDeTeste({ config: { chat: { fetchFn: p.fetchFn, acessoIa: () => (ligado ? { url: 'http://127.0.0.1:4000', chave: 'sk-chave-do-proxy-secreta' } : null) } } });
  return p;
}

function eventos(corpo) {
  return corpo.split('\n\n').filter((l) => l.startsWith('data: ')).map((l) => JSON.parse(l.slice(6)));
}

describe('chat', () => {
  it('cria, lista e apaga conversas', async () => {
    novo();
    const criada = (await req('POST', '/chat/conversas', { titulo: 'Primeira', modelo: 'inteligente' })).json().data;
    expect(criada).toMatchObject({ titulo: 'Primeira', modelo: 'inteligente', projetoId: null });
    expect((await req('GET', '/chat/conversas')).json().data.map((c) => c.id)).toEqual([criada.id]);
    expect((await req('DELETE', `/chat/conversas/${criada.id}`)).json().data).toEqual({ ok: true });
    expect((await req('GET', '/chat/conversas')).json().data).toEqual([]);
  });

  it('responde em streaming, salva as duas mensagens e nunca expõe a chave do proxy', async () => {
    const { recebidos } = novo();
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'inteligente' })).json().data;
    const r = await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'Oi?', modelo: 'inteligente' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/event-stream');
    const ev = eventos(r.body);
    expect(ev.filter((e) => e.delta).map((e) => e.delta).join('')).toBe('Olá, tudo certo.');
    expect(ev.at(-1)).toMatchObject({ fim: true });
    expect(r.body).not.toContain('sk-chave-do-proxy-secreta');
    expect(recebidos[0].opcoes.headers.Authorization).toBe('Bearer sk-chave-do-proxy-secreta');
    expect(recebidos[0].url).toBe('http://127.0.0.1:4000/v1/chat/completions');
    const conversa = (await req('GET', `/chat/conversas/${c.id}`)).json().data;
    expect(conversa.mensagens.map((m) => [m.papel, m.conteudo])).toEqual([['user', 'Oi?'], ['assistant', 'Olá, tudo certo.']]);
  });

  it('mensagem com imagem num modelo de texto vai para o modelo visao, no formato do OpenAI', async () => {
    const { recebidos } = novo();
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'rapido' })).json().data;
    await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'que cor?', modelo: 'rapido', imagens: ['data:image/jpeg;base64,AAAA'] });
    const corpo = recebidos[0].corpo;
    expect(corpo.model).toBe('visao');
    expect(corpo.stream).toBe(true);
    expect(corpo.messages.at(-1).content).toEqual([
      { type: 'text', text: 'que cor?' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
    ]);
  });

  it('conversa de um projeto leva o contexto do projeto na mensagem de sistema', async () => {
    const { recebidos } = novo();
    const presetId = ctx.db.prepare('SELECT id FROM presets LIMIT 1').get().id;
    const projeto = (await req('POST', '/projects', { nome: 'Loja da Ana', presetId })).json().data.projeto;
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'auto', projetoId: projeto.id })).json().data;
    expect((await req('GET', `/chat/conversas?projeto=${projeto.id}`)).json().data).toHaveLength(1);
    await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'oi', modelo: 'auto' });
    expect(recebidos[0].corpo.messages[0]).toMatchObject({ role: 'system' });
    expect(recebidos[0].corpo.messages[0].content).toContain('Loja da Ana');
  });

  it('motor desligado devolve FORGE_IA_INDISPONIVEL antes de abrir o streaming', async () => {
    novo({ ligado: false });
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'inteligente' })).json().data;
    const r = await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'Oi', modelo: 'inteligente' });
    expect(r.statusCode).toBe(409);
    expect(r.json().error.codigo).toBe('FORGE_IA_INDISPONIVEL');
  });

  it('erro do proxy vira evento de erro e fica salvo na mensagem', async () => {
    novo({ status: 429 });
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'inteligente' })).json().data;
    const r = await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'Oi', modelo: 'inteligente' });
    const ev = eventos(r.body);
    expect(ev.at(-1).erro).toMatch(/cota/);
    const conversa = (await req('GET', `/chat/conversas/${c.id}`)).json().data;
    expect(conversa.mensagens[1].erro).toMatch(/cota/);
  });

  it('lista os modelos do chat com o automático primeiro', async () => {
    novo();
    const modelos = (await req('GET', '/chat/modelos')).json().data;
    expect(modelos[0].id).toBe('auto');
    expect(modelos.map((x) => x.id)).toEqual(expect.arrayContaining(['inteligente', 'rapido', 'codigo', 'visao', 'frontend', 'backend']));
  });
});
