import crypto from 'node:crypto';
import fs from 'node:fs';
import { ErroForge } from '../../lib/erro.js';

// Chaves dos provedores de IA (ADR-013). Cada chave é uma api_connection com template "ia-<provedor>"
// e alias sem segredo ("ia-groq-1"); o valor fica só no cofre, sob o nome CHAVE.
const catalogo = JSON.parse(fs.readFileSync(new URL('../../../shared/ia/provedores.json', import.meta.url), 'utf8'));
export const PROVEDORES_IA = Object.freeze(catalogo.provedores);
const NOME_SEGREDO = 'CHAVE';

export function garantirTemplatesIa(db) {
  const inserir = db.prepare(`
    INSERT INTO api_templates (id, provider, nome, versao, payload_json, criado_em)
    VALUES (@id, @provider, @nome, @versao, @payload, @agora)
    ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, versao = excluded.versao, payload_json = excluded.payload_json
  `);
  const agora = new Date().toISOString();
  db.transaction(() => {
    for (const [id, meta] of Object.entries(PROVEDORES_IA)) {
      inserir.run({ id: `ia-${id}`, provider: id, nome: meta.nome, versao: catalogo.versao, payload: JSON.stringify({ env: meta.env }), agora });
    }
  })();
}

export function listarConexoesIa(db) {
  return db.prepare(`
    SELECT c.id, c.alias, c.status, c.testada_em AS testadaEm, c.criado_em AS criadoEm, t.provider AS provedor
    FROM api_connections c JOIN api_templates t ON t.id = c.template_id
    WHERE c.template_id LIKE 'ia-%'
    ORDER BY t.provider, c.criado_em, c.rowid
  `).all();
}

export function criarConexaoIa(db, cofre, provedor, valor) {
  if (!PROVEDORES_IA[provedor]) {
    const mensagem = `Provedor desconhecido: ${provedor}.`;
    throw new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho: 'provedor', mensagem }] });
  }
  if (cofre.estado() !== 'destrancado') throw new ErroForge('FORGE_VAULT_LOCKED');
  const usados = db.prepare("SELECT alias FROM api_connections WHERE alias LIKE ?").all(`ia-${provedor}-%`)
    .map((l) => Number(l.alias.slice(`ia-${provedor}-`.length)))
    .filter(Number.isInteger);
  const alias = `ia-${provedor}-${(usados.length ? Math.max(...usados) : 0) + 1}`;
  const id = crypto.randomUUID();
  const agora = new Date().toISOString();
  db.transaction(() => {
    db.prepare("INSERT INTO api_connections (id, template_id, alias, status, criado_em, atualizado_em) VALUES (?, ?, ?, 'pendente', ?, ?)")
      .run(id, `ia-${provedor}`, alias, agora, agora);
    cofre.guardar(id, NOME_SEGREDO, valor);
  })();
  return { id, alias, provedor };
}

export function removerConexaoIa(db, id) {
  // vault_entries tem ON DELETE CASCADE: o segredo vai junto.
  return db.prepare("DELETE FROM api_connections WHERE id = ? AND template_id LIKE 'ia-%'").run(id).changes > 0;
}

export function lerChaveIa(cofre, id) {
  return cofre.ler(id, NOME_SEGREDO);
}

export function marcarTeste(db, id, ok) {
  const agora = new Date().toISOString();
  db.prepare('UPDATE api_connections SET status = ?, testada_em = ?, atualizado_em = ? WHERE id = ?')
    .run(ok ? 'ativa' : 'invalida', agora, agora, id);
}

// Variáveis de ambiente para o proxy: GROQ_API_KEY, GROQ_API_KEY_2... na ordem de criação.
// Só existe em memória, no momento de subir o processo (ADR-006, S-05).
export function ambienteDasChaves(db, cofre) {
  if (cofre.estado() !== 'destrancado') throw new ErroForge('FORGE_VAULT_LOCKED');
  const contagem = {};
  const env = {};
  for (const c of listarConexoesIa(db)) {
    if (PROVEDORES_IA[c.provedor].enviar_ao_motor === false) continue;
    const valor = lerChaveIa(cofre, c.id);
    if (!valor) continue;
    const base = PROVEDORES_IA[c.provedor].env;
    contagem[c.provedor] = (contagem[c.provedor] ?? 0) + 1;
    env[contagem[c.provedor] === 1 ? base : `${base}_${contagem[c.provedor]}`] = valor;
  }
  return env;
}
