import {
  conversaComMensagensSchema,
  conversaSchema,
  conversasSchema,
  eventoChatSchema,
  modelosChatSchema,
} from '@shared/schemas/chat.js';
import { okSchema } from '@shared/schemas/ia.js';
import { enviar, obter, requisitar, requisitarStream, validarContrato } from './api.js';

export async function listarModelosChat() {
  return validarContrato(modelosChatSchema, await obter('/chat/modelos'));
}
export async function listarConversas(projetoId) {
  const q = projetoId ? `?projeto=${encodeURIComponent(projetoId)}` : '';
  return validarContrato(conversasSchema, await obter(`/chat/conversas${q}`));
}
export async function criarConversa(dados) {
  return validarContrato(conversaSchema, await enviar('/chat/conversas', dados));
}
export async function obterConversa(id) {
  return validarContrato(conversaComMensagensSchema, await obter(`/chat/conversas/${encodeURIComponent(id)}`));
}
export async function removerConversa(id) {
  return validarContrato(okSchema, await requisitar('DELETE', `/chat/conversas/${encodeURIComponent(id)}`));
}
// Eventos: { delta } | { raciocinio } | { fim, mensagemId, modelo } | { erro, mensagemId }
export async function enviarMensagem(id, entrada, onEvento, opcoes) {
  return requisitarStream(`/chat/conversas/${encodeURIComponent(id)}/mensagens`, entrada, onEvento, { ...opcoes, schemaEvento: eventoChatSchema });
}
