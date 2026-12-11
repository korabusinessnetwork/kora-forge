import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import Carta, { resumirDiff } from './Carta.jsx';

const m = mensagens.autoforge;

const RODADA = {
  commitResumo: 'feat(ui): clareia o botao',
  diffEstatistica: 'src/App.jsx | 2 +-',
  testes: 'ok',
  build: 'ok',
};

describe('Carta', () => {
  it('começa pelo resumo em palavras simples e desce para o detalhe', () => {
    renderizarComProvedores(
      <Carta rodada={RODADA} resumo="O botão principal ficou mais claro e mais fácil de acertar." />,
    );
    const carta = screen.getByRole('region', { name: m.carta.oQueFoi });
    expect(within(carta).getByText('O botão principal ficou mais claro e mais fácil de acertar.')).toBeTruthy();
    expect(within(carta).getByText(m.carta.detalhes)).toBeTruthy();
    expect(within(carta).getByText('feat(ui): clareia o botao')).toBeTruthy();
    expect(within(carta).getByText(/src\/App.jsx/)).toBeTruthy();
    expect(within(carta).getByText('Testes: ok | Build: ok')).toBeTruthy();
  });

  it('sem resumo, usa o commit como o que foi feito, sem repetir', () => {
    renderizarComProvedores(<Carta rodada={RODADA} />);
    const carta = screen.getByRole('region', { name: m.carta.oQueFoi });
    expect(within(carta).getAllByText('feat(ui): clareia o botao').length).toBe(1);
  });

  it('sem commit nem resumo, diz que a rodada terminou sem commit', () => {
    renderizarComProvedores(<Carta rodada={{}} />);
    expect(screen.getByText(m.carta.semCommit)).toBeTruthy();
  });

  it('resume o diff na linha de total, sem as linhas de arquivo', () => {
    const estatistica = ' src/App.jsx | 2 +-\n 1 file changed, 1 insertion(+), 1 deletion(-)';
    expect(resumirDiff(estatistica)).toBe('1 file changed, 1 insertion(+), 1 deletion(-)');
    expect(resumirDiff('src/App.jsx | 2 +-')).toBe('src/App.jsx | 2 +-');
    expect(resumirDiff('')).toBe('');
  });
});
