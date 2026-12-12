import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Guarda do design system: todo `var(--forge-*)` usado no front precisa existir em tokens.css.
// Um nome errado não quebra build nem teste de componente; o browser só ignora a declaração, e a
// tela perde a cor ou a transição em silêncio (foi assim com `--forge-muted` e
// `--forge-motion-rapido`).
const RAIZ = path.resolve('src');
const TOKENS = path.join(RAIZ, 'styles', 'tokens.css');

function arquivos(pasta) {
  return fs.readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = path.join(pasta, entrada.name);
    if (entrada.isDirectory()) return arquivos(caminho);
    return /\.(css|jsx?)$/.test(entrada.name) && !/\.test\./.test(entrada.name) ? [caminho] : [];
  });
}

const definidos = new Set(
  [...fs.readFileSync(TOKENS, 'utf8').matchAll(/(--forge-[a-z0-9-]+)\s*:/g)].map((achado) => achado[1]),
);

describe('tokens do Forge', () => {
  it('todo var(--forge-*) usado no front está definido em tokens.css', () => {
    const faltando = [];
    for (const arquivo of arquivos(RAIZ)) {
      const texto = fs.readFileSync(arquivo, 'utf8');
      // Custom property declarada no próprio arquivo (escopo local) também conta como definida.
      const locais = new Set([...texto.matchAll(/(--forge-[a-z0-9-]+)\s*:/g)].map((achado) => achado[1]));
      for (const [, nome] of texto.matchAll(/var\(\s*(--forge-[a-z0-9-]+)/g)) {
        if (!definidos.has(nome) && !locais.has(nome)) faltando.push(`${path.relative(RAIZ, arquivo)}: ${nome}`);
      }
    }
    expect(faltando).toEqual([]);
  });

  // `--forge-motion-*` já carrega duração E curva. Somar outra curva depois ("120ms ease-out
  // cubic-bezier(...)") invalida a declaração inteira, e a transição some sem aviso.
  it('nenhum var(--forge-motion-*) é seguido de uma segunda curva', () => {
    const duplicadas = [];
    for (const arquivo of arquivos(RAIZ).filter((caminho) => caminho.endsWith('.css'))) {
      const texto = fs.readFileSync(arquivo, 'utf8');
      if (/var\(--forge-motion-[a-z]+\)\s+(var\(--forge-ease|ease|linear|cubic-bezier|steps)/.test(texto)) {
        duplicadas.push(path.relative(RAIZ, arquivo));
      }
    }
    expect(duplicadas).toEqual([]);
  });
});
