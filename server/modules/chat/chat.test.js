import { describe, it, expect, afterEach, vi } from 'vitest';
import http from 'node:http';
import { criarAppDeTeste } from '../../testes/apoio.js';
import { criarServicoChat } from './servico.js';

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

  it('pagina conversas e mensagens com ordem estável mesmo com timestamps iguais', async () => {
    novo();
    const ids = [];
    for (let i = 0; i < 5; i += 1) ids.push((await req('POST', '/chat/conversas', { titulo: `c${i}`, modelo: 'auto' })).json().data.id);
    ctx.db.prepare("UPDATE chat_conversas SET atualizado_em = '2026-01-01T00:00:00.000Z'").run();
    const primeira = (await req('GET', '/chat/conversas/pagina?limite=2')).json().data;
    const segunda = (await req('GET', `/chat/conversas/pagina?limite=2&antes=${encodeURIComponent(primeira.proximoCursor)}`)).json().data;
    expect(new Set([...primeira.conversas, ...segunda.conversas].map((c) => c.id)).size).toBe(4);
    expect([...primeira.conversas, ...segunda.conversas].map((c) => c.id)).toEqual([...ids].sort().reverse().slice(0, 4));
    const inserir = ctx.db.prepare("INSERT INTO chat_mensagens (id, conversa_id, papel, conteudo, criado_em) VALUES (?, ?, 'user', ?, ?)");
    for (let i = 0; i < 5; i += 1) inserir.run(`00000000-0000-4000-8000-00000000000${i}`, ids[0], `m${i}`, '2026-01-01T00:00:00.000Z');
    const atual = (await req('GET', `/chat/conversas/${ids[0]}?limite=2`)).json().data;
    const anterior = (await req('GET', `/chat/conversas/${ids[0]}?limite=2&antes=${atual.proximoCursor}`)).json().data;
    expect([...anterior.mensagens, ...atual.mensagens].map((m) => m.conteudo)).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect((await req('GET', '/chat/conversas/pagina?limite=0')).statusCode).toBe(400);
  });

  it('envia somente as últimas 30 mensagens, sem imagens antigas e sem excluir histórico', async () => {
    const { recebidos } = novo();
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'rapido' })).json().data;
    const inserir = ctx.db.prepare("INSERT INTO chat_mensagens (id, conversa_id, papel, conteudo, imagens_json, criado_em) VALUES (?, ?, 'user', ?, ?, ?)");
    for (let i = 0; i < 31; i += 1) inserir.run(`antiga-${i}`, c.id, `m${i}`, i === 0 ? '["data:image/jpeg;base64,AAAA"]' : null, '2026-01-01T00:00:00.000Z');
    const r = await req('POST', `/chat/conversas/${c.id}/mensagens`, { conteudo: 'nova', modelo: 'rapido' });
    expect(eventos(r.body).at(-1).fim).toBe(true);
    expect(recebidos[0].corpo.messages).toHaveLength(31);
    expect(recebidos[0].corpo.messages[1].content).toBe('m2');
    expect(recebidos[0].corpo.model).toBe('rapido');
    expect(ctx.db.prepare('SELECT COUNT(*) AS n FROM chat_mensagens WHERE conversa_id = ?').get(c.id).n).toBe(33);
    expect((await req('GET', `/chat/conversas/${c.id}`)).json().data.historicoForaDoContexto).toBe(true);
  });

  it('não avisa que há histórico fora do contexto quando existem exatamente 30 mensagens', async () => {
    novo();
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'rapido' })).json().data;
    const inserir = ctx.db.prepare("INSERT INTO chat_mensagens (id, conversa_id, papel, conteudo, criado_em) VALUES (?, ?, 'user', ?, ?)");
    for (let i = 0; i < 30; i += 1) inserir.run(`exata-${i}`, c.id, `m${i}`, '2026-01-01T00:00:00.000Z');
    const resposta = await req('GET', `/chat/conversas/${c.id}`);
    expect(resposta.json().data.historicoForaDoContexto).toBe(false);
    expect(resposta.json().data.mensagens).toHaveLength(30);
  });

  it('aborta leitura, conserva resposta parcial com erro e repete sem duplicar pergunta', async () => {
    novo();
    let cancelou = false;
    let sinal;
    const chat = criarServicoChat({
      db: ctx.db, acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'segredo' }),
      fetchFn: async (_url, opcoes) => {
        sinal = opcoes.signal;
        return new Response(new ReadableStream({
          start(c) { c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"parcial"}}]}\n\n')); },
          cancel() { cancelou = true; },
        }));
      },
    });
    const c = chat.criar({ titulo: 'x', modelo: 'auto' });
    const entrada = { conteudo: 'oi', modelo: 'auto', mensagemId: '00000000-0000-4000-8000-000000000001' };
    const controle = new AbortController();
    const stream = chat.responder(chat.preparar(c.id, entrada), { sinal: controle.signal });
    expect((await stream.next()).value).toEqual({ delta: 'parcial' });
    const fim = stream.next();
    controle.abort();
    expect((await fim).value).toMatchObject({ codigo: 'FORGE_CHAT_CANCELADO' });
    expect(sinal.aborted).toBe(true);
    expect(cancelou).toBe(true);
    chat.preparar(c.id, entrada);
    const mensagens = chat.obter(c.id).mensagens;
    expect(mensagens.filter((m) => m.papel === 'user')).toHaveLength(1);
    expect(mensagens[1]).toMatchObject({ conteudo: 'parcial', erro: expect.stringMatching(/interrompida/) });
  });

  it('o fechamento real da conexão cancela o stream do provedor sem registrar sucesso', async () => {
    let sinal;
    let cancelou = false;
    ctx = criarAppDeTeste({ config: { chat: {
      acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'segredo' }),
      fetchFn: async (_url, opcoes) => {
        sinal = opcoes.signal;
        return new Response(new ReadableStream({
          start(c) { c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"parcial"}}]}\n\n')); },
          cancel() { cancelou = true; },
        }));
      },
    } } });
    const c = (await req('POST', '/chat/conversas', { titulo: 'x', modelo: 'auto' })).json().data;
    const endereco = await ctx.app.listen({ host: '127.0.0.1', port: 0 });
    await new Promise((resolve, reject) => {
      const request = http.request(`${endereco}/api/chat/conversas/${c.id}/mensagens`, {
        method: 'POST', headers: { ...ctx.cabecalhos, 'content-type': 'application/json' },
      }, (resposta) => {
        let corpo = '';
        resposta.on('data', (pedaco) => {
          corpo += pedaco.toString();
          if (corpo.includes('parcial')) { resposta.destroy(); resolve(); }
        });
      });
      request.on('error', reject);
      request.end(JSON.stringify({ conteudo: 'oi', modelo: 'auto' }));
    });
    await vi.waitFor(() => {
      const mensagens = ctx.db.prepare('SELECT papel, conteudo, erro FROM chat_mensagens WHERE conversa_id = ? ORDER BY rowid').all(c.id);
      expect(mensagens).toHaveLength(2);
      expect(mensagens[1]).toMatchObject({ conteudo: 'parcial', erro: expect.stringMatching(/interrompida/) });
      expect(sinal.aborted).toBe(true);
      expect(cancelou).toBe(true);
    });
  });

  it('timeout é distinto de erro do provedor e não revela conteúdo sensível', async () => {
    novo();
    vi.useFakeTimers();
    try {
      const chat = criarServicoChat({ db: ctx.db, acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'segredo' }), timeoutMs: 100, fetchFn: () => new Promise(() => {}) });
      const c = chat.criar({ titulo: 'x', modelo: 'auto' });
      const stream = chat.responder(chat.preparar(c.id, { conteudo: 'oi', modelo: 'auto' }));
      const resultado = stream.next();
      await vi.advanceTimersByTimeAsync(100);
      expect((await resultado).value).toMatchObject({ codigo: 'FORGE_CHAT_TIMEOUT' });
      expect(chat.obter(c.id).mensagens.at(-1).erro).not.toContain('segredo');
    } finally {
      vi.useRealTimers();
    }
  });

  it('não repassa corpos ou erros sensíveis do provedor', async () => {
    novo();
    const chat = criarServicoChat({
      db: ctx.db,
      acessoIa: () => ({ url: 'http://127.0.0.1:4000', chave: 'chave-secreta' }),
      fetchFn: async () => new Response('corpo-secreto', { status: 500 }),
    });
    const c = chat.criar({ titulo: 'x', modelo: 'auto' });
    const eventosRecebidos = [];
    for await (const evento of chat.responder(chat.preparar(c.id, { conteudo: 'oi', modelo: 'auto' }))) eventosRecebidos.push(evento);
    expect(eventosRecebidos.at(-1)).toMatchObject({ codigo: 'FORGE_CHAT_PROVEDOR' });
    expect(JSON.stringify(eventosRecebidos)).not.toMatch(/corpo-secreto|chave-secreta/);
  });
});
