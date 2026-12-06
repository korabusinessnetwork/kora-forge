import { cofreEstadoSchema } from '@shared/schemas/cofre.js';
import { enviar, validarContrato } from './api.js';

// Cofre (ADR-006). A senha só sai do browser nestas chamadas; a resposta traz só o estado.
export async function criarCofre(senha) {
  return validarContrato(cofreEstadoSchema, await enviar('/vault/criar', { senha }));
}
export async function destrancarCofre(senha) {
  return validarContrato(cofreEstadoSchema, await enviar('/vault/destrancar', { senha }));
}
export async function trancarCofre() {
  return validarContrato(cofreEstadoSchema, await enviar('/vault/trancar', {}));
}
