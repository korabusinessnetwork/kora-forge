import { z } from 'zod';
import { obter, validarContrato } from './api.js';

const estadoRunSchema = z.enum(['rodando', 'sucesso', 'falha', 'cancelado', 'timeout', 'interrompida']);
const runSchema = z.strictObject({
  id: z.string().min(1),
  comandoId: z.string().min(1),
  cmd: z.string().min(1),
  estado: estadoRunSchema,
  exitCode: z.number().int().nullable(),
  iniciadoEm: z.string().min(1),
  terminadoEm: z.string().nullable(),
  duracaoMs: z.number().int().nonnegative().nullable(),
});
const listaRunsSchema = z.strictObject({
  runs: z.array(runSchema),
  total: z.number().int().nonnegative(),
});
const logsRunSchema = z.strictObject({
  runId: z.string().min(1),
  linhas: z.array(z.strictObject({
    id: z.number().int().positive(),
    stream: z.enum(['stdout', 'stderr']),
    linha: z.string(),
    ts: z.string().min(1),
  })),
  paginacao: z.strictObject({
    limite: z.number().int().min(1).max(200),
    deslocamento: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    temMais: z.boolean(),
  }),
  semLogsPersistidos: z.boolean(),
  aviso: z.string().nullable(),
});
const idSchema = z.string().min(1);
const paginaSchema = z.strictObject({
  limite: z.number().int().min(1).max(200).default(50),
  deslocamento: z.number().int().nonnegative().max(1000000).default(0),
});

export async function listarRunsProjeto(projetoId) {
  const id = idSchema.parse(projetoId);
  return validarContrato(listaRunsSchema, await obter(`/projects/${encodeURIComponent(id)}/runs`));
}

export async function listarLogsRun(projetoId, runId, pagina = {}) {
  const projeto = idSchema.parse(projetoId);
  const run = idSchema.parse(runId);
  const { limite, deslocamento } = paginaSchema.parse(pagina);
  const query = new URLSearchParams({ limite: String(limite), deslocamento: String(deslocamento) });
  return validarContrato(
    logsRunSchema,
    await obter(`/projects/${encodeURIComponent(projeto)}/runs/${encodeURIComponent(run)}/logs?${query}`),
  );
}
