import { z } from 'zod';
import { ESTADOS_COFRE } from './health.js';

// A senha mestre só atravessa a fronteira na entrada. Nenhuma saída carrega senha ou segredo.
export const cofreSenhaSchema = z.strictObject({
  senha: z.string().min(1).max(512),
});

export const cofreEstadoSchema = z.strictObject({
  estado: z.enum(ESTADOS_COFRE),
});
