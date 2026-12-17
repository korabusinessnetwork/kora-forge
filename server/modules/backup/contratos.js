import { z } from 'zod';

export const nomeBackupSchema = z.string().regex(/^(?:automatico|manual)-\d{8}T\d{9}Z-[a-f0-9]{32}\.sqlite$/);
export const backupSchema = z.object({
  nome: nomeBackupSchema,
  tipo: z.enum(['automatico', 'manual']),
  tamanho: z.number().int().nonnegative(),
}).strict();
export const listaBackupsSchema = z.object({
  backups: z.array(backupSchema),
  pendente: z.boolean(),
}).strict();
export const confirmacaoSchema = z.object({ confirmado: z.literal(true) }).strict();
export const prepararSchema = z.object({ nome: nomeBackupSchema }).strict();
export const confirmarRestauracaoSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  confirmado: z.literal(true),
}).strict();
export const planoRestauracaoSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{32}$/),
  nome: nomeBackupSchema,
}).strict();
export const restauracaoPendenteSchema = z.object({
  pendente: z.literal(true),
  reinicioAutomatico: z.boolean(),
}).strict();
export const exportacaoSchema = z.object({
  arquivo: z.string().regex(/^eventos-\d{8}T\d{9}Z-[a-f0-9]{32}\.jsonl$/),
  total: z.number().int().nonnegative(),
}).strict();
export const nomeExportacaoSchema = z.string().regex(/^eventos-\d{8}T\d{9}Z-[a-f0-9]{32}\.jsonl$/);
