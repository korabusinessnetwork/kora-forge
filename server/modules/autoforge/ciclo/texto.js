import { sanitizarPayload } from '../../memoriaObsidiana/sanitizar.js';
import { CODIGO_CICLO_AUTOFORGE, ETAPAS_CICLO_AUTOFORGE, LOG_REF_CICLO_AUTOFORGE } from '../../../../shared/schemas/autoforge.js';

const SEQUENCIA_LONGA = /[A-Za-z0-9+/=_-]{32,}/g;

// Chave de comparação das ideias: sem acento, caixa, pontuação ou espaços repetidos.
export function normalizarTitulo(titulo) {
  return String(titulo ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Resumo de falha persistido: sem segredo, caminho pessoal, e-mail nem sequência que lembre token.
export function sanearResumo(texto, limite = 240) {
  const base = sanitizarPayload(String(texto ?? '')).resumo ?? '';
  return base.replace(SEQUENCIA_LONGA, '[redigido]').slice(0, limite);
}

// O ambiente isolado é hostil: código, etapa e referência de log que ele devolve só são gravados
// quando cabem no formato fechado do contrato; o resto vira um valor neutro, nunca texto livre.
export function sanearCodigo(codigo, padrao = 'FORGE_INTERNAL') {
  return typeof codigo === 'string' && CODIGO_CICLO_AUTOFORGE.test(codigo) ? codigo : padrao;
}

export function sanearEtapa(etapa) {
  return typeof etapa === 'string' && ETAPAS_CICLO_AUTOFORGE.includes(etapa) ? etapa : 'desconhecida';
}

export function sanearLogRef(logRef) {
  if (typeof logRef !== 'string' || !LOG_REF_CICLO_AUTOFORGE.test(logRef)) return null;
  return logRef.split('/').some((parte) => parte === '..' || parte === '.' || parte === '') ? null : logRef;
}
