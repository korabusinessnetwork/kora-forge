import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import PaginaChat from './PaginaChat.jsx';

vi.mock('../../services/chat.js', () => ({
  listarModelosChat: vi.fn(),
  listarConversas: vi.fn(),
  criarConversa: vi.fn(),
  obterConversa: vi.fn(),
  removerConversa: vi.fn(),
  enviarMensagem: vi.fn(),
}));
vi.mock('../../services/projetos.js', () => ({ listarProjetos: vi.fn() }));
import { listarModelosChat, listarConversas, criarConversa, obterConversa, enviarMensagem } from '../../services/chat.js';
import { listarProjetos } from '../../services/projetos.js';

const m = mensagens.chat;
const CONVERSA = { id: 'c1', titulo: 'Olá', projetoId: null, modelo: 'auto', criadoEm: 't', atualizadoEm: 't' };

beforeEach(() => {
  vi.clearAllMocks();
  listarModelosChat.mockResolvedValue([{ id: 'auto', nome: 'Automático' }, { id: 'rapido', nome: 'Rápido' }]);
  listarConversas.mockResolvedValue([]);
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
    await waitFor(() => expect(enviarMensagem).toHaveBeenCalledWith('c1', { conteudo: 'Olá', modelo: 'auto', imagens: [] }, expect.any(Function), expect.anything()));
    expect(await screen.findByText('Oi, tudo bem.')).toBeInTheDocument();
    // O histórico não é região viva: anunciar cada pedaço do streaming afoga o leitor de tela.
    expect(screen.getByText('Oi, tudo bem.').closest('[aria-live]')).toBeNull();
  });

  it('conversa com projeto selecionado nasce ligada ao projeto', async () => {
    enviarMensagem.mockResolvedValue(undefined);
    renderizarComProvedores(<PaginaChat />);
    await screen.findByRole('option', { name: 'Loja da Ana' });
    fireEvent.change(screen.getByLabelText(m.filtroProjeto), { target: { value: 'p1' } });
    await waitFor(() => expect(listarConversas).toHaveBeenCalledWith('p1'));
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
    listarConversas.mockResolvedValue([CONVERSA]);
    obterConversa.mockResolvedValue({ ...CONVERSA, mensagens: [
      { id: 'a', papel: 'user', conteudo: 'me dá um código', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
      { id: 'b', papel: 'assistant', conteudo: 'Aqui:\n```js\nconst x = 1;\n```', imagens: [], raciocinio: null, modelo: 'auto', erro: null, criadoEm: 't' },
    ] });
    renderizarComProvedores(<PaginaChat />);
    fireEvent.click(await screen.findByRole('button', { name: 'Olá' }));
    expect(await screen.findByText('const x = 1;')).toBeInTheDocument();
    expect(screen.getByText('const x = 1;').closest('pre')).not.toBeNull();
  });
});
