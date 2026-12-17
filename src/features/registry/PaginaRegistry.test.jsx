import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import PaginaRegistry from './PaginaRegistry.jsx';

vi.mock('../../services/projetos.js', () => ({ listarPaginaProjetos: vi.fn() }));
vi.mock('../../services/presets.js', () => ({ listarPresets: vi.fn() }));
vi.mock('../../services/health.js', () => ({ obterHealth: vi.fn() }));
import { listarPaginaProjetos } from '../../services/projetos.js';
import { listarPresets } from '../../services/presets.js';
import { obterHealth } from '../../services/health.js';

const preset = { id: 'criar-site', nome: 'Criar Site', descricao: 'd', categoria: 'site', icone: 'globe', versao: 1, origem: 'builtin', etapas: ['identidade', 'materializar'] };
const projeto = (id, nome) => ({
  id, nome, slug: nome.toLowerCase(), presetId: 'criar-site', presetNome: 'Criar Site', presetVersao: 1,
  status: 'rascunho', etapaAtual: 'identidade', caminhoDisco: null, criadoEm: '2026-09-02T00:00:00.000Z', atualizadoEm: '2026-09-02T00:00:00.000Z',
});
const health = (configurado) => ({ versao: '0.1.0', workspace: { configurado, caminho: configurado ? '/dev' : null }, cofre: 'ausente', copiloto: { ligado: false } });
const paginaDe = (projetos, pagina = 1, totalPaginas = 1, total = projetos.length) => ({ projetos, pagina, totalPaginas, total });

function NavegacaoHistorico() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="url">{location.pathname}{location.search}</output>
      <button onClick={() => navigate(-1)}>Voltar histórico</button>
      <button onClick={() => navigate(1)}>Avançar histórico</button>
    </>
  );
}

function renderizarComHistorico(rotas) {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <MemoryRouter initialEntries={rotas} initialIndex={rotas.length - 1} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <NavegacaoHistorico />
        <PaginaRegistry />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  listarPaginaProjetos.mockReset();
  listarPresets.mockReset();
  obterHealth.mockReset();
  listarPresets.mockResolvedValue([preset]);
  obterHealth.mockResolvedValue(health(true));
});

