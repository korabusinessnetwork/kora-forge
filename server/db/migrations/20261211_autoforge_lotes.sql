-- Lotes do AutoForge: propostas revisadas individualmente antes de qualquer rodada de código.
CREATE TABLE autoforge_lotes (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL CHECK (status IN ('gerando','revisao','falhou','interrompido','concluido')),
  erro          TEXT CHECK (erro IS NULL OR length(erro) <= 1000),
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_autoforge_lotes_criado ON autoforge_lotes(criado_em DESC);

CREATE TABLE autoforge_sugestoes (
  id                 TEXT PRIMARY KEY,
  lote_id            TEXT NOT NULL REFERENCES autoforge_lotes(id) ON DELETE CASCADE,
  ordem              INTEGER NOT NULL CHECK (ordem BETWEEN 1 AND 10),
  tipo               TEXT NOT NULL CHECK (length(tipo) BETWEEN 1 AND 40),
  titulo             TEXT NOT NULL CHECK (length(titulo) BETWEEN 1 AND 120),
  justificativa      TEXT NOT NULL CHECK (length(justificativa) BETWEEN 1 AND 600),
  evidencias_json    TEXT NOT NULL,
  impacto_esperado   TEXT NOT NULL CHECK (length(impacto_esperado) BETWEEN 1 AND 250),
  escopo             TEXT NOT NULL CHECK (length(escopo) BETWEEN 1 AND 400),
  criterios_json     TEXT NOT NULL,
  risco              TEXT NOT NULL CHECK (length(risco) BETWEEN 1 AND 250),
  status             TEXT NOT NULL CHECK (status IN ('proposta','aprovada','descartada','executando','revisao','falhou','concluida')),
  rodada_id          TEXT REFERENCES autoforge_rodadas(id) ON DELETE SET NULL,
  erro               TEXT CHECK (erro IS NULL OR length(erro) <= 1000),
  criado_em          TEXT NOT NULL,
  atualizado_em      TEXT NOT NULL,
  UNIQUE (lote_id, ordem),
  UNIQUE (lote_id, titulo)
);
CREATE UNIQUE INDEX idx_autoforge_sugestoes_rodada
  ON autoforge_sugestoes(rodada_id) WHERE rodada_id IS NOT NULL;
CREATE INDEX idx_autoforge_sugestoes_lote
  ON autoforge_sugestoes(lote_id, ordem);
