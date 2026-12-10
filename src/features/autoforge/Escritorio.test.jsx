import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import Escritorio from './Escritorio.jsx';

const m = mensagens.autoforge;

describe('Escritorio', () => {
  it('com rodada, conta há quanto tempo ela trabalha', () => {
    renderizarComProvedores(
      <Escritorio rodada={{ id: 'r1', criadoEm: new Date(Date.now() - 3 * 60_000).toISOString() }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('r1');
    expect(screen.getByRole('status')).toHaveTextContent('3 min');
  });

  it('sem rodada, mostra o escritório vazio', () => {
    renderizarComProvedores(<Escritorio />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.vazio);
  });
});
