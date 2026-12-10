import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Design from './Design.jsx';
import { mensagens } from '../../../mensagens.js';
import { TOKENS_PADRAO } from '@shared/schemas/design.js';

const m = mensagens.wizard.passos.design;

function montar(estadoDesign) {
  return render(<MemoryRouter><Design projeto={{ id: 'p1' }} estadoDesign={estadoDesign} /></MemoryRouter>);
}

// Design salvo mínimo para testes
const designSalvo = {
  versao: 3,
  payload: {
    tokens: TOKENS_PADRAO,
    catalogo: { versao: 1 },
    paginas: [],
  },
  pendencias: [],
  ativo: true,
  criadoEm: '2024-01-01T00:00:00.000Z',
};

describe('etapa Design', () => {
  it('leva ao Studio e explica o próximo passo', () => {
    montar({ isSuccess: true, data: null });
    expect(screen.getByRole('link', { name: m.abrir })).toHaveAttribute('href', '/projetos/p1/studio');
    expect(screen.getByText(m.proximo)).toBeInTheDocument();
  });

  it('expõe os estados do documento sem esconder o caminho padrão', () => {
    const { rerender } = montar({ isPending: true, data: undefined });
    expect(screen.getByRole('status')).toHaveTextContent(m.carregando);
    rerender(<MemoryRouter><Design projeto={{ id: 'p1' }} estadoDesign={{ isSuccess: true, data: null }} /></MemoryRouter>);
    expect(screen.getByText(m.padrao)).toBeInTheDocument();
    rerender(<MemoryRouter><Design projeto={{ id: 'p1' }} estadoDesign={{ isSuccess: true, data: { versao: 2 } }} /></MemoryRouter>);
    expect(screen.getByText(m.salvo(2))).toBeInTheDocument();
  });

  it('mostra preview com padrão Kora quando não há design salvo', () => {
    montar({ isSuccess: true, data: null });
    expect(screen.getByText(m.preview.titulo)).toBeInTheDocument();
    expect(screen.getByText(m.preview.usandoPadrao)).toBeInTheDocument();
    expect(screen.getByText(m.preview.textoAmostra)).toBeInTheDocument();
    // Verifica se as cores do padrão estão no estilo inline
    const preview = screen.getByText(m.preview.titulo).closest('div');
    expect(preview).toHaveStyle({ '--preview-cor-fundo': TOKENS_PADRAO.cor.fundo });
    expect(preview).toHaveStyle({ '--preview-cor-acento': TOKENS_PADRAO.cor.acento });
  });

  it('mostra preview com design salvo e opção de voltar ao padrão', () => {
    montar({ isSuccess: true, data: designSalvo });
    expect(screen.getByText(m.preview.titulo)).toBeInTheDocument();
    expect(screen.getByText(m.preview.versaoSalva(3))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: m.preview.usarPadrao })).toBeInTheDocument();
    expect(screen.getByText(m.preview.textoAmostra)).toBeInTheDocument();
    // Verifica se as cores do design salvo estão no estilo inline
    const preview = screen.getByText(m.preview.titulo).closest('div');
    expect(preview).toHaveStyle({ '--preview-cor-fundo': TOKENS_PADRAO.cor.fundo });
    expect(preview).toHaveStyle({ '--preview-cor-acento': TOKENS_PADRAO.cor.acento });
  });

  it('mostra estado de carregamento', () => {
    montar({ isPending: true, data: undefined });
    expect(screen.getByRole('status')).toHaveTextContent(m.carregando);
  });

  it('mostra estado de erro graciosamente', () => {
    montar({ isError: true, data: undefined, error: new Error('falha') });
    expect(screen.getByRole('alert')).toHaveTextContent(m.erro);
  });
});
