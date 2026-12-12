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
  it('apresenta a proposta e permite escolher ou excluir sem executar nada sozinho', () => {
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
    const escolher = screen.getByRole('checkbox', { name: m.acoes.escolherDe(proposta.titulo) });
    expect(escolher.checked).toBe(false);
    expect(screen.queryByRole('button', { name: m.acoes.executarDe(proposta.titulo) })).toBeNull();
    expect(screen.getByRole('button', { name: m.acoes.rodarEscolhidas(0) }).disabled).toBe(true);

    fireEvent.click(escolher);
    fireEvent.click(screen.getByRole('button', { name: m.acoes.excluirDe(proposta.titulo) }));

    expect(onAprovar).toHaveBeenCalledWith(lote.id, proposta.id);
    expect(onDescartar).toHaveBeenCalledWith(lote.id, proposta.id);
    expect(onExecutar).not.toHaveBeenCalled();
  });

  it('escolhida pode ser desmarcada, roda sozinha e entra na fila em ordem', () => {
    const aprovada = { ...proposta, status: 'aprovada' };
    const onDesaprovar = vi.fn();
    const onExecutar = vi.fn();
    const onExecutarSelecionadas = vi.fn();
    renderizarComProvedores(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [aprovada] }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDesaprovar={onDesaprovar}
        onDescartar={vi.fn()}
        onExecutar={onExecutar}
        onExecutarSelecionadas={onExecutarSelecionadas}
      />,
    );

    const escolher = screen.getByRole('checkbox', { name: m.acoes.escolherDe(proposta.titulo) });
    expect(escolher.checked).toBe(true);
    fireEvent.click(escolher);
    expect(onDesaprovar).toHaveBeenCalledWith(lote.id, proposta.id);

    fireEvent.click(screen.getByRole('button', { name: m.acoes.executarDe(proposta.titulo) }));
    expect(onExecutar).toHaveBeenCalledWith(lote.id, proposta.id);

    fireEvent.click(screen.getByRole('button', { name: m.acoes.rodarEscolhidas(1) }));
    expect(onExecutarSelecionadas).toHaveBeenCalledWith(lote.id);
  });

  it('trava tudo durante uma tarefa e avisa quando a fila está rodando', () => {
    const aprovada = { ...proposta, status: 'aprovada' };
    const { rerender } = renderizarComProvedores(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [aprovada] }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDescartar={vi.fn()}
        onExecutar={vi.fn()}
        bloqueado
      />,
    );
    expect(screen.getByRole('button', { name: m.acoes.executarDe(proposta.titulo) }).disabled).toBe(true);

    rerender(
      <LoteMelhorias
        lotes={[{ ...lote, propostas: [aprovada], emExecucao: true }]}
        onGerar={vi.fn()}
        onAprovar={vi.fn()}
        onDescartar={vi.fn()}
        onExecutar={vi.fn()}
        onExecutarSelecionadas={vi.fn()}
      />,
    );
    expect(screen.getByRole('checkbox', { name: m.acoes.escolherDe(proposta.titulo) }).disabled).toBe(true);
    expect(screen.getByRole('button', { name: m.acoes.rodarEscolhidas(1) }).disabled).toBe(true);
    expect(screen.getByText(m.avisos.rodandoSequencia)).toBeTruthy();
  });

  it('proposta que falhou mostra o motivo e só permite excluir', () => {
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
    expect(screen.queryByRole('checkbox', { name: m.acoes.escolherDe(falhada.titulo) })).toBeNull();
    expect(screen.queryByRole('button', { name: m.acoes.executarDe(falhada.titulo) })).toBeNull();
    expect(screen.getByRole('button', { name: m.acoes.excluirDe(falhada.titulo) })).toBeTruthy();
  });
});
