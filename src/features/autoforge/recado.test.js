import { describe, it, expect } from 'vitest';
import { recadoDoLog } from './recado.js';

describe('recadoDoLog', () => {
  it('pega a última fala da IA antes dos portões', () => {
    const log = [
      'read: src/App.jsx',
      '(passo concluído: tool-calls)',
      'Escolhi a acessibilidade do log.',
      '',
      'Mudei o aria-live e a trava de rolagem.',
      'Porque o log sumia do foco.',
      'Verifiquei com npm test.',
      '== npm test ==',
      'Test Files  1 passed',
    ].join('\n');
    expect(recadoDoLog(log)).toBe(
      ['Mudei o aria-live e a trava de rolagem.', 'Porque o log sumia do foco.', 'Verifiquei com npm test.'].join('\n'),
    );
  });

  it('sem fala da IA devolve vazio', () => {
    expect(recadoDoLog('bash: npm test\n== build falhou ==')).toBe('');
    expect(recadoDoLog('')).toBe('');
  });
});
