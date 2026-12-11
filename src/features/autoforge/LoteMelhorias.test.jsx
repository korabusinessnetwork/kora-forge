import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import LoteMelhorias from './LoteMelhorias.jsx';

const m = mensagens.autoforge.lote;
const proposta = {
  id: 's1',
  loteId: 'l1',
  ordem: 1,
  tipo: 'UX',
  titulo: 'Explicar erros ao iniciar',
  justificativa: 'A tela não explica como retomar uma inicialização interrompida.',
  evidencias: [{ caminho: 'src/features/autoforge/PaginaAutoForge.jsx', referencia: 'erro', motivo: 'A mensagem não oferece próximo passo.' }],
  impactoEsperado: 'Reduzir tentativas sem orientação.',
  escopo: 'Ajustar as mensagens de erro da página.',
  criteriosAceite: ['O estado de erro mostra uma ação seguinte.'],
  risco: 'Baixo.',
  status: 'proposta',
  rodadaId: null,
  erro: null,
  criadoEm: '2026-12-11T12:00:00.000Z',
  atualizadoEm: '2026-12-11T12:00:00.000Z',
};
const lote = {
  id: 'l1',
  status: 'revisao',
  erro: null,
  propostas: [proposta],
  criadoEm: '2026-12-11T12:00:00.000Z',
  atualizadoEm: '2026-12-11T12:00:00.000Z',
};

describe('LoteMelhorias', () => {
  it('apresenta a proposta fundamentada e permite aprovar ou descartar sem executar', () => {
    const onAprovar = vi.fn();
    const onDescartar = vi.fn();
    const onExecutar = vi.fn();
    renderizarComProvedores(
      <LoteMelhorias
        lotes={[lote]}
        onGerar={vi.fn()}
        onAprovar={onAprovar}
        onDescartar={onDescartar}
        onExecutar={onExecutar}
      />,
    );

    expect(screen.getByRole('heading', { name: new RegExp(proposta.titulo) })).toBeTruthy();
    expect(screen.getByText(proposta.evidencias[0].caminho)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.acoes.executarDe(proposta.titulo) })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: m.acoes.aprovarDe(proposta.titulo) }));
    fireEvent.click(screen.getByRole('button', { name: m.acoes.descartarDe(proposta.titulo) }));

    expect(onAprovar).toHaveBeenCalledWith(lote.id, proposta.id);
    expect(onDescartar).toHaveBeenCalledWith(lote.id, proposta.id);
    expect(onExecutar).not.toHaveBeenCalled();
  });

  it('só oferece execução após aprovação e a mantém bloqueada durante outra tarefa', () => {
    const aprovada = { ...proposta, status: 'aprovada' };
    const onExecutar = vi.fn();
    const { rerender } = renderizarComProvedores(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [aprovada] }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDescartar={vi.fn()}
        onExecutar={onExecutar}
      />,
    );

    const executar = screen.getByRole('button', { name: m.acoes.executarDe(proposta.titulo) });
    expect(executar.disabled).toBe(false);
    fireEvent.click(executar);
    expect(onExecutar).toHaveBeenCalledWith(lote.id, proposta.id);

    rerender(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [aprovada] }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDescartar={vi.fn()}
        onExecutar={onExecutar}
        bloqueado
      />,
    );
    expect(screen.getByRole('button', { name: m.acoes.executarDe(proposta.titulo) }).disabled).toBe(true);
  });

  it('proposta que falhou mostra o motivo e não oferece nova execução', () => {
    const falhada = {
      ...proposta,
      status: 'falhou',
      erro: 'Os testes falharam: server/modules/motorIa/servico.test.js > sobe o proxy de verdade',
    };
    renderizarComProvedores(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [falhada] }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDescartar={vi.fn()}
        onExecutar={vi.fn()}
      />,
    );

    expect(screen.getByText(/motorIa\/servico\.test\.js/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: m.acoes.executarDe(falhada.titulo) })).toBeNull();
    expect(screen.getByRole('button', { name: m.acoes.descartarDe(falhada.titulo) })).toBeTruthy();
  });
});
