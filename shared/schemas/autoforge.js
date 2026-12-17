import { z } from 'zod';

// Contrato do AutoForge (ADR-014). Uma rodada de melhoria do próprio Forge, isolada numa worktree.
export const STATUS_AUTOFORGE = ['trabalhando', 'revisao', 'falhou', 'aprovada', 'descartada', 'interrompida'];

export const subagenteAutoForgeSchema = z.strictObject({
  id: z.string().min(1).max(128),
  papel: z.string().min(1).max(40),
  tarefa: z.string().min(1).max(180),
  atividade: z.string().min(1).max(80),
  estado: z.enum(['trabalhando', 'aguardando', 'concluido', 'falhou']),
});

export const rodadaAutoForgeSchema = z.strictObject({
  id: z.string(),
  branch: z.string(),
  modo: z.enum(['melhoria', 'audit']),
  pedido: z.string().max(2000).nullable(),
  status: z.enum(STATUS_AUTOFORGE),
  commitResumo: z.string().nullable(),
  diffEstatistica: z.string().nullable(),
  testes: z.enum(['ok', 'falhou']).nullable(),
  build: z.enum(['ok', 'falhou']).nullable(),
  erro: z.string().nullable(),
  atualizarPrograma: z.boolean(),
  atividadeEstado: z.enum(['aguardando', 'disponivel', 'indisponivel']),
  atividadeErro: z.string().nullable(),
  atividadePrincipal: z.string().min(1).max(80).nullable().optional(),
  subagentes: z.array(subagenteAutoForgeSchema).max(100),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});

export const evidenciaLoteAutoForgeSchema = z.strictObject({
  caminho: z.string().min(1).max(300),
  referencia: z.string().min(1).max(160),
  motivo: z.string().min(1).max(300),
});

export const propostaGeradaAutoForgeSchema = z.strictObject({
  ordem: z.number().int().min(1).max(10),
  tipo: z.string().trim().min(1).max(40),
  titulo: z.string().trim().min(1).max(120),
  justificativa: z.string().trim().min(1).max(600),
  evidencias: z.array(evidenciaLoteAutoForgeSchema).min(1).max(5),
  impactoEsperado: z.string().trim().min(1).max(250),
  escopo: z.string().trim().min(1).max(400),
  criteriosAceite: z.array(z.string().trim().min(1).max(250)).min(1).max(6),
  risco: z.string().trim().min(1).max(250),
});

export const propostasGeradasAutoForgeSchema = z.strictObject({
  propostas: z.array(propostaGeradaAutoForgeSchema).length(10),
});

export const propostaLoteAutoForgeSchema = propostaGeradaAutoForgeSchema.extend({
  id: z.string().min(1),
  loteId: z.string().min(1),
  status: z.enum(['proposta', 'aprovada', 'descartada', 'executando', 'revisao', 'falhou', 'concluida']),
  rodadaId: z.string().nullable(),
  erro: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});

export const loteAutoForgeSchema = z.strictObject({
  id: z.string().min(1),
  status: z.enum(['gerando', 'revisao', 'falhou', 'interrompido', 'concluido']),
  erro: z.string().nullable(),
  propostas: z.array(propostaLoteAutoForgeSchema).max(10),
  emExecucao: z.boolean().optional(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});

export const criarLoteAutoForgeSchema = z.strictObject({});
export const acaoLoteAutoForgeSchema = z.strictObject({});
export const parametrosPropostaLoteAutoForgeSchema = z.strictObject({
  loteId: z.string().min(1).max(64),
  propostaId: z.string().min(1).max(64),
});
export const acaoPropostaLoteAutoForgeSchema = z.strictObject({
  proposta: propostaLoteAutoForgeSchema,
});
export const executarPropostaLoteAutoForgeSchema = z.strictObject({
  proposta: propostaLoteAutoForgeSchema,
  rodada: rodadaAutoForgeSchema,
});

export const listaAutoForgeSchema = z.strictObject({
  rodadas: z.array(rodadaAutoForgeSchema),
  lotes: z.array(loteAutoForgeSchema),
  atualizacaoPendente: z.boolean(),
});
// Etapas que o motor do ciclo aceita persistir. Valor vindo do ambiente isolado fora desta lista vira
// 'desconhecida': o ambiente é hostil e não escolhe o texto que a tela mostra.
export const ETAPAS_CICLO_AUTOFORGE = Object.freeze([
  'selecao', 'preparacao', 'ia', 'build', 'testes', 'review', 'commit', 'importacao', 'limpeza', 'concluida', 'desconhecida',
]);
export const CODIGO_CICLO_AUTOFORGE = /^FORGE_[A-Z0-9_]{1,60}$/;
export const LOG_REF_CICLO_AUTOFORGE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
export const LIMITES_HISTORICO_CICLO = Object.freeze({ ideia: 160, resumo: 240, logRef: 200, codigo: 66 });

export const cicloIniciadoAutoForgeSchema = z.strictObject({
  cicloId: z.string().uuid(),
  branch: z.string().min(1).max(120),
});

export const estadoCicloAutoForgeSchema = z.strictObject({
  status: z.literal('bloqueado'),
  motivoCodigo: z.literal('FORGE_CICLO_INDISPONIVEL'),
  controles: z.array(z.strictObject({
    id: z.string().min(1).max(40),
    rotulo: z.string().min(1).max(120),
    criterio: z.number().int(),
    atendido: z.boolean(),
  })).max(20),
  historico: z.array(z.strictObject({
    id: z.string(),
    cicloId: z.string(),
    ideia: z.string().max(LIMITES_HISTORICO_CICLO.ideia),
    tentativa: z.number().int().min(1).max(3),
    estado: z.enum(['falha', 'interrompida']),
    etapa: z.enum(ETAPAS_CICLO_AUTOFORGE).nullable(),
    codigo: z.string().max(LIMITES_HISTORICO_CICLO.codigo).regex(CODIGO_CICLO_AUTOFORGE).nullable(),
    resumo: z.string().max(LIMITES_HISTORICO_CICLO.resumo).nullable(),
    logRef: z.string().max(LIMITES_HISTORICO_CICLO.logRef).regex(LOG_REF_CICLO_AUTOFORGE).nullable(),
    criadoEm: z.string(),
    encerradoEm: z.string().nullable(),
  })).max(100),
});
export const iniciarCicloAutoForgeSchema = z.strictObject({});
export const pararCicloAutoForgeSchema = z.strictObject({});
export const criarRodadaAutoForgeSchema = z.strictObject({
  modo: z.enum(['melhoria', 'audit']).default('melhoria'),
  pedido: z.string().max(2000).nullable().default(null),
});

export const aprovacaoAutoForgeSchema = z.strictObject({
  rodada: rodadaAutoForgeSchema,
  reiniciar: z.boolean(),
});

export const logAutoForgeSchema = z.strictObject({ texto: z.string(), resumo: z.string().nullable() });
export const atualizacaoAutoForgeSchema = z.strictObject({ solicitado: z.boolean() });
export const solicitarAtualizacaoAutoForgeSchema = z.strictObject({});
