-- 20261210_autoforge_pedido_audit
-- Pedido do dono, modo audit e sinal de atualização após merge aprovado.
ALTER TABLE autoforge_rodadas ADD COLUMN modo TEXT NOT NULL DEFAULT 'melhoria'
  CHECK (modo IN ('melhoria','audit'));
ALTER TABLE autoforge_rodadas ADD COLUMN pedido TEXT
  CHECK (pedido IS NULL OR length(pedido) <= 2000);
ALTER TABLE autoforge_rodadas ADD COLUMN atualizar_programa INTEGER NOT NULL DEFAULT 0
  CHECK (atualizar_programa IN (0,1));
