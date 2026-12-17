-- Motivo da parada e resultado da limpeza em colunas separadas (ADR-017, requisito c). Antes, uma
-- falha de limpeza sobrescrevia o motivo original em motivo_codigo e liberava um novo início com o
-- trabalho temporário ainda no disco.
ALTER TABLE autoforge_ciclos ADD COLUMN limpeza_codigo TEXT;

-- Um ciclo com limpeza pendente continua ocupando o sistema até a limpeza dar certo.
DROP INDEX idx_autoforge_ciclo_unico;
CREATE UNIQUE INDEX idx_autoforge_ciclo_unico ON autoforge_ciclos((1))
  WHERE status IN ('ativo', 'parando', 'aguardando_merge') OR limpeza_codigo IS NOT NULL;
