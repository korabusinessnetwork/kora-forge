import { ErroForge } from '../../../lib/erro.js';

// Critério 14: tudo que sai do ambiente isolado é dado hostil. Esta validação roda antes de
// qualquer objeto tocar a branch do ciclo e nunca executa o conteúdo. Ela é deliberadamente
// restrita (ASCII, só arquivos regulares): o que for diferente é recusado, não adaptado.
export const LIMITES_IMPORTACAO = Object.freeze({
  entradas: 2000,
  bytesPorArquivo: 5 * 1024 * 1024,
  bytesTotal: 50 * 1024 * 1024,
  caminho: 4096,
  segmento: 255,
});

const CARACTERES_PERMITIDOS = /^[a-zA-Z0-9._/ -]+$/;
const NOME_RESERVADO = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:[. ]|$)/i;
const ALIAS_GIT = /^git~\d+$/i;

function recusar(motivo) {
  throw new ErroForge('FORGE_CICLO_SAIDA_INVALIDA', undefined, { motivo });
}

export function validarSaidaIsolada(entradas, limites = LIMITES_IMPORTACAO) {
  if (!Array.isArray(entradas) || entradas.length > limites.entradas) recusar('lista');
  const arquivos = new Set();
  const diretorios = new Map();
  let total = 0;
  for (const entrada of entradas) {
    if (!entrada || entrada.modo !== '100644' || typeof entrada.caminho !== 'string' || !Number.isSafeInteger(entrada.bytes) || entrada.bytes < 0) {
      recusar('entrada');
    }
    if (entrada.bytes > limites.bytesPorArquivo) recusar('tamanho');
    total += entrada.bytes;
    if (total > limites.bytesTotal) recusar('total');
    const { caminho } = entrada;
    if (!caminho || caminho.length > limites.caminho || !CARACTERES_PERMITIDOS.test(caminho)) recusar('caminho');
    const partes = caminho.split('/');
    for (const parte of partes) {
      const proibida = !parte
        || parte.length > limites.segmento
        || parte === '.' || parte === '..'
        || /[. ]$/.test(parte)
        || parte.toLowerCase() === '.git'
        || ALIAS_GIT.test(parte)
        || NOME_RESERVADO.test(parte);
      if (proibida) recusar('caminho');
    }
    let prefixo = '';
    for (const parte of partes.slice(0, -1)) {
      prefixo = prefixo ? `${prefixo}/${parte}` : parte;
      const chave = prefixo.toLowerCase();
      if (diretorios.has(chave) && diretorios.get(chave) !== prefixo) recusar('colisao');
      diretorios.set(chave, prefixo);
    }
    const chave = caminho.toLowerCase();
    for (const outro of arquivos) {
      if (chave === outro || chave.startsWith(`${outro}/`) || outro.startsWith(`${chave}/`)) recusar('colisao');
    }
    arquivos.add(chave);
  }
  return { entradas: entradas.length, bytes: total };
}
