import { describe, it, expect } from 'vitest';
import { calcularRanking } from './ranking.js';

describe('ranking de prioridade das chaves', () => {
  const r = calcularRanking({ contagem: { groq: 2 }, semCota: { openrouter: '21:00' } });

  it('lista todos os provedores do catálogo, com posição sequencial', () => {
    expect(r.length).toBe(19);
    expect(r.map((x) => x.posicao)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
  });

  it('ordena por categoria S, A, B, C e, dentro dela, por uso no plano', () => {
    const ordem = { S: 0, A: 1, B: 2, C: 3 };
    for (let i = 1; i < r.length; i += 1) expect(ordem[r[i].categoria]).toBeGreaterThanOrEqual(ordem[r[i - 1].categoria]);
    expect(r.slice(0, 2).map((x) => x.id).sort()).toEqual(['gemini', 'groq']);
  });

  it('mostra onde cada provedor é usado no plano, ignorando a fila auto', () => {
    const gemini = r.find((x) => x.id === 'gemini');
    expect(gemini.usos).toContain('frontend #1');
    expect(gemini.usos.some((u) => u.startsWith('auto'))).toBe(false);
  });

  it('marca reserva, visão, chaves cadastradas e cota esgotada', () => {
    expect(r.find((x) => x.id === 'ollama').reserva).toBe(true);
    expect(r.find((x) => x.id === 'ollama').visao).toBe(true);
    expect(r.find((x) => x.id === 'groq').visao).toBe(false);
    expect(r.find((x) => x.id === 'groq').chaves).toBe(2);
    expect(r.find((x) => x.id === 'openrouter').semCotaAte).toBe('21:00');
  });

  it('não sugere Anthropic no ranking de chaves para o motor gratuito', () => {
    expect(r.some((x) => x.id === 'anthropic')).toBe(false);
  });
});
