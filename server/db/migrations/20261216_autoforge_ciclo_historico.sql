-- Histórico do ciclo contínuo (spec autoforge-loop-continuo). Só guarda dados: o início do ciclo
-- segue recusado enquanto os controles de isolamento não forem comprovados.
CREATE TABLE autoforge_ciclos (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL CHECK (status IN ('ativo', 'parando', 'parado', 'interrompido', 'aguardando_merge')),
  motivo_codigo TEXT,
  branch        TEXT NOT NULL,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

-- No máximo um ciclo ocupa o sistema por vez, inclusive o que espera decisão de merge.
CREATE UNIQUE INDEX idx_autoforge_ciclo_unico ON autoforge_ciclos((1))
  WHERE status IN ('ativo', 'parando', 'aguardando_merge');

CREATE TABLE autoforge_ciclo_ideias (
  id                TEXT PRIMARY KEY,
  ciclo_id          TEXT NOT NULL REFERENCES autoforge_ciclos(id) ON DELETE CASCADE,
  titulo            TEXT NOT NULL,
  titulo_normalizado TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('em_andamento', 'concluida', 'esgotada', 'interrompida')),
  criado_em         TEXT NOT NULL,
  atualizado_em     TEXT NOT NULL
);

CREATE UNIQUE INDEX idx_autoforge_ideia_titulo ON autoforge_ciclo_ideias(ciclo_id, titulo_normalizado);

CREATE TABLE autoforge_ciclo_tentativas (
  id          TEXT PRIMARY KEY,
  ciclo_id    TEXT NOT NULL REFERENCES autoforge_ciclos(id) ON DELETE CASCADE,
  ideia_id    TEXT NOT NULL REFERENCES autoforge_ciclo_ideias(id) ON DELETE CASCADE,
  numero      INTEGER NOT NULL CHECK (numero BETWEEN 1 AND 3),
  estado      TEXT NOT NULL CHECK (estado IN ('ativa', 'sucesso', 'falha', 'interrompida')),
  etapa       TEXT,
  codigo      TEXT,
  resumo      TEXT,
  log_ref     TEXT,
  commit_ref  TEXT,
  criado_em   TEXT NOT NULL,
  encerrado_em TEXT
);

-- Só tentativas que contam (sucesso ou falha) ocupam um número; cota e parada não gastam tentativa.
CREATE UNIQUE INDEX idx_autoforge_tentativa_numero ON autoforge_ciclo_tentativas(ideia_id, numero)
  WHERE estado IN ('ativa', 'sucesso', 'falha');
CREATE INDEX idx_autoforge_tentativa_ciclo ON autoforge_ciclo_tentativas(ciclo_id, criado_em DESC);
