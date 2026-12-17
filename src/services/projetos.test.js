import { describe, it, expect, vi, beforeEach } from 'vitest';
import { montarQueryProjetos, listarProjetos, listarPaginaProjetos, listarProjetosPorCursor, criarProjeto } from './projetos.js';

const resposta = (data) => ({ status: 200, ok: true, json: async () => ({ data, error: null, meta: { requestId: 'r', duracaoMs: 1 } }) });
const projeto = {
  id: 'p1', nome: 'Alfa', slug: 'alfa', presetId: 'criar-site', presetNome: 'Criar Site', presetVersao: 1,
  status: 'rascunho', etapaAtual: 'identidade', caminhoDisco: null, criadoEm: '2026-09-02T00:00:00.000Z', atualizadoEm: '2026-09-02T00:00:00.000Z',
};

beforeEach(() => sessionStorage.setItem('forge.token', 'tok'));

describe('serviço de projetos', () => {
  it('monta a query só com o que foi informado', () => {
    expect(montarQueryProjetos()).toBe('');
    expect(montarQueryProjetos({ status: '', busca: '' })).toBe('');
    expect(montarQueryProjetos({ status: 'arquivado' })).toBe('?status=arquivado');
    expect(montarQueryProjetos({ busca: 'café & pão' })).toBe('?busca=caf%C3%A9+%26+p%C3%A3o');
  });

  it('listarProjetos valida a lista pelo schema compartilhado', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(resposta([projeto]));
    expect(await listarProjetos({ status: 'rascunho' })).toEqual([projeto]);
    expect(globalThis.fetch.mock.calls[0][0]).toBe('/api/projects?status=rascunho');
    globalThis.fetch = vi.fn().mockResolvedValue(resposta([{ ...projeto, status: 'roxo' }]));
    await expect(listarProjetos()).rejects.toMatchObject({ codigo: 'FORGE_CONTRACT' });
  });

  it('listarPaginaProjetos codifica filtros e valida a paginação', async () => {
    const pagina = { projetos: [projeto], pagina: 1, totalPaginas: 1, total: 1 };
    globalThis.fetch = vi.fn().mockResolvedValue(resposta(pagina));
    expect(await listarPaginaProjetos({ pagina: 1, status: 'arquivado', busca: 'café & pão' })).toEqual(pagina);
    expect(globalThis.fetch.mock.calls[0][0]).toBe('/api/projects/paginados?pagina=1&status=arquivado&busca=caf%C3%A9+%26+p%C3%A3o');
    globalThis.fetch = vi.fn().mockResolvedValue(resposta({ projetos: [], pagina: 0, totalPaginas: 1, total: 0 }));
    await expect(listarPaginaProjetos()).rejects.toMatchObject({ codigo: 'FORGE_CONTRACT' });
  });

  it('listarProjetosPorCursor codifica o cursor e valida o contrato', async () => {
    const pagina = { projetos: [projeto], proximoCursor: '2026-09-02T00:00:00.000Z~p1' };
    globalThis.fetch = vi.fn().mockResolvedValue(resposta(pagina));
    expect(await listarProjetosPorCursor()).toEqual(pagina);
    expect(globalThis.fetch.mock.calls[0][0]).toBe('/api/projects/cursor');
    await listarProjetosPorCursor('2026-09-02T00:00:00.000Z~p1');
    expect(globalThis.fetch.mock.calls[1][0]).toBe('/api/projects/cursor?apos=2026-09-02T00%3A00%3A00.000Z%7Ep1');
    globalThis.fetch = vi.fn().mockResolvedValue(resposta({ projetos: [], proximoCursor: 'sem-separador' }));
    await expect(listarProjetosPorCursor()).rejects.toMatchObject({ codigo: 'FORGE_CONTRACT' });
  });

  it('criarProjeto envia POST com o corpo e devolve projeto com blueprint', async () => {
    const blueprint = { versao: 1, ativo: true, criadoEm: '2026-09-02T00:00:00.000Z', payload: { preset: { id: 'criar-site', versao: 1 }, etapaAtual: 'identidade', etapasConcluidas: [], assumidas: [], respostas: {} } };
    globalThis.fetch = vi.fn().mockResolvedValue(resposta({ projeto, blueprint }));
    const resultado = await criarProjeto({ nome: 'Alfa', presetId: 'criar-site' });
    expect(resultado.projeto.id).toBe('p1');
    const [url, opcoes] = globalThis.fetch.mock.calls[0];
    expect(url).toBe('/api/projects');
    expect(opcoes.method).toBe('POST');
    expect(JSON.parse(opcoes.body)).toEqual({ nome: 'Alfa', presetId: 'criar-site' });
  });
});
