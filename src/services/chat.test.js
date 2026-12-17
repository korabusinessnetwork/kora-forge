import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listarPaginaConversas, mensagemDeFalhaDoChat } from './chat.js';
import { ErroApi } from './api.js';

const resposta = (data) => ({
  status: 200,
  ok: true,
  json: async () => ({ data, error: null, meta: { requestId: 'r', duracaoMs: 1 } }),
});

beforeEach(() => {
  sessionStorage.setItem('forge.token', 'tok');
});

describe('serviço de chat', () => {
  it('codifica busca, projeto e cursor ao listar conversas paginadas', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(resposta({ conversas: [], proximoCursor: null }));

    await listarPaginaConversas('projeto 1', '2026-09-02T00:00:00.000Z~c1', '  café & pão  ');

    expect(globalThis.fetch.mock.calls[0][0]).toBe(
      '/api/chat/conversas/pagina?limite=30&projeto=projeto+1&antes=2026-09-02T00%3A00%3A00.000Z%7Ec1&busca=caf%C3%A9+%26+p%C3%A3o',
    );
  });

  it('mensagemDeFalhaDoChat usa a primeira issue em FORGE_VALIDATION', () => {
    const erro = new ErroApi('FORGE_VALIDATION', 'Requisição inválida.', { issues: [{ caminho: 'imagens.0', mensagem: 'Imagem acima do limite.' }] }, 400);
    expect(mensagemDeFalhaDoChat(erro, 'padrão')).toBe('Imagem acima do limite.');
  });

  it('mensagemDeFalhaDoChat cai na mensagem principal sem issue legível ou em outro código', () => {
    expect(mensagemDeFalhaDoChat(new ErroApi('FORGE_VALIDATION', 'Requisição inválida.', {}), 'padrão')).toBe('Requisição inválida.');
    expect(mensagemDeFalhaDoChat(new ErroApi('FORGE_VALIDATION', 'Requisição inválida.', { issues: [{ caminho: '', mensagem: '  ' }] }), 'padrão')).toBe('Requisição inválida.');
    expect(mensagemDeFalhaDoChat(new ErroApi('FORGE_NOT_FOUND', 'Conversa não encontrada.', { issues: [{ caminho: '', mensagem: 'x' }] }), 'padrão')).toBe('Conversa não encontrada.');
    expect(mensagemDeFalhaDoChat(new Error(''), 'padrão')).toBe('padrão');
    expect(mensagemDeFalhaDoChat(undefined, 'padrão')).toBe('padrão');
  });
});
