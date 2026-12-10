import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';

vi.mock('../../services/autoforge.js', () => ({
  obterRodadas: vi.fn(),
  criarRodada: vi.fn(),
  obterLog: vi.fn(),
  aprovarRodada: vi.fn(),
  descartarRodada: vi.fn(),
}));

import { obterRodadas, criarRodada, obterLog, aprovarRodada, descartarRodada } from '../../services/autoforge.js';
import PaginaAutoForge from './PaginaAutoForge.jsx';

const m = mensagens.autoforge;

const RODADA = {
  id: 'r1',
  branch: 'autoforge/r1',
  status: 'revisao',
  commitResumo: 'feat(ui): clareia o botao',
  diffEstatistica: 'src/App.jsx | 2 +-',
  testes: 'ok',
  build: 'ok',
  erro: null,
  criadoEm: '2026-12-09T12:00:00.000Z',
  atualizadoEm: '2026-12-09T12:10:00.000Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  obterRodadas.mockResolvedValue({ rodadas: [RODADA] });
  obterLog.mockResolvedValue({ texto: 'linha do log' });
  criarRodada.mockResolvedValue({ ...RODADA, id: 'r2', status: 'trabalhando' });
  aprovarRodada.mockResolvedValue({ rodada: { ...RODADA, status: 'aprovada' }, reiniciar: true });
  descartarRodada.mockResolvedValue({ ...RODADA, status: 'descartada' });
});

describe('PaginaAutoForge', () => {
  it('mostra a rodada em revisão com o resumo e o diff', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(m.status.revisao)).toBeTruthy();
    expect(screen.getByText(/autoforge\/r1/)).toBeTruthy();
    expect(screen.getByText(/clareia o botao/)).toBeTruthy();
    expect(screen.getByText(/src\/App.jsx/)).toBeTruthy();
  });

  it('cria rodada pelo botão e mostra o log ao pedir', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    fireEvent.click(await screen.findByRole('button', { name: m.nova }));
    await waitFor(() => expect(criarRodada).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: m.carta.abrir }));
    expect(await screen.findAllByText('linha do log')).toBeTruthy();
    expect(obterLog).toHaveBeenCalledWith('r1');
  });

  it('abre o log da rodada em andamento sem clique, para acompanhar ao vivo', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{ ...RODADA, status: 'trabalhando', commitResumo: null, diffEstatistica: null, testes: null, build: null }],
    });
    obterLog.mockResolvedValue({ texto: 'bash: npm test' });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText('bash: npm test')).toBeTruthy();
    expect(obterLog).toHaveBeenCalledWith('r1');
    expect(screen.getByText(/trabalhando há/)).toBeTruthy();
  });

  it('abrir a mensagem da caixa de correio mostra o que foi feito e o recado', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(m.escritorio.vazio)).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: m.carta.abrir }));
    const carta = await screen.findByRole('region', { name: m.carta.oQueFoi });
    expect(within(carta).getAllByText(/clareia o botao/).length).toBe(1);
    expect(within(carta).getByText(/src\/App.jsx/)).toBeTruthy();
  });

  it('aprovar pede confirmação do servidor e avisa que precisa reiniciar', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    fireEvent.click(await screen.findByRole('button', { name: m.aprovar }));
    await waitFor(() => expect(aprovarRodada).toHaveBeenCalledWith('r1'));
    expect(await screen.findByText(m.aprovada)).toBeTruthy();
  });

  it('estado vazio explica como começar', async () => {
    obterRodadas.mockResolvedValue({ rodadas: [] });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(m.vazio)).toBeTruthy();
  });

  it('o log tem atributos de acessibilidade (role, aria-live, tabIndex)', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    fireEvent.click(await screen.findByRole('button', { name: m.carta.abrir }));
    const logArea = await screen.findByRole('log');
    expect(logArea).toBeTruthy();
    expect(logArea.getAttribute('aria-live')).toBe('polite');
    expect(logArea.getAttribute('tabIndex')).toBe('0');
  });

  it('mostra botão de seguir o fim quando usuário rola para cima durante execução', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{ ...RODADA, status: 'trabalhando' }],
    });
    obterLog.mockResolvedValue({ texto: 'linha 1\nlinha 2\nlinha 3' });
    renderizarComProvedores(<PaginaAutoForge />);
    const logArea = await screen.findByRole('log');

    // Simula rolagem para cima (não no fim)
    let scrollTopValor = 100;
    Object.defineProperty(logArea, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(logArea, 'clientHeight', { value: 200, configurable: true });
    Object.defineProperty(logArea, 'scrollTop', {
      get: () => scrollTopValor,
      set: (val) => { scrollTopValor = val; },
      configurable: true,
    });
    fireEvent.scroll(logArea);

    expect(await screen.findByRole('button', { name: mensagens.log.seguirOFim })).toBeTruthy();
    expect(screen.getByText(mensagens.log.travado)).toBeTruthy();

    // Clica para voltar ao fim
    fireEvent.click(screen.getByRole('button', { name: mensagens.log.seguirOFim }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: mensagens.log.seguirOFim })).toBeNull();
    });
    expect(scrollTopValor).toBe(1000);
  });
});
