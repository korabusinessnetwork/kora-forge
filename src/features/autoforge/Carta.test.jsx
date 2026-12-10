import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import Carta from './Carta.jsx';

const m = mensagens.autoforge;

describe('Carta', () => {
  it('mostra o commit, o diff e a verificação', () => {
    renderizarComProvedores(
      <Carta
        rodada={{
          commitResumo: 'feat(ui): clareia o botao',
          diffEstatistica: ' src/App.jsx | 2 +-',
          testes: 'ok',
          build: 'ok',
        }}
      />,
    );
    const carta = screen.getByRole('region', { name: m.carta.oQueFoi });
    expect(within(carta).getByText('feat(ui): clareia o botao')).toBeTruthy();
    expect(within(carta).getByText(/src\/App.jsx/)).toBeTruthy();
    expect(within(carta).getByText('Testes: ok | Build: ok')).toBeTruthy();
  });

  it('sem commit, diz que a rodada terminou sem commit', () => {
    renderizarComProvedores(<Carta rodada={{}} />);
    expect(screen.getByText(m.carta.semCommit)).toBeTruthy();
  });
});
