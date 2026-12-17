import {
  acaoPropostaLoteAutoForgeSchema,
  aprovacaoAutoForgeSchema,
  atualizacaoAutoForgeSchema,
  executarPropostaLoteAutoForgeSchema,
  estadoCicloAutoForgeSchema,
  listaAutoForgeSchema,
  loteAutoForgeSchema,
  logAutoForgeSchema,
  rodadaAutoForgeSchema,
} from '@shared/schemas/autoforge.js';
import { enviar, obter, validarContrato } from './api.js';

// AutoForge (ADR-014): rodadas de melhoria do próprio Forge, sempre isoladas numa worktree.
export async function obterRodadas() {
  return validarContrato(listaAutoForgeSchema, await obter('/autoforge'));
}

export async function obterEstadoCicloAutoForge() {
  return validarContrato(estadoCicloAutoForgeSchema, await obter('/autoforge/ciclo'));
}

export async function criarRodada({ modo = 'melhoria', pedido = '' } = {}) {
  const normalizado = typeof pedido === 'string' ? pedido.trim() : null;
  return validarContrato(rodadaAutoForgeSchema, await enviar('/autoforge/rodadas', {
    modo,
    pedido: normalizado || null,
  }));
}

export async function gerarLoteAutoForge() {
  return validarContrato(loteAutoForgeSchema, await enviar('/autoforge/lotes', {}));
}

export async function aprovarPropostaLote(loteId, propostaId) {
  return validarContrato(
    acaoPropostaLoteAutoForgeSchema,
    await enviar(`/autoforge/lotes/${encodeURIComponent(loteId)}/propostas/${encodeURIComponent(propostaId)}/aprovar`, {}),
  );
}

export async function desaprovarPropostaLote(loteId, propostaId) {
  return validarContrato(
    acaoPropostaLoteAutoForgeSchema,
    await enviar(`/autoforge/lotes/${encodeURIComponent(loteId)}/propostas/${encodeURIComponent(propostaId)}/desaprovar`, {}),
  );
}

export async function descartarPropostaLote(loteId, propostaId) {
  return validarContrato(
    acaoPropostaLoteAutoForgeSchema,
    await enviar(`/autoforge/lotes/${encodeURIComponent(loteId)}/propostas/${encodeURIComponent(propostaId)}/descartar`, {}),
  );
}

export async function executarPropostaLote(loteId, propostaId) {
  return validarContrato(
    executarPropostaLoteAutoForgeSchema,
    await enviar(`/autoforge/lotes/${encodeURIComponent(loteId)}/propostas/${encodeURIComponent(propostaId)}/executar`, {}),
  );
}

export async function executarSelecionadasLote(loteId) {
  return validarContrato(
    loteAutoForgeSchema,
    await enviar(`/autoforge/lotes/${encodeURIComponent(loteId)}/executar-selecionadas`, {}),
  );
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

export async function solicitarAtualizacaoAutoForge() {
  return validarContrato(atualizacaoAutoForgeSchema, await enviar('/autoforge/atualizar', {}));
}
