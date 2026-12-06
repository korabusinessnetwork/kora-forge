import { describe, it, expect } from 'vitest';
import { dividirBlocos } from './blocos.js';

describe('dividir texto em blocos de texto e código', () => {
  it('texto simples vira um bloco de texto', () => {
    expect(dividirBlocos('olá')).toEqual([{ tipo: 'texto', conteudo: 'olá' }]);
  });
  it('separa o bloco de código cercado por crases, com a linguagem', () => {
    expect(dividirBlocos('antes\n```js\nconst a = 1;\n```\ndepois')).toEqual([
      { tipo: 'texto', conteudo: 'antes\n' },
      { tipo: 'codigo', lingua: 'js', conteudo: 'const a = 1;' },
      { tipo: 'texto', conteudo: '\ndepois' },
    ]);
  });
  it('bloco aberto durante o streaming continua sendo código', () => {
    expect(dividirBlocos('```py\nprint(1)')).toEqual([{ tipo: 'codigo', lingua: 'py', conteudo: 'print(1)' }]);
  });
  it('texto vazio não gera bloco', () => {
    expect(dividirBlocos('')).toEqual([]);
  });
});
