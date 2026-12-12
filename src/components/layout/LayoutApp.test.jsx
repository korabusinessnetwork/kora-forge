import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import LayoutApp from './LayoutApp.jsx';
import { mensagens } from '../../mensagens.js';

vi.mock('../../services/health.js', () => ({ obterHealth: vi.fn() }));
vi.mock('../../services/ideias.js', () => ({
  listarIdeias: vi.fn(),
  registrarIdeia: vi.fn(),
  descartarIdeia: vi.fn(),
}));
vi.mock('../../services/projetos.js', () => ({ obterProjeto: vi.fn() }));
import { obterHealth } from '../../services/health.js';
import { obterProjeto } from '../../services/projetos.js';
import { listarIdeias, registrarIdeia } from '../../services/ideias.js';

const m = mensagens.ideias;

const ideia = (extra = {}) => ({
  id: 'i1', titulo: 'uma ideia', proximoPasso: null, origem: null,
  estado: 'aberta', criadoEm: '2026-09-08T12:00:00.000Z', ...extra,
});

// Uma tela qualquer no lugar do Outlet, com um campo de texto, para provar que o atalho respeita
// quem está digitando.
function TelaQualquer() {
  return (
    <div>
      <p>conteúdo da tela</p>
      <label htmlFor="campo-da-tela">Campo da tela</label>
      <input id="campo-da-tela" />
    </div>
  );
}

const renderizar = (rota = '/config') => renderizarComProvedores(
  <Routes>
    <Route element={<LayoutApp />}>
      <Route path="/" element={<TelaQualquer />} />
      <Route path="/config" element={<TelaQualquer />} />
      <Route path="/autoforge/*" element={<TelaQualquer />} />
      <Route path="/projetos/:id/*" element={<TelaQualquer />} />
    </Route>
  </Routes>,
  { rota },
);

const atalho = (extra = {}) => fireEvent.keyDown(globalThis, { key: 'i', ctrlKey: true, ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  obterHealth.mockResolvedValue({ ok: true, versao: '0.1.0' });
  listarIdeias.mockResolvedValue([]);
  registrarIdeia.mockResolvedValue(ideia());
});

describe('gaveta de ideias no layout', () => {
  it('não aparece antes de ser chamada', () => {
    renderizar();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('o botão da barra lateral abre a gaveta', () => {
    renderizar();
    fireEvent.click(screen.getByRole('button', { name: mensagens.menu.ideias }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('Ctrl+I abre a gaveta', () => {
    renderizar();
    atalho();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('abre de qualquer tela', () => {
    renderizar('/');
    atalho();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('o atalho não dispara enquanto o usuário digita num campo da tela', () => {
    renderizar();
    const campo = screen.getByLabelText('Campo da tela');
    campo.focus();
    fireEvent.keyDown(campo, { key: 'i', ctrlKey: true, bubbles: true });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('Escape fecha e devolve o foco ao botão que abriu', () => {
    renderizar();
    const botao = screen.getByRole('button', { name: mensagens.menu.ideias });
    botao.focus();
    fireEvent.click(botao);
    expect(screen.getByLabelText(m.campoTitulo.rotulo)).toHaveFocus();

    fireEvent.keyDown(globalThis, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(botao).toHaveFocus();
  });

  it('guardar uma ideia não muda de tela nem fecha a gaveta', async () => {
    renderizar('/config');
    atalho();
    fireEvent.change(screen.getByLabelText(m.campoTitulo.rotulo), { target: { value: 'nova ideia' } });
    fireEvent.click(screen.getByRole('button', { name: m.guardar }));

    // A origem gravada é a rota de onde o usuário chamou a gaveta.
    await waitFor(() => expect(registrarIdeia).toHaveBeenCalledWith(expect.objectContaining({ origem: '/config' })));
    expect(screen.getByText('conteúdo da tela')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('a barra lateral mostra o atalho, para ele ser descobrível', () => {
    renderizar();
    expect(screen.getByText(m.atalho)).toBeInTheDocument();
  });
});

describe('topo e aba', () => {
  it('sem projeto na rota, o topo diz que não há projeto ativo e a aba diz a tela', async () => {
    renderizar('/config');
    expect(screen.getByText(mensagens.app.semProjetoAtivo)).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(mensagens.app.tituloDaAba(mensagens.menu.config)));
  });

  it('a página de agentes tem título próprio na aba', async () => {
    renderizar('/autoforge/agentes');
    await waitFor(() => expect(document.title).toBe(mensagens.app.tituloDaAba(mensagens.app.telas.agentes)));
  });

  it('dentro de um projeto, o topo mostra o nome dele e a trilha até a subtela', async () => {
    obterProjeto.mockResolvedValue({ projeto: { id: 'p1', nome: 'site teste' }, blueprint: null });
    renderizar('/projetos/p1/studio');
    const trilha = screen.getByRole('navigation', { name: mensagens.app.trilha });
    expect(await within(trilha).findByRole('link', { name: /site teste/ })).toHaveAttribute('href', '/projetos/p1');
    expect(within(trilha).getByText(mensagens.app.telas.studio)).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByText(mensagens.app.semProjetoAtivo)).not.toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe(mensagens.app.tituloDaAba(`${mensagens.app.telas.studio} · site teste`)));
  });

  it('mostra se a API local está no ar', async () => {
    renderizar();
    expect(await screen.findByText(mensagens.app.apiOnline)).toBeInTheDocument();
  });
});
