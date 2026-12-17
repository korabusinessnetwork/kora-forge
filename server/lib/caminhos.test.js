import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, it, expect, afterEach } from 'vitest';
import { resolverNoWorkspace, resolverNaRaizCanonica, canonizar, diretorioDeExecucao, garantirDentro, inspecionar } from './caminhos.js';

const raiz = path.resolve('/ws');
const temporarias = [];
function pasta() {
  const p = fs.mkdtempSync(path.join(os.tmpdir(), 'kora-forge-caminho-'));
  temporarias.push(p);
  return p;
}
afterEach(() => {
  while (temporarias.length > 0) fs.rmSync(temporarias.pop(), { recursive: true, force: true });
});

describe('resolverNoWorkspace', () => {
  it('resolve caminho relativo dentro da raiz', () => {
    expect(resolverNoWorkspace(raiz, 'docs/00_VISAO/README.md')).toBe(path.join(raiz, 'docs/00_VISAO/README.md'));
    expect(resolverNoWorkspace(raiz, 'CLAUDE.md')).toBe(path.join(raiz, 'CLAUDE.md'));
  });

  it.each([
    ['sobe com ../', '../fora.md'],
    ['sobe no meio', 'docs/../../fora.md'],
    ['sobe com barra invertida', '..\\fora.md'],
    ['absoluto posix', '/etc/passwd'],
    ['absoluto windows', 'C:\\Windows\\System32\\drivers\\etc\\hosts'],
    ['vazio', ''],
    ['só espaço', '   '],
  ])('recusa %s', (_rotulo, relativo) => {
    let erro;
    try { resolverNoWorkspace(raiz, relativo); } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
  });

  it('recusa caminho que só parece estar dentro da raiz', () => {
    let erro;
    try { garantirDentro(raiz, path.resolve('/ws-outro/arquivo.md')); } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
    expect(garantirDentro(raiz, path.join(raiz, 'a', 'b'))).toBe(path.join(raiz, 'a', 'b'));
  });
});

describe('resolverNaRaizCanonica', () => {
  const codigoDe = (fn) => {
    try { fn(); } catch (erro) { return erro?.codigo; }
    return null;
  };

  it('junta as partes sob a raiz canônica', () => {
    expect(resolverNaRaizCanonica(raiz, 'alvo', 'docs/README.md')).toBe(path.join(raiz, 'alvo', 'docs', 'README.md'));
    expect(resolverNaRaizCanonica(raiz, 'alvo')).toBe(path.join(raiz, 'alvo'));
  });

  it.each([
    ['sobe numa parte que path.join esconderia', ['alvo', '../fora.md']],
    ['sobe com barra invertida', ['alvo', '..\\fora.md']],
    ['nome do projeto é ..', ['..', 'arquivo.md']],
    ['parte absoluta', ['alvo', 'C:\\Windows\\win.ini']],
    ['parte vazia', ['alvo', '']],
    ['sem partes', []],
    ['parte que resolve para a própria raiz', ['.']],
  ])('recusa %s', (_rotulo, partes) => {
    expect(codigoDe(() => resolverNaRaizCanonica(raiz, ...partes))).toBe('FORGE_PATH_FORBIDDEN');
  });

  it('recusa raiz relativa', () => {
    expect(codigoDe(() => resolverNaRaizCanonica('ws', 'alvo'))).toBe('FORGE_PATH_FORBIDDEN');
  });

  // TOCTOU: a raiz do projeto é validada, depois vira junction para fora. Recanonizar a raiz do
  // projeto a cada chamada seguia o link e aprovava; ancorado no workspace canônico, recusa.
  it('recusa quando a pasta do projeto vira junction para fora depois de validada', (contexto) => {
    const ws = pasta();
    const fora = pasta();
    const projeto = path.join(ws, 'alvo');
    fs.mkdirSync(projeto);
    const wsCanonico = canonizar(ws);
    expect(resolverNaRaizCanonica(wsCanonico, 'alvo', 'docs')).toBe(path.join(wsCanonico, 'alvo', 'docs'));

    fs.rmSync(projeto, { recursive: true });
    try {
      fs.symlinkSync(fora, projeto, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (erro) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(erro.code)) contexto.skip();
      throw erro;
    }

    // A validação antiga, relativa à raiz do projeto, passa: é exatamente a falha corrigida.
    expect(() => resolverNoWorkspace(projeto, 'docs')).not.toThrow();
    expect(codigoDe(() => resolverNaRaizCanonica(wsCanonico, 'alvo', 'docs'))).toBe('FORGE_PATH_FORBIDDEN');
    expect(codigoDe(() => resolverNaRaizCanonica(wsCanonico, 'alvo'))).toBe('FORGE_PATH_FORBIDDEN');
  });
});

