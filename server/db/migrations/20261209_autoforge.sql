-- 20261209_autoforge
-- AutoForge (ADR-014): rodadas de melhoria do próprio Forge. A IA trabalha numa worktree isolada,
-- os testes e o build são a porteira, e o merge na main só acontece quando o dono aprova.

CREATE TABLE autoforge_rodadas (
  id            TEXT PRIMARY KEY,
  branch        TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('trabalhando','revisao','falhou','aprovada','descartada','interrompida')),
  commit_resumo TEXT,
  diff_estatistica TEXT,
  testes        TEXT CHECK (testes IN ('ok','falhou')),
  build         TEXT CHECK (build IN ('ok','falhou')),
  erro          TEXT,
  log_caminho   TEXT NOT NULL,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_autoforge_criado ON autoforge_rodadas(criado_em DESC);
