import { z } from 'zod';

// Contrato do AutoForge (ADR-014). Uma rodada de melhoria do próprio Forge, isolada numa worktree.
export const STATUS_AUTOFORGE = ['trabalhando', 'revisao', 'falhou', 'aprovada', 'descartada', 'interrompida'];

export const rodadaAutoForgeSchema = z.strictObject({
  id: z.string(),
  branch: z.string(),
  status: z.enum(STATUS_AUTOFORGE),
  commitResumo: z.string().nullable(),
  diffEstatistica: z.string().nullable(),
  testes: z.enum(['ok', 'falhou']).nullable(),
  build: z.enum(['ok', 'falhou']).nullable(),
  erro: z.string().nullable(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});

export const listaAutoForgeSchema = z.strictObject({ rodadas: z.array(rodadaAutoForgeSchema) });

export const aprovacaoAutoForgeSchema = z.strictObject({
  rodada: rodadaAutoForgeSchema,
  reiniciar: z.boolean(),
});

export const logAutoForgeSchema = z.strictObject({ texto: z.string(), resumo: z.string().nullable() });
