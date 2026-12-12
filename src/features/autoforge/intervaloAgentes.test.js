import { describe, expect, it } from 'vitest';
import { intervaloAgentes } from './intervaloAgentes.js';

describe('intervaloAgentes', () => {
  it('consulta a cada 2s com rodada trabalhando ou lote gerando', () => {
    expect(intervaloAgentes({ rodadas: [{ status: 'trabalhando' }], lotes: [] })).toBe(2000);
    expect(intervaloAgentes({ rodadas: [], lotes: [{ status: 'gerando' }] })).toBe(2000);
  });

  it('sem trabalho em andamento, consulta a cada 15s só para notar uma rodada nova', () => {
    expect(intervaloAgentes({ rodadas: [{ status: 'revisao' }], lotes: [{ status: 'revisao' }] })).toBe(15000);
    expect(intervaloAgentes(undefined)).toBe(15000);
  });
});
