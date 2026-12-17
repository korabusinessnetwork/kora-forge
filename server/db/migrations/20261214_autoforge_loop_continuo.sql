CREATE TABLE autoforge_ciclo_estado (
  id     INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL CHECK (status = 'bloqueado')
);

INSERT INTO autoforge_ciclo_estado (id, status) VALUES (1, 'bloqueado');
