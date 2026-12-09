import {
  aprovacaoAutoForgeSchema,
  listaAutoForgeSchema,
  logAutoForgeSchema,
  rodadaAutoForgeSchema,
} from '@shared/schemas/autoforge.js';
import { enviar, obter, validarContrato } from './api.js';

// AutoForge (ADR-014): rodadas de melhoria do próprio Forge, sempre isoladas numa worktree.
export async function obterRodadas() {
  return validarContrato(listaAutoForgeSchema, await obter('/autoforge'));
}

export async function criarRodada() {
  return validarContrato(rodadaAutoForgeSchema, await enviar('/autoforge/rodadas', {}));
}

export async function obterLog(id) {
  return validarContrato(logAutoForgeSchema, await obter(`/autoforge/rodadas/${encodeURIComponent(id)}/log`));
}

export async function aprovarRodada(id) {
  return validarContrato(aprovacaoAutoForgeSchema, await enviar(`/autoforge/rodadas/${encodeURIComponent(id)}/aprovar`, {}));
}

export async function descartarRodada(id) {
  return validarContrato(rodadaAutoForgeSchema, await enviar(`/autoforge/rodadas/${encodeURIComponent(id)}/descartar`, {}));
}
