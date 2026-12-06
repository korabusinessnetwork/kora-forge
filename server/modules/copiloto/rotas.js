import { z } from 'zod';
import { IDS_ETAPAS_COPILOTO } from '../../../shared/copiloto/etapas.js';
import { validar } from '../../lib/validar.js';

const configSchema = z.strictObject({ ligado: z.boolean(), provedor: z.literal('ia-gratis') });
const configPatchSchema = z.strictObject({ ligado: z.boolean() });
const sugerirSchema = z.strictObject({
  etapa: z.string().min(1).max(60),
  entrada: z.record(z.string(), z.unknown()),
  projetoId: z.string().min(1).nullable().optional(),
});
const sugestaoSchema = z.strictObject({
  etapa: z.enum(IDS_ETAPAS_COPILOTO),
  versao: z.number().int().positive(),
  origem: z.enum(['copiloto', 'fallback']),
  motivo: z.string().nullable(),
  saida: z.record(z.string(), z.unknown()),
});

export default async function rotasCopiloto(app, { copiloto }) {
  app.get('/copilot/config', { config: { schemaSaida: configSchema } }, async () => copiloto.config());
  app.patch('/copilot/config', { config: { schemaSaida: configSchema } }, async (request) => copiloto.configurar(validar(configPatchSchema, request.body ?? {})));
  app.post('/copilot/sugerir', { config: { schemaSaida: sugestaoSchema } }, async (request) => copiloto.sugerir(validar(sugerirSchema, request.body ?? {})));
}
