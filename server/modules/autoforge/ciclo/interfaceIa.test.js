import { describe, it, expect, vi } from 'vitest';
import { ErroForge } from '../../../lib/erro.js';
import { criarInterfaceIa, LIMITES_IA } from './interfaceIa.js';

const CATALOGO = { openrouter: { tipo: 'grátis' }, gratis: { tipo: 'grátis' }, pago: { tipo: 'pago por uso' }, credito: { tipo: 'créditos' } };
const PEDIDO = { messages: [{ role: 'user', content: 'oi' }] };
const ok = (texto = 'olá') => new Response(JSON.stringify({ choices: [{ message: { content: texto } }], id: 'segredo' }), { status: 200 });

function criar(fetchFn, extra = {}) {
  return criarInterfaceIa({
    provedor: 'openrouter', endpoint: 'https://exemplo.invalid/v1/chat/completions', modelo: 'openrouter/free',
    obterChave: () => 'chave-ficticia', fetchFn, catalogo: CATALOGO, ...extra,
  });
}

describe('interface de IA do perfil gratuito', () => {
  it('só aceita provedor marcado como grátis no catálogo', () => {
    for (const provedor of ['pago', 'credito', 'inexistente']) {
      expect(() => criar(vi.fn(), { provedor })).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_SEM_PROVEDOR_GRATUITO' }));
    }
  });

  it('exige HTTPS, exceto loopback', () => {
    expect(() => criar(vi.fn(), { endpoint: 'http://exemplo.invalid/x' })).toThrow(/HTTPS/);
    expect(() => criar(vi.fn(), { endpoint: 'http://127.0.0.1:9/x' })).not.toThrow();
  });

  it('fixa modelo, tokens e rota no host e devolve só o texto, nunca o corpo do provedor', async () => {
    const fetchFn = vi.fn(async () => ok('resposta'));
    const resposta = await criar(fetchFn).pedir(PEDIDO);
    expect(resposta).toEqual({ texto: 'resposta' });
    const [url, opcoes] = fetchFn.mock.calls[0];
    expect(url).toBe('https://exemplo.invalid/v1/chat/completions');
    expect(JSON.parse(opcoes.body)).toEqual({ model: 'openrouter/free', messages: PEDIDO.messages, max_tokens: LIMITES_IA.maxTokens });
    expect(opcoes.redirect).toBe('error');
    expect(opcoes.headers.authorization).toBe('Bearer chave-ficticia');
  });

  it.each([
    ['modelo', { ...PEDIDO, model: 'pago' }],
    ['fallback', { ...PEDIDO, models: ['pago'] }],
    ['plugin', { ...PEDIDO, plugins: [{ id: 'web' }] }],
    ['tokens', { ...PEDIDO, max_tokens: 99999 }],
    ['papel', { messages: [{ role: 'tool', content: 'x' }] }],
    ['vazio', { messages: [] }],
    ['mensagem grande', { messages: [{ role: 'user', content: 'x'.repeat(LIMITES_IA.bytesPorMensagem + 1) }] }],
    ['excesso de mensagens', { messages: Array.from({ length: LIMITES_IA.mensagens + 1 }, () => ({ role: 'user', content: 'x' })) }],
    ['total', { messages: Array.from({ length: 5 }, () => ({ role: 'user', content: 'x'.repeat(LIMITES_IA.bytesPorMensagem) })) }],
  ])('recusa %s sem chamar o provedor', async (_nome, pedido) => {
    const fetchFn = vi.fn();
    await expect(criar(fetchFn).pedir(pedido)).rejects.toMatchObject({ codigo: 'FORGE_CICLO_IA_RECUSADA' });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('para na primeira cota esgotada e não repete nem tenta outra rota', async () => {
    const fetchFn = vi.fn(async () => new Response('{"error":"quota"}', { status: 429 }));
    const ia = criar(fetchFn);
    await expect(ia.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_CICLO_COTA_GRATUITA' });
    await expect(ia.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_CICLO_COTA_GRATUITA' });
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('trata pagamento exigido (402) como cota esgotada', async () => {
    const ia = criar(vi.fn(async () => new Response('{}', { status: 402 })));
    await expect(ia.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_CICLO_COTA_GRATUITA' });
  });

  it('informa indisponibilidade sem vazar o corpo do provedor', async () => {
    for (const fetchFn of [
      async () => new Response('Bearer sk-vazado', { status: 500 }),
      async () => { throw new Error('rede sk-vazado'); },
      async () => new Response('não é json', { status: 200 }),
      async () => new Response(JSON.stringify({ choices: [] }), { status: 200 }),
      async () => new Response('x'.repeat(LIMITES_IA.respostaBytes + 1), { status: 200 }),
    ]) {
      const erro = await criar(fetchFn).pedir(PEDIDO).catch((e) => e);
      expect(erro.codigo).toBe('FORGE_CICLO_IA_INDISPONIVEL');
      expect(JSON.stringify(erro.detalhe ?? {}) + erro.message).not.toContain('sk-vazado');
    }
  });

  it.each([
    ['modelo pago do mesmo provedor', 'openrouter', 'anthropic/claude-opus-4'],
    ['sufixo falso', 'openrouter', 'openai/gpt-5:free-trial'],
    ['sufixo sem dono', 'openrouter', ':free'],
    ['lista de modelos', 'openrouter', 'a/b:free,c/d'],
    ['roteador com sufixo extra', 'openrouter', 'openrouter/free/extra'],
    ['modelo vazio', 'openrouter', ''],
    ['provedor grátis sem regra', 'gratis', 'qualquer-modelo'],
  ])('recusa %s sem ler a chave nem chamar o provedor', async (_nome, provedor, modelo) => {
    const fetchFn = vi.fn();
    const obterChave = vi.fn(() => 'chave-ficticia');
    const erro = await criar(fetchFn, { provedor, modelo, obterChave }).pedir(PEDIDO).catch((e) => e);
    expect(erro).toMatchObject({ codigo: 'FORGE_CICLO_IA_RECUSADA', detalhe: { motivo: 'modelo_fora_do_perfil' } });
    expect(fetchFn).not.toHaveBeenCalled();
    expect(obterChave).not.toHaveBeenCalled();
  });

  it('aceita o roteador gratuito e variantes :free do OpenRouter', async () => {
    for (const modelo of ['openrouter/free', 'meta-llama/llama-3.3-70b-instruct:free']) {
      const fetchFn = vi.fn(async () => ok());
      await expect(criar(fetchFn, { modelo }).pedir(PEDIDO)).resolves.toEqual({ texto: 'olá' });
      expect(JSON.parse(fetchFn.mock.calls[0][1].body).model).toBe(modelo);
    }
  });

  it('propaga o erro do cofre trancado em vez de culpar o provedor', async () => {
    const fetchFn = vi.fn();
    const ia = criar(fetchFn, { obterChave: () => { throw new ErroForge('FORGE_VAULT_LOCKED'); } });
    await expect(ia.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_VAULT_LOCKED' });
    const assincrona = criar(fetchFn, { obterChave: async () => { throw new ErroForge('FORGE_VAULT_LOCKED'); } });
    await expect(assincrona.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_VAULT_LOCKED' });
    const generico = await criar(fetchFn, { obterChave: () => { throw new Error('sk-vazado'); } }).pedir(PEDIDO).catch((e) => e);
    expect(generico.codigo).toBe('FORGE_INTERNAL');
    expect(generico.message).not.toContain('sk-vazado');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('combina o signal do ciclo com o timeout e não chama o provedor se já foi cancelado', async () => {
    const controller = new AbortController();
    let recebido;
    const fetchFn = vi.fn((_url, opcoes) => {
      recebido = opcoes.signal;
      return new Promise((_, rejeitar) => opcoes.signal.addEventListener('abort', () => rejeitar(opcoes.signal.reason)));
    });
    const ia = criar(fetchFn);
    const pedido = ia.pedir(PEDIDO, { signal: controller.signal });
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledOnce());
    expect(recebido).not.toBe(controller.signal);
    expect(recebido.aborted).toBe(false);
    controller.abort();
    await expect(pedido).rejects.toMatchObject({ codigo: 'FORGE_CICLO_IA_INDISPONIVEL' });
    expect(recebido.aborted).toBe(true);

    const outroFetch = vi.fn();
    await expect(criar(outroFetch).pedir(PEDIDO, { signal: controller.signal })).rejects.toMatchObject({ codigo: 'FORGE_CICLO_IA_INDISPONIVEL' });
    expect(outroFetch).not.toHaveBeenCalled();
  });

  it('o timeout continua valendo sem signal do ciclo', async () => {
    const fetchFn = vi.fn((_url, opcoes) => new Promise((_, rejeitar) => opcoes.signal.addEventListener('abort', () => rejeitar(opcoes.signal.reason))));
    const ia = criar(fetchFn, { limites: { ...LIMITES_IA, timeoutMs: 10 } });
    await expect(ia.pedir(PEDIDO)).rejects.toMatchObject({ codigo: 'FORGE_CICLO_IA_INDISPONIVEL' });
  });
});
