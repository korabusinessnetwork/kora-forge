import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import PaginaChat from './PaginaChat.jsx';

vi.mock('../../services/chat.js', () => ({
  listarModelosChat: vi.fn(),
  listarPaginaConversas: vi.fn(),
  criarConversa: vi.fn(),
  obterConversa: vi.fn(),
  removerConversa: vi.fn(),
  enviarMensagem: vi.fn(),
}));
vi.mock('../../services/projetos.js', () => ({ listarProjetos: vi.fn() }));
import { listarModelosChat, listarPaginaConversas, criarConversa, obterConversa, enviarMensagem } from '../../services/chat.js';
import { listarProjetos } from '../../services/projetos.js';

const m = mensagens.chat;
const CONVERSA = { id: 'c1', titulo: 'Olá', projetoId: null, modelo: 'auto', criadoEm: 't', atualizadoEm: 't' };

beforeEach(() => {
  vi.clearAllMocks();
  listarModelosChat.mockResolvedValue([{ id: 'auto', nome: 'Automático' }, { id: 'rapido', nome: 'Rápido' }]);
  listarPaginaConversas.mockResolvedValue({ conversas: [], proximoCursor: null });
  listarProjetos.mockResolvedValue([{ id: 'p1', nome: 'Loja da Ana', slug: 'loja', status: 'rascunho' }]);
  criarConversa.mockResolvedValue(CONVERSA);
  obterConversa.mockResolvedValue({ ...CONVERSA, mensagens: [] });
});

