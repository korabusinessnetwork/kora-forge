// O dono abre a carta e quer entender em palavras dele o que mudou. A IA deixa esse parágrafo no
// fim da resposta, marcado, e antes dos portões de teste e build.
const MARCADOR = 'RESUMO PARA O DONO:';

export function resumoDoLog(texto = '') {
  const antesDosPortoes = String(texto).split(/^== /m)[0];
  const inicio = antesDosPortoes.lastIndexOf(MARCADOR);
  if (inicio === -1) return '';
  const depois = antesDosPortoes.slice(inicio + MARCADOR.length);
  return depois.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
}
