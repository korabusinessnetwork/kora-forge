import { randomUUID } from 'node:crypto';
import { ErroForge } from '../../../lib/erro.js';

export const MAX_TENTATIVAS = 3;

// Persistência do ciclo. Toda falha de escrita vira FORGE_CICLO_PERSISTENCIA: o motor para em vez
// de avançar com um histórico que não foi gravado (spec, edge case de falha ao salvar erro).
export function criarRepositorioCiclo(db, { agora = () => new Date().toISOString() } = {}) {
  const stmts = {
    inserirCiclo: db.prepare("INSERT INTO autoforge_ciclos (id, status, branch, criado_em, atualizado_em) VALUES (@id, 'ativo', @branch, @agora, @agora)"),
    atualizarCiclo: db.prepare('UPDATE autoforge_ciclos SET status = @status, motivo_codigo = @motivo, atualizado_em = @agora WHERE id = @id'),
    registrarLimpeza: db.prepare('UPDATE autoforge_ciclos SET limpeza_codigo = @codigo, atualizado_em = @agora WHERE id = @id'),
    encerrarCiclo: db.prepare('UPDATE autoforge_ciclos SET status = @status, motivo_codigo = @motivo, limpeza_codigo = @limpeza, atualizado_em = @agora WHERE id = @id'),
    obterCiclo: db.prepare('SELECT id, status, motivo_codigo AS motivoCodigo, limpeza_codigo AS limpezaCodigo, branch, criado_em AS criadoEm, atualizado_em AS atualizadoEm FROM autoforge_ciclos WHERE id = ?'),
    ocupante: db.prepare("SELECT id, status, limpeza_codigo AS limpezaCodigo FROM autoforge_ciclos WHERE status IN ('ativo','parando','aguardando_merge') OR limpeza_codigo IS NOT NULL LIMIT 1"),
    limpezaPendente: db.prepare('SELECT id, limpeza_codigo AS limpezaCodigo FROM autoforge_ciclos WHERE limpeza_codigo IS NOT NULL LIMIT 1'),
    ultimo: db.prepare('SELECT id, status, motivo_codigo AS motivoCodigo, limpeza_codigo AS limpezaCodigo, branch, criado_em AS criadoEm, atualizado_em AS atualizadoEm FROM autoforge_ciclos ORDER BY criado_em DESC, rowid DESC LIMIT 1'),
    inserirIdeia: db.prepare("INSERT INTO autoforge_ciclo_ideias (id, ciclo_id, titulo, titulo_normalizado, status, criado_em, atualizado_em) VALUES (@id, @cicloId, @titulo, @normalizado, 'em_andamento', @agora, @agora)"),
    atualizarIdeia: db.prepare('UPDATE autoforge_ciclo_ideias SET status = @status, atualizado_em = @agora WHERE id = @id'),
    fechadas: db.prepare("SELECT titulo_normalizado AS normalizado FROM autoforge_ciclo_ideias WHERE ciclo_id = ? AND status IN ('concluida','esgotada')"),
    todasDoCiclo: db.prepare('SELECT titulo_normalizado AS normalizado FROM autoforge_ciclo_ideias WHERE ciclo_id = ?'),
    contarContadas: db.prepare("SELECT COUNT(*) AS n FROM autoforge_ciclo_tentativas WHERE ideia_id = ? AND estado IN ('sucesso','falha')"),
    inserirTentativa: db.prepare("INSERT INTO autoforge_ciclo_tentativas (id, ciclo_id, ideia_id, numero, estado, criado_em) VALUES (@id, @cicloId, @ideiaId, @numero, 'ativa', @agora)"),
    encerrarTentativa: db.prepare(`
      UPDATE autoforge_ciclo_tentativas
      SET estado = @estado, etapa = @etapa, codigo = @codigo, resumo = @resumo, log_ref = @logRef, commit_ref = @commitRef, encerrado_em = @agora
      WHERE id = @id AND estado = 'ativa'
    `),
    contarSucessos: db.prepare("SELECT COUNT(*) AS n FROM autoforge_ciclo_tentativas WHERE ciclo_id = ? AND estado = 'sucesso'"),
    historico: db.prepare(`
      SELECT t.id, t.ciclo_id AS cicloId, i.titulo AS ideia, t.numero AS tentativa, t.estado, t.etapa, t.codigo, t.resumo,
             t.log_ref AS logRef, t.criado_em AS criadoEm, t.encerrado_em AS encerradoEm
      FROM autoforge_ciclo_tentativas t JOIN autoforge_ciclo_ideias i ON i.id = t.ideia_id
      WHERE t.estado IN ('falha','interrompida')
      ORDER BY t.criado_em DESC, t.rowid DESC LIMIT 100
    `),
    interromperTentativas: db.prepare("UPDATE autoforge_ciclo_tentativas SET estado = 'interrompida', codigo = 'FORGE_CICLO_REINICIO', resumo = 'O Forge reiniciou durante a tentativa.', encerrado_em = @agora WHERE estado = 'ativa'"),
    interromperIdeias: db.prepare("UPDATE autoforge_ciclo_ideias SET status = 'interrompida', atualizado_em = @agora WHERE status = 'em_andamento'"),
    fecharTentativasDoCiclo: db.prepare("UPDATE autoforge_ciclo_tentativas SET estado = 'interrompida', codigo = @codigo, resumo = 'O ciclo parou durante a tentativa.', encerrado_em = @agora WHERE ciclo_id = @cicloId AND estado = 'ativa'"),
    fecharIdeiasDoCiclo: db.prepare("UPDATE autoforge_ciclo_ideias SET status = 'interrompida', atualizado_em = @agora WHERE ciclo_id = @cicloId AND status = 'em_andamento'"),
    // Sem sucessos, quem cai no meio do ciclo nunca rodou a limpeza: o trabalho temporário ainda
    // existe, então a pendência é registrada e barra o próximo início até repetirLimpeza().
    interromperCiclos: db.prepare(`
      UPDATE autoforge_ciclos
      SET status = CASE WHEN EXISTS (SELECT 1 FROM autoforge_ciclo_tentativas t WHERE t.ciclo_id = autoforge_ciclos.id AND t.estado = 'sucesso') THEN 'aguardando_merge' ELSE 'interrompido' END,
          limpeza_codigo = CASE WHEN EXISTS (SELECT 1 FROM autoforge_ciclo_tentativas t WHERE t.ciclo_id = autoforge_ciclos.id AND t.estado = 'sucesso') THEN limpeza_codigo ELSE 'FORGE_CICLO_LIMPEZA' END,
          motivo_codigo = 'FORGE_CICLO_REINICIO', atualizado_em = @agora
      WHERE status IN ('ativo','parando')
    `),
  };

  function protegido(operacao) {
    try {
      return operacao();
    } catch (erro) {
      if (erro instanceof ErroForge) throw erro;
      throw new ErroForge('FORGE_CICLO_PERSISTENCIA', undefined, { causa: erro?.code ?? 'desconhecida' });
    }
  }

  return {
    criarCiclo: (nomeDaBranch) => protegido(() => {
      const ocupante = stmts.ocupante.get();
      if (ocupante?.limpezaCodigo) throw new ErroForge('FORGE_CICLO_LIMPEZA_PENDENTE');
      if (ocupante) throw new ErroForge('FORGE_CICLO_ATIVO');
      const id = randomUUID();
      stmts.inserirCiclo.run({ id, branch: nomeDaBranch(id), agora: agora() });
      return id;
    }),
    obterCiclo: (id) => stmts.obterCiclo.get(id) ?? null,
    ultimoCiclo: () => stmts.ultimo.get() ?? null,
    definirStatus: (id, status, motivo = null) => protegido(() => {
      stmts.atualizarCiclo.run({ id, status, motivo, agora: agora() });
    }),
    // Fim do ciclo numa única escrita: status, motivo da parada e pendência de limpeza juntos, para
    // nunca ficar gravado um ciclo parado sem a pendência que barra o próximo início.
    encerrarCiclo: (id, { status, motivo = null, limpeza = null }) => protegido(() => {
      stmts.encerrarCiclo.run({ id, status, motivo, limpeza, agora: agora() });
    }),
    // Falha de limpeza (codigo) ou limpeza concluída (null). Não toca em status nem em motivo_codigo.
    registrarLimpeza: (id, codigo) => protegido(() => {
      stmts.registrarLimpeza.run({ id, codigo, agora: agora() });
    }),
    limpezaPendente: () => stmts.limpezaPendente.get() ?? null,
    registrarIdeia: (cicloId, titulo, normalizado) => protegido(() => {
      const id = randomUUID();
      stmts.inserirIdeia.run({ id, cicloId, titulo, normalizado, agora: agora() });
      return id;
    }),
    fecharIdeia: (id, status) => protegido(() => {
      stmts.atualizarIdeia.run({ id, status, agora: agora() });
    }),
    titulosJaVistos: (cicloId) => new Set(stmts.todasDoCiclo.all(cicloId).map((linha) => linha.normalizado)),
    titulosFechados: (cicloId) => new Set(stmts.fechadas.all(cicloId).map((linha) => linha.normalizado)),
    tentativasContadas: (ideiaId) => stmts.contarContadas.get(ideiaId).n,
    iniciarTentativa: (cicloId, ideiaId, numero) => protegido(() => {
      const id = randomUUID();
      stmts.inserirTentativa.run({ id, cicloId, ideiaId, numero, agora: agora() });
      return id;
    }),
    encerrarTentativa: (id, { estado, etapa = null, codigo = null, resumo = null, logRef = null, commitRef = null }) => protegido(() => {
      const r = stmts.encerrarTentativa.run({ id, estado, etapa, codigo, resumo, logRef, commitRef, agora: agora() });
      if (r.changes !== 1) throw new ErroForge('FORGE_CICLO_PERSISTENCIA', undefined, { causa: 'tentativa_inexistente' });
    }),
    contarSucessos: (cicloId) => stmts.contarSucessos.get(cicloId).n,
    fecharPendentes: (cicloId, codigo) => {
      const t = agora();
      db.transaction(() => {
        stmts.fecharTentativasDoCiclo.run({ cicloId, codigo, agora: t });
        stmts.fecharIdeiasDoCiclo.run({ cicloId, agora: t });
      })();
    },
    historicoDeFalhas: () => stmts.historico.all(),
    recuperarNoInicio: () => protegido(() => {
      const t = agora();
      db.transaction(() => {
        stmts.interromperTentativas.run({ agora: t });
        stmts.interromperIdeias.run({ agora: t });
        stmts.interromperCiclos.run({ agora: t });
      })();
    }),
  };
}
