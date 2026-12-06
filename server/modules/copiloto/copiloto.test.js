import { describe, it, expect, afterEach } from 'vitest';
import { criarAppDeTeste } from '../../testes/apoio.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });
const ENTRADA = { nome: 'Loja da Ana', essencia: 'roupas sob medida', problema: 'demora na entrega' };

function novo({ ligado = true, respostas = [] } = {}) {
  const chamadas = [];
  const fila = [...respostas];
  const fetchFn = async (url, opcoes) => {
    chamadas.push({ url, corpo: JSON.parse(opcoes.body), auth: opcoes.headers.Authorization });
    const r = fila.shift();
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify({ model: 'inteligente', choices: [{ message: { content: r } }], usage: { prompt_tokens: 50, completion_tokens: 20 } }), { status: 200 });
  };
  ctx = criarAppDeTeste({ config: { copiloto: { fetchFn, acessoIa: () => (ligado ? { url: 'http://127.0.0.1:4000', chave: 'sk-proxy' } : null) } } });
  return chamadas;
}
const ligar = () => req('PATCH', '/copilot/config', { ligado: true });
const chamadasGravadas = () => ctx.db.prepare('SELECT etapa, modelo, estado, custo_estimado, tokens_entrada FROM copilot_calls').all();

describe('copiloto', () => {
  it('nasce desligado, e sugerir desligado devolve FORGE_COPILOT_DISABLED', async () => {
    novo();
    expect((await req('GET', '/copilot/config')).json().data).toEqual({ ligado: false, provedor: 'ia-gratis' });
    expect((await req('GET', '/health')).json().data.copiloto.ligado).toBe(false);
    const r = await req('POST', '/copilot/sugerir', { etapa: 'identidade-redigir', entrada: ENTRADA });
    expect(r.statusCode).toBe(403);
    expect(r.json().error.codigo).toBe('FORGE_COPILOT_DISABLED');
  });

  it('ligado, devolve a sugestão validada e registra a chamada com custo zero', async () => {
    const chamadas = novo({ respostas: ['{"visao":"V","proposito":"P","diferencial":"D"}'] });
    await ligar();
    expect((await req('GET', '/health')).json().data.copiloto.ligado).toBe(true);
    const r = (await req('POST', '/copilot/sugerir', { etapa: 'identidade-redigir', entrada: ENTRADA })).json().data;
    expect(r).toEqual({ etapa: 'identidade-redigir', versao: 1, origem: 'copiloto', motivo: null, saida: { visao: 'V', proposito: 'P', diferencial: 'D' } });
    expect(chamadas[0].corpo.model).toBe('inteligente');
    expect(chamadas[0].auth).toBe('Bearer sk-proxy');
    expect(chamadasGravadas()).toEqual([{ etapa: 'identidade-redigir', modelo: 'ia-gratis/inteligente', estado: 'sucesso', custo_estimado: 0, tokens_entrada: 50 }]);
  });

  it('resposta fora do formato é reparada uma vez; se continuar inválida, volta o fallback', async () => {
    const chamadas = novo({ respostas: ['isso não é json', 'nem isso'] });
    await ligar();
    const r = (await req('POST', '/copilot/sugerir', { etapa: 'identidade-redigir', entrada: ENTRADA })).json().data;
    expect(chamadas).toHaveLength(2);
    expect(r.origem).toBe('fallback');
    expect(r.saida.visao).toContain('Loja da Ana');
    expect(chamadasGravadas().map((c) => c.estado)).toEqual(['invalido']);
  });

  it('motor desligado devolve o fallback determinístico sem chamar ninguém', async () => {
    const chamadas = novo({ ligado: false });
    await ligar();
    const r = (await req('POST', '/copilot/sugerir', { etapa: 'nome-sugerir', entrada: { essencia: 'Café da Vila', categoria: 'site' } })).json().data;
    expect(chamadas).toHaveLength(0);
    expect(r).toMatchObject({ origem: 'fallback', saida: { nomes: [{ nome: 'Café da Vila', slug: 'cafe-da-vila' }] } });
    expect(r.motivo).toMatch(/motor/i);
  });

  it('erro de rede vira fallback e fica registrado como erro', async () => {
    novo({ respostas: [new Error('caiu')] });
    await ligar();
    const r = (await req('POST', '/copilot/sugerir', { etapa: 'personas-derivar', entrada: { publico: 'cafés', aha: 'estoque ao vivo' } })).json().data;
    expect(r.origem).toBe('fallback');
    expect(chamadasGravadas().map((c) => c.estado)).toEqual(['erro']);
  });

  it('etapa ou entrada fora do contrato devolve FORGE_VALIDATION', async () => {
    novo();
    await ligar();
    expect((await req('POST', '/copilot/sugerir', { etapa: 'inexistente', entrada: {} })).json().error.codigo).toBe('FORGE_VALIDATION');
    expect((await req('POST', '/copilot/sugerir', { etapa: 'identidade-redigir', entrada: { nome: 'x' } })).json().error.codigo).toBe('FORGE_VALIDATION');
  });
});
