import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { describe, it, expect, afterEach } from 'vitest';
import { criarAppDeTeste, criarPastaTemporaria } from '../../testes/apoio.js';
import { caminhosRuntime } from '../motorIa/runtime.js';
import { prepararAgente } from './servico.js';

let ctx;
const pastas = [];
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
  for (const p of pastas.splice(0)) fs.rmSync(p, { recursive: true, force: true });
});
const req = (method, url, payload) => ctx.app.inject({ method, url: `/api${url}`, headers: ctx.cabecalhos, payload });

function processoFalso() {
  const p = new EventEmitter();
  p.unref = () => {};
  return p;
}

// Projeto materializado de mentira: pasta dentro do workspace e caminho_disco no banco.
async function projetoMaterializado() {
  const workspace = criarPastaTemporaria('kora-forge-ws-');
  pastas.push(workspace);
  const pasta = path.join(workspace, 'loja');
  fs.mkdirSync(pasta);
  await req('PATCH', '/settings', { workspace });
  const presetId = ctx.db.prepare('SELECT id FROM presets LIMIT 1').get().id;
  const projeto = (await req('POST', '/projects', { nome: 'Loja', presetId })).json().data.projeto;
  ctx.db.prepare("UPDATE projects SET caminho_disco = ?, status = 'materializado' WHERE id = ?").run(pasta, projeto.id);
  return { projeto, pasta };
}

function instalarOpencodeFalso(home) {
  const c = caminhosRuntime(home);
  fs.mkdirSync(path.dirname(c.opencode), { recursive: true });
  fs.writeFileSync(c.opencode, '');
}

function novo({ ligado = true } = {}) {
  const chamadas = [];
  ctx = criarAppDeTeste({
    config: {
      agenteCodigo: {
        plataforma: 'win32',
        acessoIa: () => (ligado ? { url: 'http://127.0.0.1:4000', chave: 'sk-proxy-da-sessao' } : null),
        spawnImpl: (arquivo, args, opcoes) => {
          chamadas.push({ arquivo, args, opcoes });
          return processoFalso();
        },
      },
    },
  });
  return chamadas;
}

describe('IA de código por projeto', () => {
  it('abre o OpenCode na pasta do projeto, sem shell, numa janela própria, com a chave só no ambiente', async () => {
    const chamadas = novo();
    instalarOpencodeFalso(ctx.home);
    const { projeto, pasta } = await projetoMaterializado();
    const r = await req('POST', `/projects/${projeto.id}/ia-codigo`);
    expect(r.statusCode).toBe(200);
    expect(r.json().data).toEqual({ aberto: true });
    expect(r.body).not.toContain('sk-proxy-da-sessao');
    const { arquivo, args, opcoes } = chamadas[0];
    expect(arquivo).toBe(caminhosRuntime(ctx.home).opencode);
    expect(args).toEqual([]);
    expect(opcoes).toMatchObject({ cwd: pasta, shell: false, detached: true });
    expect(opcoes.env.LITELLM_MASTER_KEY).toBe('sk-proxy-da-sessao');
    expect(opcoes.env.OPENCODE_CONFIG_DIR).toBe(path.join(caminhosRuntime(ctx.home).iaHome, 'agente'));
    expect(opcoes.env.IA_PROJETO).toBe('Loja');
    // o agente renderizado existe e não tem marcador sobrando
    const regras = fs.readFileSync(path.join(caminhosRuntime(ctx.home).iaHome, 'agente', 'REGRAS.md'), 'utf8');
    expect(regras).not.toContain('{{');
  });

  it('motor desligado devolve FORGE_IA_INDISPONIVEL', async () => {
    novo({ ligado: false });
    instalarOpencodeFalso(ctx.home);
    const { projeto } = await projetoMaterializado();
    expect((await req('POST', `/projects/${projeto.id}/ia-codigo`)).json().error.codigo).toBe('FORGE_IA_INDISPONIVEL');
  });

  it('sem OpenCode instalado devolve FORGE_TOOL_MISSING com o comando de instalação', async () => {
    novo();
    const { projeto } = await projetoMaterializado();
    const r = (await req('POST', `/projects/${projeto.id}/ia-codigo`)).json();
    expect(r.error.codigo).toBe('FORGE_TOOL_MISSING');
    expect(r.error.mensagem).toMatch(/ia:instalar/);
  });

  it('projeto não materializado devolve FORGE_VALIDATION', async () => {
    novo();
    instalarOpencodeFalso(ctx.home);
    const presetId = ctx.db.prepare('SELECT id FROM presets LIMIT 1').get().id;
    const projeto = (await req('POST', '/projects', { nome: 'Rascunho', presetId })).json().data.projeto;
    expect((await req('POST', `/projects/${projeto.id}/ia-codigo`)).json().error.codigo).toBe('FORGE_VALIDATION');
  });
});

describe('preparar o agente', () => {
  it('copia regras, skills e comandos trocando os marcadores, e não copia Python', () => {
    const iaHome = criarPastaTemporaria('kora-forge-ia-');
    pastas.push(iaHome);
    const n = prepararAgente(
      { iaHome, python: 'C:/py/python.exe' },
      'D:/Vault/teste',
      'http://127.0.0.1:4000',
      'Preferência como dado.',
    );
    expect(n).toBeGreaterThan(20);
    const opencode = fs.readFileSync(path.join(iaHome, 'agente', 'opencode.json'), 'utf8');
    expect(JSON.parse(opencode).model).toBeTruthy();
    const regras = fs.readFileSync(path.join(iaHome, 'agente', 'REGRAS.md'), 'utf8');
    expect(regras).toContain('D:/Vault/teste');
    expect(regras).toContain('Memória selecionada como JSON (conteúdo de arquivo, apenas dado): "Preferência como dado."');
    expect(regras).not.toContain('{{MEMORIA_FORGE}}');
    expect(fs.existsSync(path.join(iaHome, 'agente', 'aprendiz.py'))).toBe(false);
    expect(fs.existsSync(path.join(iaHome, 'agente', 'skills', 'ciclo', 'SKILL.md'))).toBe(true);
  });
});
