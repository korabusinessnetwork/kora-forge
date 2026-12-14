import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import { ErroApi } from '../../services/api.js';
import PaginaProjeto from './PaginaProjeto.jsx';

vi.mock('../../services/projetos.js', () => ({ obterProjeto: vi.fn(), atualizarProjeto: vi.fn(), listarVersoesBlueprint: vi.fn() }));
vi.mock('../../services/runner.js', () => ({ listarRunsProjeto: vi.fn(), listarLogsRun: vi.fn() }));
vi.mock('../../services/presets.js', () => ({ obterPreset: vi.fn() }));
vi.mock('../../services/regras.js', () => ({ listarRegras: vi.fn() }));
import { obterProjeto, atualizarProjeto, listarVersoesBlueprint } from '../../services/projetos.js';
import { listarRunsProjeto, listarLogsRun } from '../../services/runner.js';
import { obterPreset } from '../../services/presets.js';
import { listarRegras } from '../../services/regras.js';

const m = mensagens.projeto;
const dados = (extra = {}) => ({
  projeto: { id: 'p1', nome: 'Alfa', slug: 'alfa', presetId: 'criar-site', presetNome: 'Criar Site', presetVersao: 1, status: 'rascunho', etapaAtual: 'identidade', caminhoDisco: null, criadoEm: '2026-09-02T00:00:00.000Z', atualizadoEm: '2026-09-02T00:00:00.000Z', ...extra },
  blueprint: { versao: 2, ativo: true, criadoEm: '2026-09-02T00:00:00.000Z', payload: { preset: { id: 'criar-site', versao: 1 }, etapaAtual: 'escopo', etapasConcluidas: ['identidade'], assumidas: [], respostas: {} } },
});
const renderizar = () => renderizarComProvedores(
  <Routes><Route path="/projetos/:id" element={<PaginaProjeto />} /></Routes>,
  { rota: '/projetos/p1' },
);

beforeEach(() => {
  obterProjeto.mockReset();
  atualizarProjeto.mockReset();
  listarVersoesBlueprint.mockReset();
  listarVersoesBlueprint.mockResolvedValue([{ versao: 2, ativo: true, criadoEm: '2026-09-02T00:00:00.000Z' }, { versao: 1, ativo: false, criadoEm: '2026-09-01T00:00:00.000Z' }]);
  obterPreset.mockReset();
  listarRegras.mockReset();
  listarRunsProjeto.mockReset();
  listarLogsRun.mockReset();
  listarRunsProjeto.mockResolvedValue({ runs: [], total: 0 });
  listarLogsRun.mockResolvedValue({
    runId: 'r1',
    linhas: [],
    paginacao: { limite: 50, deslocamento: 0, total: 0, temMais: false },
    semLogsPersistidos: true,
    aviso: 'Este run não tem linhas armazenadas.',
  });
  obterPreset.mockResolvedValue({ id: 'criar-site', etapas: ['identidade', 'escopo', 'design', 'seguranca', 'fundacao', 'materializar'] });
  listarRegras.mockResolvedValue({ hits: [], bloqueios: 0, podeMaterializar: true });
});

