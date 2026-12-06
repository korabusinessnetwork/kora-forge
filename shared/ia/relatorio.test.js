import { describe, it, expect } from 'vitest';
import { agregarLogs } from './relatorio.js';

const proxy = [
  { ts: '2026-12-05T10:00:00', area: 'backend', provedor: 'groq', modelo: 'groq/a', status: 'ok', seg: 2 },
  { ts: '2026-12-05T10:01:00', area: 'backend', provedor: 'groq', modelo: 'groq/a', status: 'ok', seg: 4 },
  { ts: '2026-12-05T10:02:00', area: 'frontend', provedor: 'gemini', modelo: 'gemini/b', status: 'erro', tipo: 'cota-diaria', seg: 0.3 },
];
const acoes = [
  { ts: '2026-12-05T10:00:00', projeto: 'Loja', ferramenta: 'bash', status: 'ok' },
  { ts: '2026-12-05T10:00:05', projeto: 'Loja', ferramenta: 'bash', status: 'erro', erro: 'No module named pytest' },
  { ts: '2026-12-05T10:00:09', projeto: 'Site', ferramenta: 'write', status: 'ok' },
];

describe('agregar os logs do motor', () => {
  const r = agregarLogs({ proxy, acoes });
  it('totaliza chamadas e ações com as falhas', () => {
    expect(r.chamadas).toEqual({ total: 3, falhas: 1 });
    expect(r.acoes).toEqual({ total: 3, falhas: 1 });
  });
  it('agrupa por provedor com tempo médio dos sucessos e tipos de falha', () => {
    expect(r.porProvedor).toEqual([
      { provedor: 'groq', chamadas: 2, falhas: 0, tempoMedio: 3, tiposFalha: {} },
      { provedor: 'gemini', chamadas: 1, falhas: 1, tempoMedio: null, tiposFalha: { 'cota-diaria': 1 } },
    ]);
  });
  it('agrupa as ações por projeto', () => {
    expect(r.porProjeto).toEqual([
      { projeto: 'Loja', acoes: 2, falhas: 1 },
      { projeto: 'Site', acoes: 1, falhas: 0 },
    ]);
  });
  it('sem logs devolve tudo zerado', () => {
    expect(agregarLogs({ proxy: [], acoes: [] })).toEqual({ chamadas: { total: 0, falhas: 0 }, acoes: { total: 0, falhas: 0 }, porProvedor: [], porProjeto: [] });
  });
});
