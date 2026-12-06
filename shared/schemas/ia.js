import { z } from 'zod';

// Contrato das rotas de IA (ADR-013). Nenhuma saída carrega chave, nem pedaço dela (RN-07).
export const ESTADOS_MOTOR = ['sem-runtime', 'parado', 'cofre-trancado', 'sem-chaves', 'iniciando', 'ligado', 'erro'];

export const motorEstadoSchema = z.strictObject({
  estado: z.enum(ESTADOS_MOTOR),
  detalhe: z.string().nullable(),
  pendente: z.boolean(),
  url: z.string().nullable(),
});

const chaveIaSchema = z.strictObject({
  id: z.string(),
  alias: z.string(),
  status: z.enum(['pendente', 'ativa', 'invalida']),
  testadaEm: z.string().nullable(),
});

export const provedorIaSchema = z.strictObject({
  id: z.string(),
  nome: z.string(),
  link: z.string(),
  dica: z.string(),
  tipo: z.string(),
  formato: z.string(),
  auto: z.boolean(),
  chaves: z.array(chaveIaSchema),
});
export const provedoresIaSchema = z.array(provedorIaSchema);

export const colarChavesEntradaSchema = z.strictObject({
  texto: z.string().min(1).max(20000),
  provedor: z.string().min(1).max(40).optional(),
});

export const colarChavesSaidaSchema = z.strictObject({
  adicionadas: z.array(z.strictObject({ alias: z.string(), provedor: z.string(), nome: z.string() })),
  repetidas: z.number().int().nonnegative(),
  desconhecidas: z.number().int().nonnegative(),
});

export const testeChaveSchema = z.strictObject({
  ok: z.boolean(),
  detalhe: z.string(),
});

export const okSchema = z.strictObject({ ok: z.literal(true) });

export const rankingIaSchema = z.array(z.strictObject({
  id: z.string(),
  nome: z.string(),
  link: z.string(),
  tipo: z.string(),
  categoria: z.enum(['S', 'A', 'B', 'C']),
  motivo: z.string(),
  pontos: z.number(),
  usos: z.array(z.string()),
  reserva: z.boolean(),
  visao: z.boolean(),
  chaves: z.number().int().nonnegative(),
  semCotaAte: z.string().nullable(),
  posicao: z.number().int().positive(),
}));
