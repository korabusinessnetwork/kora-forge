// O recado é a última fala da IA antes dos portões, a resposta de três linhas que o prompt pede:
// o que mudou, por quê e como verificou. O log é texto formatado, então a leitura é por linha.
const LINHA_DE_FERRAMENTA =
  /^(bash|read|edit|write|glob|grep|list|skill|todowrite|task|webfetch|patch|multiedit|question|batch|ferramenta):/i;

const LINHA_DE_ESTADO =
  /^(pensando:|\(passo concluído|\(tentando de novo\)|\(esperando|\[\.\.\.começo do log cortado)/;

export function recadoDoLog(texto = '') {
  const semPortoes = String(texto).split(/^== /m)[0];
  const uteis = semPortoes
    .split('\n')
    .filter((linha) => {
      const limpa = linha.trim();
      if (!limpa) return true;
      return !LINHA_DE_FERRAMENTA.test(limpa) && !LINHA_DE_ESTADO.test(limpa);
    })
    .join('\n');
  const blocos = uteis.split(/\n{2,}/).map((bloco) => bloco.trim()).filter(Boolean);
  return blocos.at(-1) ?? '';
}
