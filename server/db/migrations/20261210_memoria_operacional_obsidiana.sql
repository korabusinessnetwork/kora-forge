CREATE TABLE obsidian_outbox (
  id            TEXT PRIMARY KEY,
  ts            TEXT NOT NULL,
  origem        TEXT NOT NULL,
  nome          TEXT NOT NULL,
  project_id    TEXT,
  payload_json  TEXT NOT NULL,
  exportado_em  TEXT
);
CREATE INDEX idx_obsidian_outbox_pendente ON obsidian_outbox(exportado_em, ts);

CREATE TABLE obsidian_sync_sources (
  fonte         TEXT PRIMARY KEY,
  offset_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (offset_bytes >= 0)
);

CREATE TABLE obsidian_sync_status (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  ultima_sincronizacao TEXT,
  ultimo_erro          TEXT
);
INSERT INTO obsidian_sync_status (id, ultima_sincronizacao, ultimo_erro) VALUES (1, NULL, NULL);
