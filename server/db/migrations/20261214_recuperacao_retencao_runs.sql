CREATE TABLE command_runs_nova (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  comando_id   TEXT NOT NULL,
  cmd          TEXT NOT NULL,
  args_json    TEXT NOT NULL,
  cwd          TEXT NOT NULL,
  estado       TEXT NOT NULL DEFAULT 'rodando'
               CHECK (estado IN ('rodando','sucesso','falha','cancelado','timeout','interrompida')),
  exit_code    INTEGER,
  iniciado_em  TEXT NOT NULL,
  terminado_em TEXT
);

INSERT INTO command_runs_nova (id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em)
SELECT id, project_id, comando_id, cmd, args_json, cwd, estado, exit_code, iniciado_em, terminado_em
FROM command_runs;

CREATE TABLE command_logs_nova (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id   TEXT NOT NULL REFERENCES command_runs_nova(id) ON DELETE CASCADE,
  stream   TEXT NOT NULL CHECK (stream IN ('stdout','stderr')),
  linha    TEXT NOT NULL,
  ts       TEXT NOT NULL
);

INSERT INTO command_logs_nova (id, run_id, stream, linha, ts)
SELECT id, run_id, stream, linha, ts
FROM command_logs;

DROP TABLE command_logs;
DROP TABLE command_runs;

ALTER TABLE command_runs_nova RENAME TO command_runs;
ALTER TABLE command_logs_nova RENAME TO command_logs;

CREATE INDEX idx_command_runs_projeto ON command_runs(project_id, iniciado_em);
CREATE INDEX idx_command_logs_run ON command_logs(run_id, id);
