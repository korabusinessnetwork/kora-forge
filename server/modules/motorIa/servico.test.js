import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { abrirBanco } from '../../db/conexao.js';
import { migrar } from '../../db/migrar.js';
import { criarPastaTemporaria, apagarQuandoLiberar } from '../../testes/apoio.js';
import { PARAMETROS_SCRYPT_TESTE } from '../cofre/cripto.js';
import { criarServicoCofre } from '../cofre/servico.js';
import { garantirTemplatesIa, criarConexaoIa } from './conexoes.js';
import { caminhosRuntime, estadoRuntime } from './runtime.js';
import { criarServicoMotorIa } from './servico.js';

let db;
let home;
let cofre;
const pastas = [];

function processoFalso() {
  const p = new EventEmitter();
  p.pid = 4242;
  p.exitCode = null;
  p.signalCode = null;
  p.stdout = new EventEmitter();
  p.stderr = new EventEmitter();
  p.kill = () => true;
  return p;
}

function instalarRuntimeFalso(h) {
  const c = caminhosRuntime(h);
  for (const arquivo of [c.python, c.opencode]) {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, '');
  }
}

beforeEach(() => {
  db = abrirBanco(':memory:');
  migrar(db);
  home = criarPastaTemporaria('kora-forge-motor-');
  pastas.push(home);
  cofre = criarServicoCofre({ db, home, parametros: PARAMETROS_SCRYPT_TESTE });
  garantirTemplatesIa(db);
});
afterEach(async () => {
  db.close();
  // O processo real morre em árvore de forma assíncrona e segura a pasta por alguns ms (R-12).
  for (const p of pastas.splice(0)) await apagarQuandoLiberar(p, 50, 200);
});

function servico(extra = {}) {
  const chamadas = [];
  const gerar = [];
  const s = criarServicoMotorIa({
    db,
    home,
    cofre,
    criarProcesso: (arquivo, args, opcoes) => {
      chamadas.push({ arquivo, args, opcoes });
      return processoFalso();
    },
    gerarConfig: (env) => {
      gerar.push(env);
      return 0;
    },
    verificarSaude: async () => true,
    pararProcesso: () => true,
    esperaMs: 1,
    ...extra,
  });
  return { s, chamadas, gerar };
}

describe('motor de IA, estados', () => {
  it('sem runtime instalado fica sem-runtime e iniciar não cria processo', async () => {
    const { s, chamadas } = servico();
    expect(s.estado().estado).toBe('sem-runtime');
    await s.iniciar();
    expect(chamadas).toHaveLength(0);
    expect(s.estado().estado).toBe('sem-runtime');
  });

  it('com o cofre trancado fica cofre-trancado e não lê chave nenhuma', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    cofre.trancar();
    const { s, chamadas } = servico();
    await s.iniciar();
    expect(s.estado().estado).toBe('cofre-trancado');
    expect(chamadas).toHaveLength(0);
  });

  it('sem chave cadastrada fica sem-chaves', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    const { s } = servico({ gerarConfig: () => 1 });
    await s.iniciar();
    expect(s.estado().estado).toBe('sem-chaves');
  });

  it('sobe o proxy sem shell, com as chaves só no ambiente do processo, e fica ligado', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'groq', 'gsk_valor_secreto');
    const { s, chamadas, gerar } = servico();
    await s.iniciar();
    expect(s.estado().estado).toBe('ligado');
    expect(chamadas).toHaveLength(1);
    const { arquivo, args, opcoes } = chamadas[0];
    expect(arquivo).toBe(caminhosRuntime(home).python);
    expect(args).toEqual(['-m', 'litellm.proxy.proxy_cli', '--config', path.join(caminhosRuntime(home).iaHome, 'config.yaml'), '--port', '4000', '--host', '127.0.0.1']);
    expect(opcoes.shell).toBe(false);
    expect(opcoes.env.GROQ_API_KEY).toBe('gsk_valor_secreto');
    expect(opcoes.env.LITELLM_MASTER_KEY).toMatch(/^sk-[0-9a-f]{32}$/);
    expect(gerar[0].GROQ_API_KEY).toBe('gsk_valor_secreto');
    // o estado público nunca carrega chave
    expect(JSON.stringify(s.estado())).not.toContain('gsk_valor_secreto');
    expect(JSON.stringify(s.estado())).not.toContain(opcoes.env.LITELLM_MASTER_KEY);
  });

  it('não passa uma chave Anthropic ao motor, nem se ela já estiver no ambiente do Forge', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'anthropic', `sk-ant-api03-${'a'.repeat(40)}`);
    const anterior = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'chave-herdada';
    try {
      const { s, gerar, chamadas } = servico();
      await s.iniciar();
      expect(s.estado().estado).toBe('ligado');
      expect(gerar[0]).not.toHaveProperty('ANTHROPIC_API_KEY');
      expect(chamadas[0].opcoes.env).not.toHaveProperty('ANTHROPIC_API_KEY');
    } finally {
      if (anterior === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = anterior;
    }
  });

  it('se o proxy não responde a tempo, estado erro', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    const { s } = servico({ verificarSaude: async () => false, tentativas: 3 });
    await s.iniciar();
    expect(s.estado().estado).toBe('erro');
  });

  it('parar volta a parado', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    const { s } = servico();
    await s.iniciar();
    s.parar();
    expect(s.estado().estado).toBe('parado');
  });

  it('a saída do processo antigo não derruba o estado do processo novo', async () => {
    instalarRuntimeFalso(home);
    cofre.criar('senha-mestre-forte');
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    const processos = [];
    const s = criarServicoMotorIa({
      db,
      home,
      cofre,
      criarProcesso: () => {
        const p = processoFalso();
        processos.push(p);
        return p;
      },
      gerarConfig: () => 0,
      verificarSaude: async () => true,
      pararProcesso: () => true,
      esperaMs: 1,
    });
    await s.iniciar();
    expect(s.estado().estado).toBe('ligado');
    await s.iniciar();
    expect(s.estado().estado).toBe('ligado');
    expect(processos).toHaveLength(2);
    processos[0].emit('exit');
    expect(s.estado().estado).toBe('ligado');
    processos[1].emit('exit');
    expect(s.estado().estado).toBe('erro');
  });
});

// Integração de verdade: sobe o LiteLLM com uma chave falsa e confere que ele responde.
const homeReal = process.env.FORGE_HOME || path.join(os.homedir(), '.kora-forge');
// Sobe o proxy de verdade numa porta fixa: depende da máquina, não do código. Os portões do
// AutoForge desligam com FORGE_TESTES_REAIS=0 para uma rodada não levar a culpa do ambiente.
describe.skipIf(!estadoRuntime(homeReal).instalado || process.env.FORGE_TESTES_REAIS === '0')('motor de IA, processo real', () => {
  it('sobe o proxy de verdade e responde no /health/liveliness', async () => {
    const h = criarPastaTemporaria('kora-forge-motor-real-');
    pastas.push(h);
    const c2 = criarServicoCofre({ db, home: h, parametros: PARAMETROS_SCRYPT_TESTE });
    c2.criar('senha-mestre-forte');
    criarConexaoIa(db, c2, 'groq', 'gsk_chave_falsa_de_teste');
    const caminhos = { ...caminhosRuntime(homeReal), iaHome: path.join(h, 'ia') };
    const s = criarServicoMotorIa({ db, home: h, cofre: c2, porta: 4791, caminhos });
    try {
      await s.iniciar();
      expect(s.estado().estado).toBe('ligado');
    } finally {
      s.parar();
    }
  }, 180000);
});
