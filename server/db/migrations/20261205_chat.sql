-- 20261205_chat
-- Chat da fusão com o IA Grátis (ADR-013). Conversas opcionalmente ligadas a um projeto do Registry.
-- Imagens anexadas ficam como data URL em imagens_json (uso local, single-user, ADR-003).

CREATE TABLE chat_conversas (
  id            TEXT PRIMARY KEY,
  titulo        TEXT NOT NULL,
  project_id    TEXT REFERENCES projects(id) ON DELETE SET NULL,
  modelo        TEXT NOT NULL,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_chat_conversas_projeto ON chat_conversas(project_id, atualizado_em);

CREATE TABLE chat_mensagens (
  id            TEXT PRIMARY KEY,
  conversa_id   TEXT NOT NULL REFERENCES chat_conversas(id) ON DELETE CASCADE,
  papel         TEXT NOT NULL CHECK (papel IN ('user','assistant')),
  conteudo      TEXT NOT NULL DEFAULT '',
  imagens_json  TEXT,
  raciocinio    TEXT,
  modelo        TEXT,
  erro          TEXT,
  criado_em     TEXT NOT NULL
);
CREATE INDEX idx_chat_mensagens_conversa ON chat_mensagens(conversa_id, criado_em);
