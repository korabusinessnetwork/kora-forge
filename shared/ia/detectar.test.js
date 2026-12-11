import { describe, it, expect } from 'vitest';
import { detectarProvedor, extrairChaves } from './detectar.js';

describe('detectar o provedor pelo formato da chave', () => {
  it.each([
    ['gsk_' + 'a'.repeat(40), 'groq'],
    ['AIza' + 'b'.repeat(35), 'gemini'],
    ['AQ.' + 'c'.repeat(30), 'gemini'],
    ['sk-or-v1-' + 'd'.repeat(40), 'openrouter'],
    ['csk-' + 'e'.repeat(30), 'cerebras'],
    ['github_pat_' + 'f'.repeat(40), 'github'],
    ['nvapi-' + 'g'.repeat(40), 'nvidia'],
    ['hf_' + 'h'.repeat(30), 'huggingface'],
    ['fw_' + 'i'.repeat(24), 'fireworks'],
    ['sk-ant-api03-' + 'j'.repeat(40), 'anthropic'],
  ])('%s -> %s', (chave, provedor) => {
    expect(detectarProvedor(chave)).toBe(provedor);
  });

  it('chave sem formato reconhecível devolve null', () => {
    expect(detectarProvedor('abc123def456ghi789jkl012mno345pq')).toBeNull();
  });
});

describe('extrair chaves de um texto colado', () => {
  it('aceita várias chaves separadas por linha, espaço ou vírgula', () => {
    const texto = `gsk_${'a'.repeat(40)}, AIza${'b'.repeat(35)}\n csk-${'c'.repeat(30)}`;
    expect(extrairChaves(texto).map((c) => c.provedor)).toEqual(['groq', 'gemini', 'cerebras']);
  });

  it('linhas VAR=valor de outro .env usam a variável para saber o provedor', () => {
    const texto = `MISTRAL_API_KEY=${'m'.repeat(32)}\nGROQ_API_KEY_2="gsk_${'x'.repeat(30)}"\nANTHROPIC_API_KEY=sk-ant-api03-${'y'.repeat(40)}\n# comentario\nOUTRA=valor`;
    expect(extrairChaves(texto)).toEqual([
      { valor: 'm'.repeat(32), provedor: 'mistral' },
      { valor: `gsk_${'x'.repeat(30)}`, provedor: 'groq' },
      { valor: `sk-ant-api03-${'y'.repeat(40)}`, provedor: 'anthropic' },
    ]);
  });

  it('ignora palavras curtas e repete a mesma chave uma vez só', () => {
    const chave = `gsk_${'a'.repeat(40)}`;
    expect(extrairChaves(`minha chave: ${chave} ${chave}`)).toEqual([{ valor: chave, provedor: 'groq' }]);
  });

  it('chave desconhecida vem com provedor null', () => {
    expect(extrairChaves('abc123def456ghi789jkl012mno345pq')).toEqual([{ valor: 'abc123def456ghi789jkl012mno345pq', provedor: null }]);
  });
});
