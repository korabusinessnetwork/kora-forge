import {
  colarChavesSaidaSchema,
  motorEstadoSchema,
  memoriaObsidianaSchema,
  okSchema,
  provedoresIaSchema,
  rankingIaSchema,
  relatorioIaSchema,
  testeChaveSchema,
} from '@shared/schemas/ia.js';
import { enviar, obter, requisitar, validarContrato } from './api.js';

// Chaves de IA e motor auxiliar (ADR-013). Nenhuma resposta traz o valor de uma chave.
export async function obterMotor() {
  return validarContrato(motorEstadoSchema, await obter('/ia/motor'));
}
export async function iniciarMotor() {
  return validarContrato(motorEstadoSchema, await enviar('/ia/motor/iniciar', {}));
}
export async function obterProvedores() {
  return validarContrato(provedoresIaSchema, await obter('/ia/provedores'));
}
export async function obterRanking() {
  return validarContrato(rankingIaSchema, await obter('/ia/ranking'));
}
export async function colarChaves(texto, provedor) {
  return validarContrato(colarChavesSaidaSchema, await enviar('/ia/chaves/colar', provedor ? { texto, provedor } : { texto }));
}
export async function testarChave(id) {
  return validarContrato(testeChaveSchema, await enviar(`/ia/chaves/${encodeURIComponent(id)}/testar`, {}));
}
export async function removerChave(id) {
  return validarContrato(okSchema, await requisitar('DELETE', `/ia/chaves/${encodeURIComponent(id)}`));
}
export async function obterRelatorioIa() {
  return validarContrato(relatorioIaSchema, await obter('/ia/relatorio'));
}
export async function gerarRelatorioIa() {
  return validarContrato(relatorioIaSchema, await enviar('/ia/relatorio/gerar', {}));
}
export async function obterMemoriaObsidiana() {
  return validarContrato(memoriaObsidianaSchema, await obter('/ia/memoria'));
}
export async function sincronizarMemoriaObsidiana() {
  return validarContrato(memoriaObsidianaSchema, await enviar('/ia/memoria/sincronizar', {}));
}
