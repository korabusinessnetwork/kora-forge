import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { Route, Routes } from 'react-router-dom';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';

vi.mock('../../services/autoforge.js', () => ({
  aprovarPropostaLote: vi.fn(),
  obterRodadas: vi.fn(),
  criarRodada: vi.fn(),
  desaprovarPropostaLote: vi.fn(),
  descartarPropostaLote: vi.fn(),
  executarPropostaLote: vi.fn(),
  executarSelecionadasLote: vi.fn(),
  gerarLoteAutoForge: vi.fn(),
  obterEstadoCicloAutoForge: vi.fn(),
  obterLog: vi.fn(),
  aprovarRodada: vi.fn(),
  descartarRodada: vi.fn(),
  solicitarAtualizacaoAutoForge: vi.fn(),
}));

import { obterRodadas, obterEstadoCicloAutoForge, criarRodada, obterLog, aprovarRodada, descartarRodada, gerarLoteAutoForge, solicitarAtualizacaoAutoForge } from '../../services/autoforge.js';
import PaginaAutoForge from './PaginaAutoForge.jsx';
import PaginaAgentesAutoForge from './PaginaAgentesAutoForge.jsx';

const m = mensagens.autoforge;

const RODADA = {
  id: 'r1',
  branch: 'autoforge/r1',
  modo: 'melhoria',
  pedido: null,
  status: 'revisao',
  commitResumo: 'feat(ui): clareia o botao',
  diffEstatistica: 'src/App.jsx | 2 +-',
  testes: 'ok',
  build: 'ok',
  erro: null,
  atualizarPrograma: false,
  criadoEm: '2026-12-09T12:00:00.000Z',
  atualizadoEm: '2026-12-09T12:10:00.000Z',
  atividadeEstado: 'disponivel',
  atividadeErro: null,
  subagentes: [],
};

const ESTADO_CICLO = {
  status: 'bloqueado',
  motivoCodigo: 'FORGE_CICLO_INDISPONIVEL',
  controles: [{ id: 'isolamento', rotulo: 'Ambiente isolado do sistema operacional', criterio: 12, atendido: false }],
  historico: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  obterRodadas.mockResolvedValue({ rodadas: [RODADA], atualizacaoPendente: false });
  obterEstadoCicloAutoForge.mockResolvedValue(ESTADO_CICLO);
  obterLog.mockResolvedValue({ texto: 'linha do log' });
  criarRodada.mockResolvedValue({ ...RODADA, id: 'r2', status: 'trabalhando' });
  aprovarRodada.mockResolvedValue({ rodada: { ...RODADA, status: 'aprovada' }, reiniciar: true });
  descartarRodada.mockResolvedValue({ ...RODADA, status: 'descartada' });
  solicitarAtualizacaoAutoForge.mockResolvedValue({ solicitado: true });
});

