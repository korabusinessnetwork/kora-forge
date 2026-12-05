import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { criarPastaTemporaria } from '../../testes/apoio.js';
import { caminhosRuntime, estadoRuntime, escolherPastaPython } from './runtime.js';

const pastas = [];
afterEach(() => {
  for (const p of pastas.splice(0)) fs.rmSync(p, { recursive: true, force: true });
});
function home() {
  const p = criarPastaTemporaria('kora-forge-rt-');
  pastas.push(p);
  return p;
}

describe('caminhos do runtime', () => {
  it('fica em <home>/runtime, com python e opencode separados, e dados em <home>/ia', () => {
    const c = caminhosRuntime('/h', 'win32');
    expect(c.runtime).toBe(path.join('/h', 'runtime'));
    expect(c.python).toBe(path.join('/h', 'runtime', 'python', 'python.exe'));
    expect(c.opencode).toBe(path.join('/h', 'runtime', 'opencode', 'opencode.exe'));
    expect(c.iaHome).toBe(path.join('/h', 'ia'));
  });

  it('em POSIX usa bin/python3 e opencode sem extensão', () => {
    const c = caminhosRuntime('/h', 'linux');
    expect(c.python).toBe(path.join('/h', 'runtime', 'python', 'bin', 'python3'));
    expect(c.opencode).toBe(path.join('/h', 'runtime', 'opencode', 'opencode'));
  });
});

describe('estado do runtime', () => {
  it('sem nada instalado, os dois faltam', () => {
    expect(estadoRuntime(home(), 'win32')).toEqual({ instalado: false, python: false, opencode: false });
  });

  it('com os dois binários presentes, está instalado', () => {
    const h = home();
    const c = caminhosRuntime(h, 'win32');
    for (const arquivo of [c.python, c.opencode]) {
      fs.mkdirSync(path.dirname(arquivo), { recursive: true });
      fs.writeFileSync(arquivo, '');
    }
    expect(estadoRuntime(h, 'win32')).toEqual({ instalado: true, python: true, opencode: true });
  });
});

describe('escolher a pasta real do Python instalado pelo uv', () => {
  it('ignora o atalho (junction) de versão menor e fica com a versão completa', () => {
    const entradas = [
      { nome: 'cpython-3.11-windows-x86_64-none', atalho: true },
      { nome: 'cpython-3.11.15-windows-x86_64-none', atalho: false },
      { nome: '.lock', atalho: false },
    ];
    expect(escolherPastaPython(entradas)).toBe('cpython-3.11.15-windows-x86_64-none');
  });

  it('sem candidata devolve null', () => {
    expect(escolherPastaPython([{ nome: 'cpython-3.11-x', atalho: true }])).toBeNull();
  });
});
