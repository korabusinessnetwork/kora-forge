import { describe, it, expect } from 'vitest';
import { resumoDoLog } from './resumo.js';

describe('resumoDoLog', () => {
  it('pega o parágrafo marcado, em uma linha só', () => {
    const log = [
      'bash: npm test',
      'RESUMO PARA O DONO:',
      'A tela de login ficou mais',
      'intuitiva, os campos explicam o que esperam.',
      '',
      '== npm test ==',
      'Test Files  1 passed',
    ].join('\n');
    expect(resumoDoLog(log)).toBe('A tela de login ficou mais intuitiva, os campos explicam o que esperam.');
  });

  it('sem o marcador, devolve vazio', () => {
    expect(resumoDoLog('bash: npm test\n== npm test ==')).toBe('');
    expect(resumoDoLog('')).toBe('');
  });

  it('ignora o que vem depois dos portões', () => {
    const log = 'RESUMO PARA O DONO:\nMudou a cor do botão.\n\n== npm run build ==\nRESUMO PARA O DONO:\nOutro.';
    expect(resumoDoLog(log)).toBe('Mudou a cor do botão.');
  });
});
