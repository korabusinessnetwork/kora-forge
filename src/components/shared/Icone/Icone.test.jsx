import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import Icone, { NOMES_DE_ICONE } from './Icone.jsx';

describe('Icone', () => {
  it('é decorativo por padrão: escondido do leitor de tela', () => {
    const { container } = render(<Icone nome="chat" />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
  });

  it('com rótulo vira imagem com nome acessível', () => {
    const { getByRole } = render(<Icone nome="alerta" rotulo="Atenção" />);
    expect(getByRole('img', { name: 'Atenção' })).toBeInTheDocument();
  });

  it('nome desconhecido não desenha nada em vez de quebrar a tela', () => {
    const { container } = render(<Icone nome="nao-existe" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('todo ícone do conjunto desenha ao menos um traço', () => {
    for (const nome of NOMES_DE_ICONE) {
      const { container, unmount } = render(<Icone nome={nome} />);
      expect(container.querySelectorAll('path').length).toBeGreaterThan(0);
      unmount();
    }
  });
});
