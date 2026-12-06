import { z } from 'zod';
import { alterar, obter, validarContrato } from './api.js';

const configSchema = z.strictObject({ ligado: z.boolean(), provedor: z.literal('ia-gratis') });

// Copiloto com IA Grátis (ADR-013): liga e desliga. Desligado por padrão.
export async function obterConfigCopiloto() {
  return validarContrato(configSchema, await obter('/copilot/config'));
}
export async function alterarCopiloto(ligado) {
  return validarContrato(configSchema, await alterar('/copilot/config', { ligado }));
}