describe('PaginaAutoForge', () => {
  it('mantém o início bloqueado enquanto consulta o estado', () => {
    obterEstadoCicloAutoForge.mockReturnValueOnce(new Promise(() => {}));
    renderizarComProvedores(<PaginaAutoForge />);
    const secao = screen.getByRole('region', { name: m.ciclo.titulo });
    expect(within(secao).getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);
    expect(within(secao).getByText(mensagens.estados.carregando)).toBeTruthy();
  });

  it('mostra o ciclo bloqueado e explica por que não pode iniciar', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    const botao = screen.getByRole('button', { name: m.ciclo.iniciar });
    expect(botao.disabled).toBe(true);
    expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();
    expect(botao.getAttribute('aria-describedby')).toBe('estado-ciclo-autoforge');
    expect(screen.getByText('Ambiente isolado do sistema operacional')).toBeTruthy();
    expect(screen.getByText(m.ciclo.historico.vazio)).toBeTruthy();
  });

  it('lista as tentativas com falha com ideia, etapa, resumo e log local', async () => {
    obterEstadoCicloAutoForge.mockResolvedValue({
      ...ESTADO_CICLO,
      historico: [{
        id: 't1', cicloId: 'c1', ideia: 'Melhorar o menu', tentativa: 2, estado: 'falha', etapa: 'testes',
        codigo: 'FORGE_TESTES', resumo: 'npm test falhou', logRef: 'ciclo-1/t2.log', criadoEm: '2026-12-16T10:00:00.000Z', encerradoEm: '2026-12-16T10:01:00.000Z',
      }],
    });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText('Melhorar o menu')).toBeTruthy();
    expect(screen.getByText(m.ciclo.historico.tentativa(2, 'falha'))).toBeTruthy();
    expect(screen.getByText(m.ciclo.historico.etapa('testes'))).toBeTruthy();
    expect(screen.getByText('npm test falhou')).toBeTruthy();
    expect(screen.getByText(m.ciclo.historico.log('ciclo-1/t2.log'))).toBeTruthy();
  });

  it('consulta o servidor local mesmo quando o navegador informa estar offline', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();
      expect(obterEstadoCicloAutoForge).toHaveBeenCalledOnce();
      expect(screen.getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('informa falha e permite nova consulta offline quando o servidor local está indisponível', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    obterEstadoCicloAutoForge.mockRejectedValueOnce(new Error('Servidor indisponível'));
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      expect(await screen.findByText(/Servidor indisponível/)).toBeTruthy();
      const secao = screen.getByRole('region', { name: m.ciclo.titulo });
      fireEvent.click(within(secao).getByRole('button', { name: mensagens.estados.tentarDeNovo }));
      expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();
      expect(obterEstadoCicloAutoForge).toHaveBeenCalledTimes(2);
      expect(screen.getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('carrega rodadas e logs e cria uma rodada com o navegador offline', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      expect(await screen.findByText(new RegExp(m.status.revisao))).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: m.carta.abrir }));
      expect(await screen.findByText('linha do log')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: m.nova }));
      await waitFor(() => expect(criarRodada).toHaveBeenCalledOnce());
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('informa falha de aprovação offline sem executá-la após reconectar', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    aprovarRodada.mockRejectedValueOnce(new Error('Servidor local indisponível'));
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      fireEvent.click(await screen.findByRole('button', { name: m.aprovar }));
      expect(await screen.findByText('Servidor local indisponível')).toBeTruthy();
      expect(aprovarRodada).toHaveBeenCalledTimes(1);
      await act(async () => { onlineManager.setOnline(true); });
      expect(aprovarRodada).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('informa falha ao gerar lote offline em vez de enfileirar a ação', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    gerarLoteAutoForge.mockRejectedValueOnce(new Error('Servidor local indisponível'));
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      expect(await screen.findByText(new RegExp(m.status.revisao))).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: m.lote.gerar }));
      expect(await screen.findByText('Servidor local indisponível')).toBeTruthy();
      await act(async () => { onlineManager.setOnline(true); });
      expect(gerarLoteAutoForge).toHaveBeenCalledTimes(1);
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('informa falha ao carregar o log offline e permite tentar de novo', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    obterLog.mockRejectedValueOnce(new Error('Log indisponível'));
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      fireEvent.click(await screen.findByRole('button', { name: m.carta.abrir }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Log indisponível');
      fireEvent.click(screen.getByRole('button', { name: mensagens.estados.tentarDeNovo }));
      expect(await screen.findByText('linha do log')).toBeTruthy();
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('não mostra lotes vazios quando a consulta local falha offline', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    obterRodadas.mockRejectedValueOnce(new Error('Lista indisponível'));
    try {
      renderizarComProvedores(<PaginaAutoForge />);
      const secao = screen.getByRole('region', { name: m.lote.titulo });
      expect(await within(secao).findByRole('alert')).toHaveTextContent('Lista indisponível');
      expect(within(secao).queryByText(m.lote.vazio)).toBeNull();
      expect(within(secao).queryByText(m.lote.producao.vazio)).toBeNull();
      fireEvent.click(within(secao).getByRole('button', { name: mensagens.estados.tentarDeNovo }));
      expect(await within(secao).findByText(m.lote.vazio)).toBeTruthy();
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('mantém o início bloqueado quando a consulta falha e permite tentar de novo', async () => {
    obterEstadoCicloAutoForge.mockRejectedValueOnce(new Error('Erro de conexão'));
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(/Não foi possível consultar o estado do ciclo contínuo/)).toBeTruthy();
    expect(screen.getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);
    const secao = screen.getByRole('region', { name: m.ciclo.titulo });
    fireEvent.click(within(secao).getByRole('button', { name: mensagens.estados.tentarDeNovo }));
    expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();
    expect(screen.getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);
  });

  it('indica a nova consulta e impede repetição após erro com dados anteriores', async () => {
    let concluirConsulta;
    obterEstadoCicloAutoForge
      .mockResolvedValueOnce(ESTADO_CICLO)
      .mockRejectedValueOnce(new Error('Erro de conexão'))
      .mockImplementationOnce(() => new Promise((resolve) => { concluirConsulta = resolve; }));
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: m.nova }));
    const secao = screen.getByRole('region', { name: m.ciclo.titulo });
    const tentar = await within(secao).findByRole('button', { name: mensagens.estados.tentarDeNovo });
    fireEvent.click(tentar);
    await waitFor(() => expect(tentar.disabled).toBe(true));
    expect(tentar.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('button', { name: m.ciclo.iniciar }).disabled).toBe(true);

    await act(async () => concluirConsulta(ESTADO_CICLO));
    expect(await screen.findByText(m.ciclo.bloqueado)).toBeTruthy();
  });

  it('mostra a rodada em revisão e, ao abrir a mensagem, o resumo e o diff', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(new RegExp(m.status.revisao))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: m.carta.abrir }));
    expect(await screen.findByText(/autoforge\/r1/)).toBeTruthy();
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

  it('envia a melhoria escrita no campo', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    const campo = await screen.findByRole('textbox', { name: m.campoPedido.rotulo });
    fireEvent.change(campo, { target: { value: 'Melhore o retorno para o projeto.' } });
    fireEvent.click(screen.getByRole('button', { name: m.nova }));

    await waitFor(() => {
      expect(criarRodada).toHaveBeenCalledWith({
        modo: 'melhoria',
        pedido: 'Melhore o retorno para o projeto.',
      });
    });
  });

  it('a auditoria é uma opção do formulário e não envia o texto livre', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    fireEvent.change(await screen.findByRole('textbox', { name: m.campoPedido.rotulo }), {
      target: { value: 'texto que a auditoria deve ignorar' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: m.audit }));
    fireEvent.click(screen.getByRole('button', { name: m.nova }));

    await waitFor(() => {
      expect(criarRodada).toHaveBeenCalledWith({ modo: 'audit', pedido: null });
    });
  });

  it('mostra Atualizar programa só para merge aprovado com mudança pendente', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{ ...RODADA, status: 'aprovada', atualizarPrograma: true }],
      atualizacaoPendente: true,
    });
    renderizarComProvedores(<PaginaAutoForge />);

    fireEvent.click(await screen.findByRole('button', { name: m.atualizarPrograma }));
    await waitFor(() => expect(solicitarAtualizacaoAutoForge).toHaveBeenCalled());
    expect(await screen.findByText(m.atualizacaoSolicitada)).toBeTruthy();
  });

  it('mantém o botão de atualização visível pelo indicador global da API', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [RODADA],
      atualizacaoPendente: true,
    });
    renderizarComProvedores(<PaginaAutoForge />);

    expect(await screen.findByRole('button', { name: m.atualizarPrograma })).toBeTruthy();
  });

  it('não mostra Atualizar programa antes de uma mudança ser aprovada', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(new RegExp(m.status.revisao))).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.atualizarPrograma })).toBeNull();
  });

  it('mostra o pedido salvo junto da rodada', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{ ...RODADA, pedido: 'Melhore o fluxo de inicialização.' }],
      atualizacaoPendente: false,
    });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText(/Melhore o fluxo de inicialização/)).toBeTruthy();
  });

  it('pedido vindo de proposta do lote aparece legível, sem JSON cru', async () => {
    const pedido = JSON.stringify([{
      tipo: 'Qualidade de Código',
      titulo: 'Padronização dos JSONs de regras',
      justificativa: 'As chaves aparecem em ordens diferentes.',
      evidencias: [{ caminho: 'regras/base.json', referencia: 'linha 4', motivo: 'chave fora de ordem' }],
      impactoEsperado: 'Diffs menores.',
    }]);
    obterRodadas.mockResolvedValue({ rodadas: [{ ...RODADA, pedido }], atualizacaoPendente: false });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText('Padronização dos JSONs de regras')).toBeTruthy();
    expect(screen.getByText('Qualidade de Código')).toBeTruthy();
    expect(screen.getByText('As chaves aparecem em ordens diferentes.')).toBeTruthy();
    expect(screen.getByText('regras/base.json').tagName).toBe('CODE');
    expect(screen.queryByText(/"titulo"/)).toBeNull();
  });

  it('abre o log da rodada em andamento sem clique, para acompanhar ao vivo', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{
        ...RODADA,
        status: 'trabalhando',
        commitResumo: null,
        diffEstatistica: null,
        testes: null,
        build: null,
        subagentes: [{
          id: 'sub-1',
          papel: 'Implementação',
          tarefa: 'Atualizar tela do escritório',
          atividade: 'Criando a cena',
          estado: 'trabalhando',
        }],
      }],
      atualizacaoPendente: false,
    });
    obterLog.mockResolvedValue({ texto: 'bash: npm test' });
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByText('bash: npm test')).toBeTruthy();
    expect(obterLog).toHaveBeenCalledWith('r1');
  });

  it('abre o escritório ampliado em página própria e permite voltar ao AutoForge', async () => {
    obterRodadas.mockResolvedValue({
      rodadas: [{
        ...RODADA,
        status: 'trabalhando',
        subagentes: [{
          id: 'sub-1',
          papel: 'Implementação',
          tarefa: 'Atualizar tela do escritório',
          atividade: 'Criando a cena',
          estado: 'trabalhando',
        }],
      }],
      atualizacaoPendente: false,
    });
    renderizarComProvedores(
      <Routes>
        <Route path="/autoforge" element={<PaginaAutoForge />} />
        <Route path="/autoforge/agentes" element={<PaginaAgentesAutoForge />} />
      </Routes>,
      { rota: '/autoforge' },
    );

    fireEvent.click(await screen.findByRole('button', { name: m.escritorio.verAgentes }));
    expect(await screen.findByRole('heading', { name: m.escritorio.paginaAgentesTitulo })).toBeTruthy();
    expect(screen.getByText('Atualizar tela do escritório')).toBeTruthy();
    expect(within(screen.getByTestId('cartao-subagente')).getByText(m.escritorio.estados.trabalhando)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: m.escritorio.voltarAutoForge }));
    expect(await screen.findByRole('heading', { name: m.titulo })).toBeTruthy();
  });

  it('atualiza as rodadas a cada dois segundos enquanto há uma rodada ativa', async () => {
    vi.useFakeTimers();
    obterRodadas.mockResolvedValue({
      rodadas: [{ ...RODADA, status: 'trabalhando' }],
      atualizacaoPendente: false,
    });

    try {
      renderizarComProvedores(<PaginaAutoForge />);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(obterRodadas).toHaveBeenCalledTimes(1);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(obterRodadas).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('abrir a mensagem da caixa de correio mostra o que foi feito e o recado', async () => {
    renderizarComProvedores(<PaginaAutoForge />);
    expect(await screen.findByRole('button', { name: m.escritorio.verAgentes })).toBeTruthy();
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
    obterRodadas.mockResolvedValue({ rodadas: [], atualizacaoPendente: false });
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
      atualizacaoPendente: false,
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
