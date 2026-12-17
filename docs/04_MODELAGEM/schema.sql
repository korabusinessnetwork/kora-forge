-- KORA FORGE, schema local (SQLite)
-- Convenção: snake_case, timestamps ISO 8601 UTC em TEXT.
-- Sem tenant_id por decisão registrada em ADR-003.

PRAGMA foreign_keys = ON;

CREATE TABLE schema_migrations (
  versao      TEXT PRIMARY KEY,
  aplicada_em TEXT NOT NULL
);

CREATE TABLE settings (
  chave        TEXT PRIMARY KEY,
  valor        TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE presets (
  id           TEXT PRIMARY KEY,
  nome         TEXT NOT NULL,
  descricao    TEXT,
  categoria    TEXT NOT NULL,
  versao       INTEGER NOT NULL DEFAULT 1,
  origem       TEXT NOT NULL CHECK (origem IN ('builtin','custom')),
  payload_json TEXT NOT NULL,
  ativo        INTEGER NOT NULL DEFAULT 1,
  criado_em    TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

CREATE TABLE projects (
  id             TEXT PRIMARY KEY,
  nome           TEXT NOT NULL,
  slug           TEXT NOT NULL UNIQUE,
  preset_id      TEXT NOT NULL REFERENCES presets(id),
  preset_versao  INTEGER NOT NULL,
  caminho_disco  TEXT,
  status         TEXT NOT NULL DEFAULT 'rascunho'
                 CHECK (status IN ('rascunho','pronto_para_materializar','materializado','arquivado')),
  etapa_atual    TEXT,
  criado_em      TEXT NOT NULL,
  atualizado_em  TEXT NOT NULL
);
CREATE INDEX idx_projects_status ON projects(status);

CREATE TABLE blueprints (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  versao       INTEGER NOT NULL,
  ativo        INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,          -- respostas, decisões, entidades, rotas, versões de template
  criado_em    TEXT NOT NULL,
  UNIQUE (project_id, versao)
);
CREATE INDEX idx_blueprints_ativo ON blueprints(project_id, ativo);

CREATE TABLE design_documents (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  versao       INTEGER NOT NULL,
  tokens_json  TEXT NOT NULL,          -- tokens --projeto-*
  paginas_json TEXT NOT NULL,          -- páginas, regiões, componentes, hierarquia
  criado_em    TEXT NOT NULL,
  UNIQUE (project_id, versao)
);

CREATE TABLE rules (
  id           TEXT PRIMARY KEY,
  versao       INTEGER NOT NULL DEFAULT 1,
  severidade   TEXT NOT NULL CHECK (severidade IN ('info','aviso','bloqueio')),
  payload_json TEXT NOT NULL,          -- quando, efeitos, textos
  ativo        INTEGER NOT NULL DEFAULT 1,
  criado_em    TEXT NOT NULL
);

CREATE TABLE rule_hits (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  rule_id       TEXT NOT NULL REFERENCES rules(id),
  severidade    TEXT NOT NULL,
  estado        TEXT NOT NULL DEFAULT 'aberto'
                CHECK (estado IN ('aberto','resolvido','dispensado','ignorado')),
  justificativa TEXT,                  -- obrigatória quando estado = 'dispensado'
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
CREATE INDEX idx_rule_hits_projeto ON rule_hits(project_id, estado);
-- Um hit por regra por projeto: reavaliar atualiza, nunca duplica.
CREATE UNIQUE INDEX idx_rule_hits_unico ON rule_hits(project_id, rule_id);

CREATE TABLE api_templates (
  id           TEXT PRIMARY KEY,
  provider     TEXT NOT NULL,
  nome         TEXT NOT NULL,
  versao       INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL,          -- env vars, template de cliente, teste de conexão, docs
  criado_em    TEXT NOT NULL
);

CREATE TABLE api_connections (
  id            TEXT PRIMARY KEY,
  template_id   TEXT NOT NULL REFERENCES api_templates(id),
  alias         TEXT NOT NULL UNIQUE,  -- ex.: "supabase-pessoal". Nunca contém segredo
  escopo        TEXT,
  status        TEXT NOT NULL DEFAULT 'pendente'
                CHECK (status IN ('pendente','ativa','invalida')),
  testada_em    TEXT,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);

-- Segredo isolado. Acessível apenas pelo módulo Cofre. Nunca serializado para o front.
CREATE TABLE vault_entries (
  id            TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES api_connections(id) ON DELETE CASCADE,
  chave         TEXT NOT NULL,         -- nome da variável, ex.: SUPABASE_ANON_KEY
  nonce         BLOB NOT NULL,
  ciphertext    BLOB NOT NULL,
  tag           BLOB NOT NULL,
  criado_em     TEXT NOT NULL,
  UNIQUE (connection_id, chave)
);

CREATE TABLE project_connections (
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  connection_id TEXT NOT NULL REFERENCES api_connections(id) ON DELETE CASCADE,
  PRIMARY KEY (project_id, connection_id)
);

CREATE TABLE command_runs (
  id           TEXT PRIMARY KEY,
  project_id   TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  comando_id   TEXT NOT NULL,          -- id do comando no preset
  cmd          TEXT NOT NULL,
  args_json    TEXT NOT NULL,
  cwd          TEXT NOT NULL,
  estado       TEXT NOT NULL DEFAULT 'rodando'
               CHECK (estado IN ('rodando','sucesso','falha','cancelado','timeout','interrompida')),
  exit_code    INTEGER,
  iniciado_em  TEXT NOT NULL,
  terminado_em TEXT
);
CREATE INDEX idx_command_runs_projeto ON command_runs(project_id, iniciado_em);

CREATE TABLE command_logs (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id   TEXT NOT NULL REFERENCES command_runs(id) ON DELETE CASCADE,
  stream   TEXT NOT NULL CHECK (stream IN ('stdout','stderr')),
  linha    TEXT NOT NULL,
  ts       TEXT NOT NULL
);
CREATE INDEX idx_command_logs_run ON command_logs(run_id, id);

CREATE TABLE copilot_calls (
  id             TEXT PRIMARY KEY,
  project_id     TEXT REFERENCES projects(id) ON DELETE SET NULL,
  etapa          TEXT NOT NULL,
  modelo         TEXT NOT NULL,
  tokens_entrada INTEGER NOT NULL DEFAULT 0,
  tokens_saida   INTEGER NOT NULL DEFAULT 0,
  custo_estimado REAL NOT NULL DEFAULT 0,
  estado         TEXT NOT NULL CHECK (estado IN ('sucesso','invalido','erro','timeout')),
  criado_em      TEXT NOT NULL,
  intencao       TEXT,                 -- site | aplicacao | local | api | automacao, quando conhecida
  tokens_cache_leitura INTEGER NOT NULL DEFAULT 0,
  tokens_cache_escrita INTEGER NOT NULL DEFAULT 0,
  lote           INTEGER NOT NULL DEFAULT 0,  -- 1 quando foi pelo Batch API (50% de desconto)
  duracao_ms     INTEGER
);
CREATE INDEX idx_copilot_calls_periodo ON copilot_calls(criado_em, modelo);

-- Append-only. Nunca UPDATE, nunca DELETE.
CREATE TABLE events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  nome         TEXT NOT NULL,          -- dot.case, ex.: projeto.materializado
  project_id   TEXT REFERENCES projects(id) ON DELETE SET NULL,
  payload_json TEXT,
  ts           TEXT NOT NULL
);
CREATE INDEX idx_events_nome ON events(nome, ts);

CREATE TABLE ideas (
  id            TEXT PRIMARY KEY,
  titulo        TEXT NOT NULL,
  proximo_passo TEXT,
  origem        TEXT,                  -- etapa ou tela onde surgiu
  estado        TEXT NOT NULL DEFAULT 'aberta'
                CHECK (estado IN ('aberta','virou_projeto','descartada')),
  criado_em     TEXT NOT NULL
);

-- Chat (ADR-013, migration 20261205_chat)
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

-- AutoForge (ADR-014, migration 20261209_autoforge)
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
  atualizado_em TEXT NOT NULL,
  modo          TEXT NOT NULL DEFAULT 'melhoria' CHECK (modo IN ('melhoria','audit')),
  pedido        TEXT CHECK (pedido IS NULL OR length(pedido) <= 2000),
  atualizar_programa INTEGER NOT NULL DEFAULT 0 CHECK (atualizar_programa IN (0,1))
);
CREATE INDEX idx_autoforge_criado ON autoforge_rodadas(criado_em DESC);

-- Estado inicial do ciclo contínuo, sem execução (migration 20261214_autoforge_loop_continuo)
CREATE TABLE autoforge_ciclo_estado (
  id     INTEGER PRIMARY KEY CHECK (id = 1),
  status TEXT NOT NULL CHECK (status = 'bloqueado')
);

INSERT INTO autoforge_ciclo_estado (id, status) VALUES (1, 'bloqueado');

-- Histórico do ciclo contínuo (migration 20261216_autoforge_ciclo_historico)
CREATE TABLE autoforge_ciclos (
  id            TEXT PRIMARY KEY,
  status        TEXT NOT NULL CHECK (status IN ('ativo', 'parando', 'parado', 'interrompido', 'aguardando_merge')),
  motivo_codigo TEXT,
  branch        TEXT NOT NULL,
  criado_em     TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  -- Falha de limpeza fica aqui, separada do motivo da parada; enquanto não for NULL o ciclo ocupa o
  -- sistema (o trabalho temporário ainda existe) e um novo início é recusado.
  limpeza_codigo TEXT
);

CREATE UNIQUE INDEX idx_autoforge_ciclo_unico ON autoforge_ciclos((1))
  WHERE status IN ('ativo', 'parando', 'aguardando_merge') OR limpeza_codigo IS NOT NULL;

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

CREATE UNIQUE INDEX idx_autoforge_tentativa_numero ON autoforge_ciclo_tentativas(ideia_id, numero)
  WHERE estado IN ('ativa', 'sucesso', 'falha');
CREATE INDEX idx_autoforge_tentativa_ciclo ON autoforge_ciclo_tentativas(ciclo_id, criado_em DESC);

-- Lotes do AutoForge (ADR-016, migration 20261211_autoforge_lotes)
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

-- Memória operacional do Obsidian (ADR-015)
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
