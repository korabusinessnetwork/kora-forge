import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import Carta from './Carta.jsx';

const m = mensagens.autoforge;

describe('Carta', () => {
  it('mostra o que foi feito e o recado da IA', () => {
    renderizarComProvedores(
      <Carta
        rodada={{ commitResumo: 'feat(ui): clareia o botao' }}
        textoLog={'bash: npm test\n== npm test ==\nTest Files  1 passed'}
      />,
    );
    expect(screen.getByText('feat(ui): clareia o botao')).toBeTruthy();
    expect(screen.getByText(m.carta.semRecado)).toBeTruthy();
  });
});
