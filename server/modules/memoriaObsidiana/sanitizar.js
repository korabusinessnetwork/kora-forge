const CAMPOS_PERMITIDOS = new Set([
  'id', 'projectId', 'project_id', 'slug', 'nome', 'projeto', 'area', 'etapa', 'modelo', 'provedor',
  'status', 'estado', 'exit_code', 'exitCode', 'duration_ms', 'duracao_ms', 'duracaoMs',
  'seg', 'tokens_in', 'tokens_out', 'tokens_entrada', 'tokens_saida', 'tokensEntrada', 'tokensSaida',
  'tokens_cache_leitura', 'tokens_cache_escrita', 'tokensCacheLeitura', 'tokensCacheEscrita',
  'custo_estimado', 'custoEstimadoUsd', 'erroCodigo', 'codigo', 'tipo', 'ferramenta',
  'tool', 'acao', 'modo', 'testes', 'build', 'resultado', 'operacao', 'method',
  'route', 'statusCode', 'falhas', 'total', 'intencao', 'timestamp', 'preferencia', 'correcao', 'origem', 'resumo',
  'comandoId', 'atualizarPrograma',
]);

const VALOR_SECRETO = /\b(?:Bearer\s+\S+|sk-[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{20,}|api[_-]?key\s*[:=]\s*\S+|password\s*[:=]\s*\S+|secret\s*[:=]\s*\S+)\b/gi;
const CAMINHO_PESSOAL = /\b[A-Z]:\\Users\\[^\\\s]+(?:\\[^\s]*)?/gi;
const CAMINHO_PESSOAL_POSIX = /\/(?:home|Users)\/[^/\s"'`]+(?:\/[^\s"'`]*)?/gi;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const CAMPO_SENSIVEL = /(?:prompt|resposta|response|conteudo|content|pedido|body|header|authorization|cookie|senha|password|secret|api.?key|chave|stack|stdout|stderr|argumentos|args|caminho|path|arquivo|imagem)/i;

function sanitizarCodigo(valor) {
  const texto = String(valor)
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(VALOR_SECRETO, '[redigido]');
  if (texto.includes('[redigido]')) return '[redigido]';
  return texto.replace(/[^A-Z0-9_-]/gi, '').slice(0, 80);
}

function sanitizarTexto(valor) {
  return String(valor)
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(VALOR_SECRETO, '[redigido]')
    .replace(CAMINHO_PESSOAL, '[caminho]')
    .replace(CAMINHO_PESSOAL_POSIX, '[caminho]')
    .replace(EMAIL, '[email]')
    .replace(/[<>|`()*_#!\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

function copiarSeguro(valor, profundidade = 0) {
  if (profundidade > 3 || valor === null || typeof valor !== 'object') return undefined;
  if (Array.isArray(valor)) return valor.slice(0, 10).map((item) => copiarSeguro(item, profundidade + 1)).filter((item) => item !== undefined);
  const saida = {};
  for (const [chave, item] of Object.entries(valor)) {
    if (!CAMPOS_PERMITIDOS.has(chave) || CAMPO_SENSIVEL.test(chave) && !['tokens_in', 'tokens_out', 'tokensEntrada', 'tokensSaida', 'tokens_cache_leitura', 'tokens_cache_escrita', 'tokensCacheLeitura', 'tokensCacheEscrita'].includes(chave)) continue;
    if (typeof item === 'string') {
      const texto = ['codigo', 'erroCodigo'].includes(chave) ? sanitizarCodigo(item) : sanitizarTexto(item);
      if (texto) saida[chave] = texto;
    } else if (typeof item === 'number' && Number.isFinite(item)) {
      saida[chave] = item;
    } else if (typeof item === 'boolean' || item === null) {
      saida[chave] = item;
    } else {
      const aninhado = copiarSeguro(item, profundidade + 1);
      if (aninhado !== undefined) saida[chave] = aninhado;
    }
  }
  return saida;
}

export function sanitizarPayload(payload) {
  if (typeof payload === 'string') {
    const texto = sanitizarTexto(payload);
    return texto ? { resumo: texto } : {};
  }
  return copiarSeguro(payload) ?? {};
}

export function resumirPayload(payload) {
  const seguro = sanitizarPayload(payload);
  return Object.entries(seguro)
    .map(([chave, valor]) => {
      const texto = typeof valor === 'object' ? JSON.stringify(valor) : String(valor);
      return `${chave}: ${['codigo', 'erroCodigo'].includes(chave) && typeof valor === 'string' ? `\`${texto}\`` : texto}`;
    })
    .join(' · ')
    .slice(0, 500);
}

export function interpretarJson(valor) {
  if (typeof valor !== 'string') return valor;
  try {
    return JSON.parse(valor);
  } catch {
    return valor;
  }
}

export function sanitizarMarkdown(texto) {
  return String(texto ?? '')
    .replace(VALOR_SECRETO, '[redigido]')
    .replace(CAMINHO_PESSOAL, '[caminho]')
    .replace(CAMINHO_PESSOAL_POSIX, '[caminho]')
    .replace(EMAIL, '[email]')
    .replace(/(?:authorization|x-forge-token|api[_-]?key|password|secret)\s*[:=]\s*\S+/gi, '[redigido]');
}
