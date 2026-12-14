import {
  conversaComMensagensSchema,
  conversaSchema,
  conversasSchema,
  eventoChatSchema,
  modelosChatSchema,
  paginaConversasSchema,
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
export async function listarPaginaConversas(projetoId, antes) {
  const q = new URLSearchParams({ limite: '30' });
  if (projetoId) q.set('projeto', projetoId);
  if (antes) q.set('antes', antes);
  return validarContrato(paginaConversasSchema, await obter(`/chat/conversas/pagina?${q}`));
}
export async function criarConversa(dados) {
  return validarContrato(conversaSchema, await enviar('/chat/conversas', dados));
}
export async function obterConversa(id, antes) {
  const q = antes ? `?antes=${encodeURIComponent(antes)}` : '';
  return validarContrato(conversaComMensagensSchema, await obter(`/chat/conversas/${encodeURIComponent(id)}${q}`));
}
export async function removerConversa(id) {
  return validarContrato(okSchema, await requisitar('DELETE', `/chat/conversas/${encodeURIComponent(id)}`));
}
// Eventos: { delta } | { raciocinio } | { fim, mensagemId, modelo } | { erro, mensagemId }
export async function enviarMensagem(id, entrada, onEvento, opcoes) {
  return requisitarStream(`/chat/conversas/${encodeURIComponent(id)}/mensagens`, entrada, onEvento, { ...opcoes, schemaEvento: eventoChatSchema });
}