describe('PaginaRegistry', () => {
  it('carregando, depois vazio inicial com os menus como próxima ação', async () => {
    listarPaginaProjetos.mockResolvedValue(paginaDe([]));
    renderizarComProvedores(<PaginaRegistry />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(await screen.findByText(mensagens.registry.vazio.titulo)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: /Criar Site/ })).toHaveAttribute('href', '/novo?preset=criar-site');
    expect(screen.getByRole('link', { name: mensagens.registry.novo })).toHaveAttribute('href', '/novo');
  });

  it('lista os projetos e leva filtros para a API', async () => {
    listarPaginaProjetos.mockResolvedValue(paginaDe([projeto('1', 'Alfa'), projeto('2', 'Beta')]));
    renderizarComProvedores(<PaginaRegistry />);
    expect(await screen.findByRole('link', { name: /Alfa/ })).toHaveAttribute('href', '/projetos/1');
    expect(listarPaginaProjetos).toHaveBeenCalledWith({ status: undefined, busca: undefined, pagina: 1 });
    fireEvent.change(screen.getByLabelText(mensagens.registry.filtro.rotulo), { target: { value: 'arquivado' } });
    await waitFor(() => expect(listarPaginaProjetos).toHaveBeenCalledWith({ status: 'arquivado', busca: undefined, pagina: 1 }));
    fireEvent.change(screen.getByLabelText(mensagens.registry.busca.rotulo), { target: { value: 'al' } });
    await waitFor(() => expect(listarPaginaProjetos).toHaveBeenCalledWith({ status: 'arquivado', busca: 'al', pagina: 1 }));
  });

  it('busca sem resultado mostra o estado próprio e limpar filtros volta ao padrão', async () => {
    listarPaginaProjetos.mockResolvedValue(paginaDe([]));
    renderizarComProvedores(<PaginaRegistry />, { rota: '/?busca=zzz' });
    expect(await screen.findByText(mensagens.registry.semResultado.titulo)).toBeInTheDocument();
    expect(listarPaginaProjetos).toHaveBeenCalledWith({ status: undefined, busca: 'zzz', pagina: 1 });
    fireEvent.click(screen.getByRole('button', { name: mensagens.registry.semResultado.limpar }));
    expect(await screen.findByText(mensagens.registry.vazio.titulo)).toBeInTheDocument();
  });

  it('erro mostra alerta e tentar de novo recarrega', async () => {
    listarPaginaProjetos.mockRejectedValueOnce(new Error('caiu')).mockResolvedValueOnce(paginaDe([projeto('1', 'Alfa')]));
    renderizarComProvedores(<PaginaRegistry />);
    expect(await screen.findByRole('alert')).toHaveTextContent('caiu');
    fireEvent.click(screen.getByRole('button', { name: mensagens.estados.tentarDeNovo }));
    expect(await screen.findByRole('link', { name: /Alfa/ })).toBeInTheDocument();
  });

  it('avisa quando o workspace não está configurado', async () => {
    obterHealth.mockResolvedValue(health(false));
    listarPaginaProjetos.mockResolvedValue(paginaDe([]));
    renderizarComProvedores(<PaginaRegistry />);
    expect(await screen.findByRole('note')).toHaveTextContent(mensagens.registry.avisoWorkspace);
    expect(screen.getByRole('link', { name: mensagens.registry.configurar })).toHaveAttribute('href', '/config');
  });

  it('navega sem misturar páginas e reinicia a página ao pesquisar ou filtrar', async () => {
    listarPaginaProjetos.mockImplementation(async ({ pagina, busca, status }) => {
      if (busca || status) return paginaDe([projeto('3', 'Gama')]);
      return paginaDe([pagina === 1 ? projeto('1', 'Alfa') : projeto('2', 'Beta')], pagina, 2, 51);
    });
    renderizarComProvedores(<PaginaRegistry />);
    expect(await screen.findByText('Página 1 de 2 · 51 projetos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(await screen.findByRole('link', { name: /Beta/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Alfa/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(await screen.findByRole('link', { name: /Alfa/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(await screen.findByRole('link', { name: /Beta/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(mensagens.registry.busca.rotulo), { target: { value: 'gama' } });
    expect(await screen.findByRole('link', { name: /Gama/ })).toBeInTheDocument();
    expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ pagina: 1, busca: 'gama', status: undefined });
  });

  it('ajusta página fora do intervalo sem apresentar falso vazio inicial', async () => {
    listarPaginaProjetos.mockResolvedValue(paginaDe([projeto('1', 'Alfa')]));
    renderizarComProvedores(<PaginaRegistry />, { rota: '/?pagina=9' });
    await waitFor(() => expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ pagina: 1, busca: undefined, status: undefined }));
    expect(await screen.findByRole('link', { name: /Alfa/ })).toBeInTheDocument();
    expect(screen.queryByText(mensagens.registry.vazio.titulo)).not.toBeInTheDocument();
  });

  it('ao mudar status em página posterior volta à primeira', async () => {
    listarPaginaProjetos.mockImplementation(async ({ pagina, status }) => (
      status ? paginaDe([]) : paginaDe([projeto('2', 'Beta')], pagina, 2, 51)
    ));
    renderizarComProvedores(<PaginaRegistry />, { rota: '/?pagina=2' });
    expect(await screen.findByRole('link', { name: /Beta/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(mensagens.registry.filtro.rotulo), { target: { value: 'arquivado' } });
    expect(await screen.findByText(mensagens.registry.semResultado.titulo)).toBeInTheDocument();
    expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ pagina: 1, busca: undefined, status: 'arquivado' });
  });

  it('aguarda 300 ms para pesquisar e preserva os demais parâmetros da URL', async () => {
    listarPaginaProjetos.mockImplementation(async ({ pagina }) => paginaDe([projeto('1', 'Alfa')], pagina, 2, 51));
    renderizarComHistorico(['/?status=arquivado&pagina=2']);
    expect(await screen.findByRole('link', { name: /Alfa/ })).toBeInTheDocument();
    listarPaginaProjetos.mockClear();

    vi.useFakeTimers();
    try {
      const campoBusca = screen.getByLabelText(mensagens.registry.busca.rotulo);
      fireEvent.change(campoBusca, { target: { value: 'ga' } });
      expect(listarPaginaProjetos).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(200); });
      fireEvent.change(campoBusca, { target: { value: 'gama' } });
      await act(async () => { vi.advanceTimersByTime(299); });
      expect(listarPaginaProjetos).not.toHaveBeenCalled();
      await act(async () => { vi.advanceTimersByTime(1); });

      expect(listarPaginaProjetos).toHaveBeenCalledWith({ status: 'arquivado', busca: 'gama', pagina: 1 });
      expect(screen.getByTestId('url')).toHaveTextContent('/?status=arquivado&busca=gama');
    } finally {
      vi.useRealTimers();
    }
  });

  it('sincroniza a busca da URL ao navegar para trás e para frente', async () => {
    listarPaginaProjetos.mockImplementation(async ({ busca }) => paginaDe([projeto(busca, busca === 'alfa' ? 'Alfa' : 'Beta')]));
    renderizarComHistorico(['/?busca=alfa&status=arquivado', '/?busca=beta&status=arquivado']);

    expect(await screen.findByRole('link', { name: /Beta/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar histórico' }));
    await waitFor(() => expect(screen.getByLabelText(mensagens.registry.busca.rotulo)).toHaveValue('alfa'));
    expect(await screen.findByRole('link', { name: /Alfa/ })).toBeInTheDocument();
    expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ status: 'arquivado', busca: 'alfa', pagina: 1 });

    fireEvent.click(screen.getByRole('button', { name: 'Avançar histórico' }));
    await waitFor(() => expect(screen.getByLabelText(mensagens.registry.busca.rotulo)).toHaveValue('beta'));
    expect(await screen.findByRole('link', { name: /Beta/ })).toBeInTheDocument();
    expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ status: 'arquivado', busca: 'beta', pagina: 1 });
  });

  it('limpar filtros descarta a busca digitada que ainda estava no debounce', async () => {
    listarPaginaProjetos.mockImplementation(async ({ status }) => (status ? paginaDe([]) : paginaDe([projeto('1', 'Alfa')])));
    renderizarComHistorico(['/?status=arquivado']);
    expect(await screen.findByText(mensagens.registry.semResultado.titulo)).toBeInTheDocument();
    listarPaginaProjetos.mockClear();

    vi.useFakeTimers();
    try {
      const campoBusca = screen.getByLabelText(mensagens.registry.busca.rotulo);
      fireEvent.change(campoBusca, { target: { value: 'gama' } });
      await act(async () => { vi.advanceTimersByTime(100); });
      fireEvent.click(screen.getByRole('button', { name: mensagens.registry.semResultado.limpar }));
      await act(async () => { vi.advanceTimersByTime(1000); });

      expect(campoBusca).toHaveValue('');
      expect(screen.getByTestId('url')).toHaveTextContent(/^\/$/);
      expect(listarPaginaProjetos).not.toHaveBeenCalledWith(expect.objectContaining({ busca: 'gama' }));
      expect(listarPaginaProjetos).toHaveBeenLastCalledWith({ status: undefined, busca: undefined, pagina: 1 });
    } finally {
      vi.useRealTimers();
    }
  });
});
