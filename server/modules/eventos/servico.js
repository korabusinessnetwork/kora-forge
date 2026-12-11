import { sanitizarPayload } from '../memoriaObsidiana/sanitizar.js';

// Registro de eventos de domínio (padrão P-07). Fire-and-forget: nunca lança, nunca bloqueia
// a operação principal. Falha vira aviso no log, não silêncio.
const NOME_EVENTO = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export function criarRegistradorDeEventos({ db, log = null }) {
  const inserir = db.prepare('INSERT INTO events (nome, project_id, payload_json, ts) VALUES (?, ?, ?, ?)');
  const inserirOutbox = db.prepare(`
    INSERT OR IGNORE INTO obsidian_outbox (id, ts, origem, nome, project_id, payload_json, exportado_em)
    VALUES (?, ?, 'forge', ?, ?, ?, NULL)
  `);
  const inserirAmbos = db.transaction((nome, payload, projectId, ts) => {
    const resultado = inserir.run(nome, projectId, payload === null ? null : JSON.stringify(payload), ts);
    const id = String(resultado.lastInsertRowid);
    inserirOutbox.run(`evento:${id}`, ts, nome, projectId, JSON.stringify(sanitizarPayload(payload)));
  });
  return function registrarEvento(nome, payload = null, projectId = null) {
    try {
      if (!NOME_EVENTO.test(nome)) throw new Error(`nome de evento fora do padrão dot.case: ${nome}`);
      inserirAmbos(nome, payload, projectId, new Date().toISOString());
      return true;
    } catch (erro) {
      log?.warn({ err: erro, evento: nome }, 'falha ao registrar evento');
      return false;
    }
  };
}