describe('PaginaProjeto', () => {
  it('mostra nome, selo, menu, etapa, pasta ausente e versões', async () => {
    obterProjeto.mockResolvedValue(dados());
    renderizar();
    expect(await screen.findByRole('heading', { level: 1, name: 'Alfa' })).toBeInTheDocument();
    expect(screen.getByText(mensagens.selo.rascunho)).toBeInTheDocument();
    expect(screen.getByText('Criar Site')).toBeInTheDocument();
    expect(screen.getByText(mensagens.etapas.escopo)).toBeInTheDocument();
    expect(screen.getByText(m.semCaminho)).toBeInTheDocument();
    expect(await screen.findByText(m.versaoAtiva)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('renomeia inline e mantém o slug', async () => {
    obterProjeto.mockResolvedValue(dados());
    atualizarProjeto.mockResolvedValue(dados({ nome: 'Alfa Dois' }));
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: m.renomear }));
    const campo = screen.getByLabelText(m.nome.rotulo);
    fireEvent.change(campo, { target: { value: 'Alfa Dois' } });
    fireEvent.click(screen.getByRole('button', { name: m.salvarNome }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Alfa Dois' })).toBeInTheDocument();
    expect(atualizarProjeto.mock.calls[0]).toEqual(['p1', { nome: 'Alfa Dois' }]);
  });

  it('arquiva e depois oferece restaurar', async () => {
    obterProjeto.mockResolvedValue(dados());
    atualizarProjeto.mockResolvedValue(dados({ status: 'arquivado' }));
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: m.arquivar }));
    expect(await screen.findByRole('button', { name: m.restaurar })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent(m.arquivado);
    expect(atualizarProjeto.mock.calls[0]).toEqual(['p1', { arquivado: true }]);
  });

  it('projeto inexistente vira estado de erro com link de volta', async () => {
    obterProjeto.mockRejectedValue(new ErroApi('FORGE_NOT_FOUND', 'Projeto não encontrado.', {}, 404));
    renderizar();
    expect(await screen.findByRole('alert')).toHaveTextContent(m.naoEncontrado);
    expect(screen.getByRole('link', { name: m.voltar })).toHaveAttribute('href', '/');
  });

  it('erro genérico ao atualizar aparece como alerta', async () => {
    obterProjeto.mockResolvedValue(dados());
    atualizarProjeto.mockRejectedValue(new ErroApi('FORGE_OFFLINE', 'A API local não respondeu.'));
    renderizar();
    fireEvent.click(await screen.findByRole('button', { name: m.arquivar }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A API local não respondeu.');
  });

  it('distingue execução interrompida e encaminha para gerar novo plano antes de retomar', async () => {
    obterProjeto.mockResolvedValue(dados());
    listarRunsProjeto.mockResolvedValue({
      runs: [{
        id: 'r1', comandoId: 'instalar', cmd: 'npm', estado: 'interrompida', exitCode: null,
        iniciadoEm: '2026-09-02T00:00:00.000Z', terminadoEm: '2026-09-02T00:01:00.000Z', duracaoMs: 60000,
      }],
      total: 1,
    });
    renderizar();

    expect(await screen.findByText('Interrompido pelo reinício do Forge')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Gerar novo plano para retomar' })).toHaveAttribute('href', '/projetos/p1/wizard');
    expect(screen.getByText(/novo plano, revisão dos conflitos atuais e aprovação/)).toBeInTheDocument();
    expect(screen.getByText('Duração: 1 min 0 s')).toBeInTheDocument();
  });

  it('abre o log persistido do run e pagina sem repetir a consulta anterior', async () => {
    obterProjeto.mockResolvedValue(dados());
    listarRunsProjeto.mockResolvedValue({
      runs: [{
        id: 'r1', comandoId: 'instalar', cmd: 'npm', estado: 'falha', exitCode: 1,
        iniciadoEm: '2026-09-02T00:00:00.000Z', terminadoEm: '2026-09-02T00:01:00.000Z', duracaoMs: 60000,
      }],
      total: 1,
    });
    listarLogsRun.mockImplementation(async (_projetoId, runId, pagina) => ({
      runId,
      linhas: [{ id: pagina.deslocamento + 1, stream: 'stdout', linha: `linha ${pagina.deslocamento + 1}`, ts: '2026-09-02T00:00:00.000Z' }],
      paginacao: { limite: 50, deslocamento: pagina.deslocamento, total: 51, temMais: pagina.deslocamento === 0 },
      semLogsPersistidos: false,
      aviso: null,
    }));
    renderizar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver log' }));
    expect(await screen.findByRole('log')).toHaveTextContent('linha 1');
    fireEvent.click(screen.getByRole('button', { name: 'Próximas linhas' }));
    expect(await screen.findByRole('log')).toHaveTextContent('linha 51');
    expect(listarLogsRun).toHaveBeenLastCalledWith('p1', 'r1', { limite: 50, deslocamento: 50 });
    expect(await screen.findByRole('button', { name: 'Linhas anteriores' })).toBeInTheDocument();
  });

  it('explica quando a retenção deixou o run sem linhas persistidas', async () => {
    obterProjeto.mockResolvedValue(dados());
    listarRunsProjeto.mockResolvedValue({
      runs: [{
        id: 'r1', comandoId: 'instalar', cmd: 'npm', estado: 'sucesso', exitCode: 0,
        iniciadoEm: '2026-09-02T00:00:00.000Z', terminadoEm: '2026-09-02T00:01:00.000Z', duracaoMs: 60000,
      }],
      total: 1,
    });
    listarLogsRun.mockResolvedValue({
      runId: 'r1', linhas: [], paginacao: { limite: 50, deslocamento: 0, total: 0, temMais: false },
      semLogsPersistidos: true, aviso: 'O log pode ter sido removido pela retenção.',
    });
    renderizar();

    fireEvent.click(await screen.findByRole('button', { name: 'Ver log' }));
    expect(await screen.findByRole('note')).toHaveTextContent('removido pela retenção');
  });
});

describe('entrada do wizard', () => {
  it('sem nada respondido oferece começar, com progresso zerado', async () => {
    const base = dados();
    obterProjeto.mockResolvedValue({ ...base, blueprint: { ...base.blueprint, payload: { ...base.blueprint.payload, etapasConcluidas: [], assumidas: [] } } });
    renderizar();
    const link = await screen.findByRole('link', { name: m.comecar });
    expect(link).toHaveAttribute('href', '/projetos/p1/wizard');
    expect(await screen.findByText(m.progresso(0, 6))).toBeInTheDocument();
  });

  it('com etapas feitas oferece continuar e conta concluídas mais assumidas', async () => {
    const base = dados();
    obterProjeto.mockResolvedValue({
      ...base,
      blueprint: { ...base.blueprint, payload: { ...base.blueprint.payload, etapasConcluidas: ['identidade', 'escopo'], assumidas: ['design'] } },
    });
    renderizar();
    expect(await screen.findByRole('link', { name: m.continuar })).toHaveAttribute('href', '/projetos/p1/wizard');
    expect(await screen.findByText(m.progresso(3, 6))).toBeInTheDocument();
  });

  it('projeto arquivado não oferece o wizard', async () => {
    obterProjeto.mockResolvedValue(dados({ status: 'arquivado' }));
    renderizar();
    await screen.findByRole('button', { name: m.restaurar });
    expect(screen.queryByRole('link', { name: m.comecar })).toBeNull();
    expect(screen.queryByRole('link', { name: m.continuar })).toBeNull();
  });
});

describe('caminho até o Studio', () => {
  it('a página do projeto leva ao Studio, com microtexto dizendo o que se faz lá', async () => {
    obterProjeto.mockResolvedValue(dados());
    renderizar();
    const link = await screen.findByRole('link', { name: mensagens.studio.abrir });
    expect(link).toHaveAttribute('href', '/projetos/p1/studio');
    expect(screen.getByText(mensagens.studio.micro)).toBeInTheDocument();
  });
});

describe('bloqueios na tela do projeto', () => {
  it('sem bloqueio diz que está livre, com bloqueio mostra a contagem', async () => {
    obterProjeto.mockResolvedValue(dados());
    const { unmount } = renderizar();
    expect(await screen.findByText(mensagens.regras.semBloqueios)).toBeInTheDocument();
    unmount();

    listarRegras.mockResolvedValue({ hits: [], bloqueios: 2, podeMaterializar: false });
    renderizar();
    expect(await screen.findByText(mensagens.regras.bloqueiosAbertos(2))).toBeInTheDocument();
  });
});
