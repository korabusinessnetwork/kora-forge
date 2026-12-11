import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  ehApiDoForge,
  ehFrontDoForge,
  lerConfiguracao,
  montarDiagnostico,
  portaOcupada,
  supervisionarForge,
  ARQUIVO_REINICIO,
  esperarPortasLivres,
} from './forge.mjs';

function resposta({ ok = true, json = vi.fn(), text = vi.fn() } = {}) {
  return { ok, json, text };
}

describe('execução do Forge', () => {
  it('porta livre retorna false', async () => {
    const soquete = new EventEmitter();
    soquete.destroy = vi.fn();
    queueMicrotask(() => soquete.emit('error', new Error('recusado')));

    await expect(portaOcupada(5173, { conectar: vi.fn(() => soquete) })).resolves.toBe(false);
  });

  it('porta ocupada retorna true', async () => {
    const soquete = new EventEmitter();
    soquete.destroy = vi.fn();
    queueMicrotask(() => soquete.emit('connect'));

    await expect(portaOcupada(5173, { conectar: vi.fn(() => soquete) })).resolves.toBe(true);
  });

  it('reconhece o front só pelo título e marcador da página do Forge', () => {
    expect(ehFrontDoForge('<title>KORA FORGE</title><script src="/src/main.jsx"></script>')).toBe(true);
    expect(ehFrontDoForge('<title>Outra página</title><script src="/src/main.jsx"></script>')).toBe(false);
  });

  it('reconhece a API pelo envelope e pelos dados específicos de health', async () => {
    const fetchImpl = vi.fn(async () => resposta({
      json: vi.fn(async () => ({ data: { versao: '0.1.0', workspace: { configurado: true } }, error: null, meta: {} })),
    }));

    await expect(ehApiDoForge(7337, 'a'.repeat(64), { fetchImpl })).resolves.toBe(true);
  });

  it('recusa API que não devolve o contrato do Forge', async () => {
    const fetchImpl = vi.fn(async () => resposta({
      json: vi.fn(async () => ({ data: { status: 'ok' }, error: null, meta: {} })),
    }));

    await expect(ehApiDoForge(7337, 'a'.repeat(64), { fetchImpl })).resolves.toBe(false);
  });

  it('diagnostica instância ativa, parcial e portas ocupadas por terceiros', () => {
    const instancia = { api: true, front: true };
    expect(montarDiagnostico(instancia, { api: true, front: true }).tipo).toBe('ativa');
    expect(montarDiagnostico({ api: true, front: false }, { api: false, front: false }).tipo).toBe('parcial');
    expect(montarDiagnostico({ api: false, front: false }, { api: true, front: false }).tipo).toBe('api-ocupada');
  });

  it('lerConfiguracao aceita porta configurada e desliga browser pela variável', () => {
    expect(lerConfiguracao({ env: { FORGE_PORT: '8123', FORGE_ABRIR_BROWSER: 'off' } }))
      .toMatchObject({ portaApi: 8123, abrirBrowser: false });
  });

  it('espera API e front liberarem antes de iniciar novamente', async () => {
    const tentativas = new Map();
    const conectar = vi.fn(({ port }) => {
      const soquete = new EventEmitter();
      soquete.destroy = vi.fn();
      const n = (tentativas.get(port) ?? 0) + 1;
      tentativas.set(port, n);
      queueMicrotask(() => soquete.emit(n === 1 ? 'connect' : 'error', new Error('porta livre')));
      return soquete;
    });

    await expect(esperarPortasLivres({ portaApi: 7337 }, {
      conectar,
      timeoutMs: 1000,
      intervaloMs: 1,
    })).resolves.toBe(true);
    expect(tentativas.get(5173)).toBe(2);
    expect(tentativas.get(7337)).toBe(2);
  });

  it('reinicia o grupo só depois do marcador e conserva spawn sem shell', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'kora-forge-supervisor-'));
    const pastaAutoForge = path.join(home, 'autoforge');
    fs.mkdirSync(pastaAutoForge);
    const arquivo = path.join(pastaAutoForge, ARQUIVO_REINICIO);
    const filhos = [];
    let segundoInicio;
    const spawnImpl = vi.fn((_arquivo, _args, opcoes) => {
      const filho = new EventEmitter();
      filho.pid = filhos.length + 10;
      filhos.push({ filho, opcoes });
      if (filhos.length === 2) segundoInicio();
      return filho;
    });
    const esperadoSegundo = new Promise((resolver) => { segundoInicio = resolver; });
    const conectar = vi.fn(() => {
      const soquete = new EventEmitter();
      soquete.destroy = vi.fn();
      queueMicrotask(() => soquete.emit('error', new Error('porta livre')));
      return soquete;
    });
    const supervisionado = supervisionarForge({ home, portaApi: 7337 }, {
      spawnImpl,
      conectar,
      intervaloMs: 5,
    });

    fs.writeFileSync(arquivo, 'solicitado');
    await new Promise((resolver) => setTimeout(resolver, 10));
    filhos[0].filho.emit('exit', 1, null);
    await esperadoSegundo;
    expect(spawnImpl).toHaveBeenCalledTimes(2);
    expect(filhos[0].opcoes.shell).toBe(false);
    expect(filhos[0].opcoes.env.KORA_FORGE_SUPERVISOR).toBe('1');
    expect(fs.existsSync(arquivo)).toBe(false);

    filhos[1].filho.emit('exit', 0, null);
    await expect(supervisionado).resolves.toBe(0);
    fs.rmSync(home, { recursive: true, force: true });
  });
});
