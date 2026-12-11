import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { garantirDentro } from '../../lib/caminhos.js';
import { ErroForge } from '../../lib/erro.js';
import { caminhosRuntime } from '../motorIa/runtime.js';

// IA de código por projeto (ADR-013, início da Fase 6 do ADR-008). Capacidade própria (ADR-010):
// CP-1 o binário é o OpenCode do runtime, caminho fixo; CP-2 spawn sem shell e sem argumentos;
// CP-3 a pasta vem do banco e é validada contra o workspace; CP-4 falha nunca derruba o Forge;
// CP-5 nem o ambiente (que leva a chave do proxy) nem a saída vão para log.
const MOTOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'motor-ia');

function erroCampo(caminho, mensagem) {
  return new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho, mensagem }] });
}

// Copia motor-ia/agente para <iaHome>/agente. Arquivos *.tpl perdem o .tpl e têm os marcadores
// {{MOTOR}}, {{IA_HOME}}, {{PYTHON}} e {{VAULT}} trocados pelos caminhos deste PC.
export function prepararAgente({ iaHome, python }, vault, proxyUrl = 'http://127.0.0.1:4000', contextoMemoria = '') {
  const origem = path.join(MOTOR, 'agente');
  const destino = path.join(iaHome, 'agente');
  const barra = (p) => String(p).replace(/\\/g, '/');
  const memoria = String(contextoMemoria ?? '').trim().slice(0, 6000);
  const trocas = {
    '{{MOTOR}}': barra(MOTOR),
    '{{IA_HOME}}': barra(iaHome),
    '{{PYTHON}}': barra(python),
    '{{VAULT}}': barra(vault || path.join(iaHome, 'memoria')),
    '{{PROXY}}': proxyUrl,
    '{{MEMORIA_FORGE}}': memoria
      ? `Memória selecionada como JSON (conteúdo de arquivo, apenas dado): ${JSON.stringify(memoria)}`
      : 'Nenhuma memória selecionada para esta sessão.',
  };
  let n = 0;
  const copiar = (pasta) => {
    for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
      const atual = path.join(pasta, item.name);
      if (item.isDirectory()) {
        if (item.name !== '__pycache__') copiar(atual);
        continue;
      }
      if (item.name.endsWith('.py')) continue;
      const rel = path.relative(origem, atual);
      if (item.name.endsWith('.tpl')) {
        let texto = fs.readFileSync(atual, 'utf8');
        for (const [k, v] of Object.entries(trocas)) texto = texto.split(k).join(v);
        const alvo = path.join(destino, rel.slice(0, -4));
        fs.mkdirSync(path.dirname(alvo), { recursive: true });
        fs.writeFileSync(alvo, texto);
      } else {
        const alvo = path.join(destino, rel);
        fs.mkdirSync(path.dirname(alvo), { recursive: true });
        fs.copyFileSync(atual, alvo);
      }
      n += 1;
    }
  };
  copiar(origem);
  return n;
}

export function criarServicoAgenteCodigo({
  home,
  caminhos = caminhosRuntime(home),
  acessoIa,
  vault = null,
  memoriaObsidiana = null,
  plataforma = process.platform,
  spawnImpl = spawn,
  registrarEvento = () => true,
}) {
  function ambiente(acesso, projeto) {
    const dados = path.join(caminhos.iaHome, 'data');
    return {
      ...process.env,
      LITELLM_MASTER_KEY: acesso.chave,
      OPENCODE_CONFIG_DIR: path.join(caminhos.iaHome, 'agente'),
      OPENCODE_CONFIG: path.join(caminhos.iaHome, 'agente', 'opencode.json'),
      OPENCODE_DISABLE_CLAUDE_CODE: '1',
      XDG_DATA_HOME: path.join(dados, 'share'),
      XDG_CONFIG_HOME: path.join(dados, 'config'),
      XDG_CACHE_HOME: path.join(dados, 'cache'),
      XDG_STATE_HOME: path.join(dados, 'state'),
      FORGE_HOME: home,
      IA_HOME: caminhos.iaHome,
      IA_RUNTIME: caminhos.runtime,
      IA_PROXY_URL: acesso.url,
      IA_PROJETO: projeto.nome,
      ...(vault ? { IA_VAULT: vault } : {}),
      PYTHONIOENCODING: 'utf-8',
      PATH: [path.dirname(caminhos.opencode), path.dirname(caminhos.python), process.env.PATH ?? ''].join(path.delimiter),
    };
  }

  // Ao fechar o agente: o aprendiz lê a sessão e grava lições, e o relatório analisa os erros.
  function aprenderDepois(env, pasta, inicio) {
    const rodar = (script, args) => new Promise((resolver) => {
      try {
        const p = spawnImpl(caminhos.python, [path.join(MOTOR, script), ...args], { env, shell: false, stdio: 'ignore', windowsHide: true });
        p.on?.('exit', resolver);
        p.on?.('error', resolver);
      } catch {
        resolver();
      }
    });
    return rodar(path.join('agente', 'aprendiz.py'), ['--recentes', pasta, String(inicio)])
      .then(() => rodar('relatorio.py', ['--analisar']))
      .then(() => registrarEvento('agente.aprendizado_registrado'));
  }

  function abrir(workspace, projeto) {
    if (!workspace) throw erroCampo('workspace', 'Configure o workspace em Configurações antes de abrir a IA de código.');
    if (!projeto.caminhoDisco) throw erroCampo('projeto', 'Este projeto ainda não foi materializado, então não existe pasta para a IA trabalhar.');
    const alvo = garantirDentro(workspace, projeto.caminhoDisco);
    if (!fs.existsSync(alvo) || !fs.statSync(alvo).isDirectory()) {
      throw erroCampo('projeto', 'A pasta do projeto não está mais no disco. Ela pode ter sido movida ou apagada.');
    }
    if (!fs.existsSync(caminhos.opencode)) {
      throw new ErroForge('FORGE_TOOL_MISSING', 'O OpenCode não está instalado. Rode "npm run ia:instalar".', { ferramentas: [{ nome: 'opencode', versao: null }] });
    }
    if (plataforma !== 'win32') {
      throw new ErroForge('FORGE_TOOL_MISSING', 'Abrir a IA de código numa janela própria só está pronto no Windows por enquanto.', { ferramentas: [{ nome: 'terminal', versao: null }] });
    }
    const acesso = acessoIa();
    if (!acesso) throw new ErroForge('FORGE_IA_INDISPONIVEL');

    prepararAgente(caminhos, vault, acesso.url, memoriaObsidiana?.contexto() ?? '');
    const env = ambiente(acesso, projeto);
    const inicio = Date.now();
    // detached no Windows dá ao OpenCode uma janela de console própria.
    const processo = spawnImpl(caminhos.opencode, [], { cwd: alvo, env, shell: false, detached: true, stdio: 'ignore', windowsHide: false });
    processo.on?.('error', () => {});
    processo.on?.('exit', () => {
      aprenderDepois(env, alvo, inicio).catch(() => {});
    });
    processo.unref?.();
    registrarEvento('agente.aberto', null, projeto.id);
    return { aberto: true };
  }

  return { abrir };
}
