// O pedido de uma rodada nasce de dois jeitos: texto livre que o dono digitou, ou a proposta de um
// lote serializada em JSON pelo servidor (tipo, titulo, justificativa, evidencias...). Mostrar o JSON
// cru na caixa de correio obriga o dono a ler chave e aspas. Esta função decide qual dos dois é, sem
// nunca lançar: JSON inválido ou fora da forma volta como texto, do jeito que veio.

function textoOuVazio(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

// Evidência do lote é objeto { caminho, referencia, motivo }; pedidos antigos podem trazer string.
function lerEvidencia(evidencia) {
  if (typeof evidencia === 'string') {
    const texto = evidencia.trim();
    return texto ? { caminho: '', referencia: '', motivo: texto } : null;
  }
  if (!evidencia || typeof evidencia !== 'object' || Array.isArray(evidencia)) return null;
  const caminho = textoOuVazio(evidencia.caminho);
  const referencia = textoOuVazio(evidencia.referencia);
  const motivo = textoOuVazio(evidencia.motivo);
  if (!caminho && !referencia && !motivo) return null;
  return { caminho, referencia, motivo };
}

// Uma melhoria só conta como tal se tiver título: é o mínimo para a lista fazer sentido.
function lerMelhoria(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const titulo = textoOuVazio(item.titulo);
  if (!titulo) return null;
  const evidencias = Array.isArray(item.evidencias)
    ? item.evidencias.map(lerEvidencia).filter(Boolean)
    : [];
  return {
    tipo: textoOuVazio(item.tipo),
    titulo,
    justificativa: textoOuVazio(item.justificativa),
    evidencias,
    impactoEsperado: textoOuVazio(item.impactoEsperado),
  };
}

export function lerPedido(pedido) {
  const texto = typeof pedido === 'string' ? pedido.trim() : '';
  if (!texto) return { forma: 'vazio' };
  const comeco = texto[0];
  if (comeco !== '[' && comeco !== '{') return { forma: 'texto', texto };

  let dado;
  try {
    dado = JSON.parse(texto);
  } catch {
    return { forma: 'texto', texto };
  }

  const lista = Array.isArray(dado) ? dado : [dado];
  const melhorias = lista.map(lerMelhoria);
  // Basta um item fora da forma para a leitura deixar de ser confiável: aí mostra o texto inteiro,
  // em vez de esconder parte do que o dono pediu.
  if (melhorias.length === 0 || melhorias.some((melhoria) => melhoria === null)) {
    return { forma: 'texto', texto };
  }
  return { forma: 'melhorias', melhorias };
}
