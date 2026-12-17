import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import { obterRodadas } from '../../services/autoforge.js';
import estilosEscritorio from './escritorio.module.css';
import PaginaAgentesAutoForge from './PaginaAgentesAutoForge.jsx';

vi.mock('../../services/autoforge.js', () => ({
  obterRodadas: vi.fn(),
}));

const m = mensagens.autoforge;

beforeEach(() => {
  vi.clearAllMocks();
  obterRodadas.mockResolvedValue({
    rodadas: [{
      id: 'r1',
      branch: 'autoforge/r1',
      modo: 'melhoria',
      pedido: null,
      status: 'trabalhando',
      commitResumo: null,
      diffEstatistica: null,
      testes: null,
      build: null,
      erro: null,
      atualizarPrograma: false,
      criadoEm: '2026-12-10T12:00:00.000Z',
      atualizadoEm: '2026-12-10T12:00:00.000Z',
      atividadeEstado: 'disponivel',
      atividadeErro: null,
      subagentes: [{
        id: 'sub-1',
        papel: 'Implementação',
        tarefa: 'Atualizar o escritório',
        atividade: 'Editando arquivos',
        estado: 'trabalhando',
      }],
    }],
    atualizacaoPendente: false,
  });
});

describe('PaginaAgentesAutoForge', () => {
  it('consulta as rodadas locais quando o navegador está offline', async () => {
    const estavaOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      renderizarComProvedores(<PaginaAgentesAutoForge />, { rota: '/autoforge/agentes' });
      expect(await screen.findByText('Atualizar o escritório')).toBeTruthy();
      expect(obterRodadas).toHaveBeenCalledOnce();
    } finally {
      onlineManager.setOnline(estavaOnline);
    }
  });

  it('exibe o escritório ampliado e uma ação de retorno', async () => {
    renderizarComProvedores(<PaginaAgentesAutoForge />, { rota: '/autoforge/agentes' });

    expect(await screen.findByRole('heading', { name: m.escritorio.paginaAgentesTitulo })).toBeTruthy();
    expect(screen.getByRole('button', { name: m.escritorio.voltarAutoForge })).toBeTruthy();
    expect(await screen.findByText('Atualizar o escritório')).toBeTruthy();
    expect(screen.getByRole('img', { name: m.escritorio.descricaoPlanta }).parentElement)
      .toHaveClass(estilosEscritorio.expandido);
    expect(obterRodadas).toHaveBeenCalled();
  });
});
