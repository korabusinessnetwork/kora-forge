import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Design from './Design.jsx';
import { mensagens } from '../../../mensagens.js';

const m = mensagens.wizard.passos.design;

function montar(estadoDesign) {
  return render(<MemoryRouter><Design projeto={{ id: 'p1' }} estadoDesign={estadoDesign} /></MemoryRouter>);
}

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
});