describe('PaginaChat', () => {
  it('sem conversa mostra o estado vazio e o seletor de projetos do Registry', async () => {
    renderizarComProvedores(<PaginaChat />);
    expect(await screen.findByText(m.vazio)).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'Loja da Ana' })).toBeInTheDocument();
  });

  it('enviar cria a conversa, manda a mensagem e mostra a resposta que chega em streaming', async () => {
    let enviado = false;
    enviarMensagem.mockImplementation(async (id, entrada, onEvento) => {
      onEvento({ delta: 'Oi, ' });
      onEvento({ delta: 'tudo bem.' });
      onEvento({ fim: true, mensagemId: 'm2', modelo: 'auto' });
      enviado = true;
    });
    // depois do streaming a tela recarrega a conversa salva no servidor
    obterConversa.mockImplementation(async () => ({ ...CONVERSA, mensagens: enviado ? [
      { id: 'm1', papel: 'user', conteudo: 'Olá', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
      { id: 'm2', papel: 'assistant', conteudo: 'Oi, tudo bem.', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
    ] : [] }));
    renderizarComProvedores(<PaginaChat />);
    fireEvent.change(await screen.findByPlaceholderText(m.placeholder), { target: { value: 'Olá' } });
    fireEvent.click(screen.getByRole('button', { name: m.enviar }));
    await waitFor(() => expect(criarConversa).toHaveBeenCalledWith({ titulo: 'Olá', modelo: 'auto', projetoId: null }));
    await waitFor(() => expect(enviarMensagem).toHaveBeenCalledWith('c1', { conteudo: 'Olá', modelo: 'auto', imagens: [], mensagemId: expect.any(String) }, expect.any(Function), expect.anything()));
    expect(await screen.findByText('Oi, tudo bem.')).toBeInTheDocument();
    // O histórico não é região viva: anunciar cada pedaço do streaming afoga o leitor de tela.
    expect(screen.getByText('Oi, tudo bem.').closest('[aria-live]')).toBeNull();
  });

  it('conversa com projeto selecionado nasce ligada ao projeto', async () => {
    enviarMensagem.mockResolvedValue(undefined);
    renderizarComProvedores(<PaginaChat />);
    await screen.findByRole('option', { name: 'Loja da Ana' });
    fireEvent.change(screen.getByLabelText(m.filtroProjeto), { target: { value: 'p1' } });
    await waitFor(() => expect(listarPaginaConversas).toHaveBeenCalledWith('p1', undefined));
    fireEvent.change(screen.getByPlaceholderText(m.placeholder), { target: { value: 'oi' } });
    fireEvent.click(screen.getByRole('button', { name: m.enviar }));
    await waitFor(() => expect(criarConversa).toHaveBeenCalledWith({ titulo: 'oi', modelo: 'auto', projetoId: 'p1' }));
  });

  it('motor desligado mostra o aviso com o caminho para a página IA', async () => {
    const erro = Object.assign(new Error('x'), { codigo: 'FORGE_IA_INDISPONIVEL' });
    enviarMensagem.mockRejectedValue(erro);
    renderizarComProvedores(<PaginaChat />);
    fireEvent.change(await screen.findByPlaceholderText(m.placeholder), { target: { value: 'oi' } });
    fireEvent.click(screen.getByRole('button', { name: m.enviar }));
    expect(await screen.findByText(m.motorDesligado)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: m.irParaIa })).toHaveAttribute('href', '/ia');
  });

  it('mostra as mensagens salvas, com bloco de código separado', async () => {
    listarPaginaConversas.mockResolvedValue({ conversas: [CONVERSA], proximoCursor: null });
    obterConversa.mockResolvedValue({ ...CONVERSA, mensagens: [
      { id: 'a', papel: 'user', conteudo: 'me dá um código', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
      { id: 'b', papel: 'assistant', conteudo: 'Aqui:\n```js\nconst x = 1;\n```', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
    ] });
    renderizarComProvedores(<PaginaChat />);
    fireEvent.click(await screen.findByRole('button', { name: 'Olá' }));
    expect(await screen.findByText('const x = 1;')).toBeInTheDocument();
    expect(screen.getByText('const x = 1;').closest('pre')).not.toBeNull();
  });

  it('avisa sobre contexto limitado e recupera mensagens anteriores sem repetir as atuais', async () => {
    listarPaginaConversas.mockResolvedValue({ conversas: [CONVERSA], proximoCursor: null });
    const msg = (id) => ({ id, papel: 'user', conteudo: id, imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' });
    obterConversa.mockImplementation(async (_id, antes) => antes
      ? { ...CONVERSA, mensagens: [msg('antiga')], proximoCursor: null, historicoForaDoContexto: true }
      : { ...CONVERSA, mensagens: [msg('recente')], proximoCursor: 'recente', historicoForaDoContexto: true });
    renderizarComProvedores(<PaginaChat />);
    fireEvent.click(await screen.findByRole('button', { name: 'Olá' }));
    expect(await screen.findByText(/apenas as 30 mensagens mais recentes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Carregar mensagens anteriores' }));
    expect(await screen.findByText('antiga')).toBeInTheDocument();
    expect(screen.getAllByText('recente')).toHaveLength(1);
  });

  it('cancelamento preserva o texto parcial e permite repetir a mesma mensagem', async () => {
    enviarMensagem.mockImplementationOnce((_id, _entrada, onEvento, { sinal }) => new Promise((_resolve, reject) => {
      onEvento({ delta: 'Resposta parcial' });
      sinal.addEventListener('abort', () => reject(new DOMException('Cancelado', 'AbortError')));
    })).mockImplementationOnce(async (_id, _entrada, onEvento) => onEvento({ fim: true }));
    renderizarComProvedores(<PaginaChat />);
    fireEvent.change(await screen.findByPlaceholderText(m.placeholder), { target: { value: 'oi' } });
    fireEvent.click(screen.getByRole('button', { name: m.enviar }));
    fireEvent.click(await screen.findByRole('button', { name: m.parar }));
    expect(screen.getByText('Resposta parcial')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar resposta novamente' }));
    await waitFor(() => expect(enviarMensagem).toHaveBeenCalledTimes(2));
    expect(enviarMensagem.mock.calls[1][1].mensagemId).toBe(enviarMensagem.mock.calls[0][1].mensagemId);
  });

  it('permite repetir uma resposta com erro após reabrir a conversa', async () => {
    listarPaginaConversas.mockResolvedValue({ conversas: [CONVERSA], proximoCursor: null });
    const pergunta = { id: 'm1', papel: 'user', conteudo: 'oi', imagens: [], raciocinio: null, modelo: 'rapido', erro: null, criadoEm: 't' };
    const resposta = { id: 'm2', papel: 'assistant', conteudo: 'Resposta parcial', imagens: [], raciocinio: null, modelo: 'rapido', erro: 'A conexão terminou.', criadoEm: 't' };
    obterConversa.mockResolvedValue({ ...CONVERSA, mensagens: [pergunta, resposta], proximoCursor: null });
    enviarMensagem.mockImplementationOnce(async (_id, _entrada, onEvento) => onEvento({ fim: true }));
    renderizarComProvedores(<PaginaChat />);
    fireEvent.click(await screen.findByRole('button', { name: 'Olá' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar resposta novamente' }));
    await waitFor(() => expect(enviarMensagem).toHaveBeenCalledOnce());
    expect(enviarMensagem).toHaveBeenCalledWith(
      'c1',
      { conteudo: 'oi', modelo: 'rapido', imagens: [], mensagemId: 'm1' },
      expect.any(Function),
      expect.anything(),
    );
  });
});