describe('inspecionar', () => {
  it('devolve null para arquivo que não existe e o stat para arquivo comum', () => {
    const base = pasta();
    expect(inspecionar(base, path.join(base, 'nao-existe'))).toBeNull();
    fs.writeFileSync(path.join(base, 'a.md'), 'oi');
    expect(inspecionar(base, path.join(base, 'a.md')).isFile()).toBe(true);
  });

  // O link aponta para **pasta**, e no Windows usa junction. Symlink de arquivo no Windows exige
  // elevacao ou Modo de Desenvolvedor, e junction nao exige nada; o `lstat` reporta os dois como
  // link, entao o controle testado (C4: seguir o link e recusar o que sai da raiz) e o mesmo.
  // Testar isso no ambiente primario vale mais que testar com arquivo (restricao T-02).
  const TIPO_DE_LINK = process.platform === 'win32' ? 'junction' : 'dir';

  it('aceita link que aponta para dentro e recusa o que aponta para fora', () => {
    const base = pasta();
    const fora = pasta();
    fs.mkdirSync(path.join(base, 'real'));
    fs.mkdirSync(path.join(fora, 'segredo'));
    fs.symlinkSync(path.join(base, 'real'), path.join(base, 'dentro.link'), TIPO_DE_LINK);
    fs.symlinkSync(path.join(fora, 'segredo'), path.join(base, 'fora.link'), TIPO_DE_LINK);

    expect(inspecionar(base, path.join(base, 'dentro.link')).isDirectory()).toBe(true);
    let erro;
    try { inspecionar(base, path.join(base, 'fora.link')); } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
  });

  it('recusa caminho inexistente sob ancestral que aponta para fora e aceita ancestral interno', (contexto) => {
    const base = pasta();
    const fora = pasta();
    const interno = path.join(base, 'real');
    const destinoInterno = path.join(base, 'dentro.link');
    const destinoExterno = path.join(base, 'fora.link');
    fs.mkdirSync(interno);
    fs.mkdirSync(path.join(fora, 'real'));

    try {
      fs.symlinkSync(interno, destinoInterno, TIPO_DE_LINK);
      fs.symlinkSync(path.join(fora, 'real'), destinoExterno, TIPO_DE_LINK);
    } catch (erro) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(erro.code)) contexto.skip();
      throw erro;
    }

    expect(resolverNoWorkspace(base, path.join('dentro.link', 'novo', 'arquivo.md')))
      .toBe(path.join(base, 'dentro.link', 'novo', 'arquivo.md'));
    let erro;
    try {
      resolverNoWorkspace(base, path.join('fora.link', 'novo', 'arquivo.md'));
    } catch (falha) {
      erro = falha;
    }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
  });
});

describe('diretorioDeExecucao', () => {
  // Nome curto 8.3 do Windows, obtido pelo próprio cmd (Node não expõe GetShortPathName).
  function nomeCurto(longo) {
    const saida = spawnSync('cmd.exe', ['/d', '/c', `for %I in ("${longo}") do @echo %~sI`], { encoding: 'utf8', shell: false, windowsVerbatimArguments: true });
    return saida.status === 0 ? saida.stdout.trim() : longo;
  }

  it('devolve o caminho como veio quando a pasta não existe', () => {
    const inexistente = path.join(pasta(), 'nao-existe');
    expect(diretorioDeExecucao(inexistente, path.dirname(inexistente))).toBe(inexistente);
  });

  it('devolve o caminho real de uma pasta que existe', () => {
    const base = pasta();
    expect(diretorioDeExecucao(base, path.dirname(base))).toBe(fs.realpathSync.native(base));
  });

  it.runIf(process.platform === 'win32')('troca o nome curto 8.3 pelo nome longo', (contexto) => {
    const longo = path.join(fs.realpathSync.native(pasta()), 'pasta com nome longo do projeto');
    fs.mkdirSync(longo);
    const curto = nomeCurto(longo);
    // Volume sem nomes 8.3 não tem o que provar aqui.
    if (curto === longo) return contexto.skip();
    expect(curto).not.toBe(longo);
    expect(diretorioDeExecucao(curto, path.dirname(curto))).toBe(longo);
  });

  it('recusa quando o caminho real sai da raiz, como numa junction trocada depois da validação', () => {
    const ws = pasta();
    const fora = pasta();
    const projeto = path.join(ws, 'projeto');
    fs.symlinkSync(fora, projeto, 'junction');
    let erro;
    try { diretorioDeExecucao(projeto, ws); } catch (falha) { erro = falha; }
    expect(erro?.codigo).toBe('FORGE_PATH_FORBIDDEN');
  });
});
