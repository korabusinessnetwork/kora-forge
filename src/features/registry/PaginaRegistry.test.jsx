import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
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
});
