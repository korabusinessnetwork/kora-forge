import { MAX_IMAGEM_DATA_URL_CHARS } from '../../../shared/schemas/chat.js';

// Reduz a imagem para no máximo 1568px e JPEG (menos tokens e menos espaço no banco).
const LADO_MAXIMO = 1568;
const QUALIDADES = [0.85, 0.65, 0.45, 0.25, 0.1];

export function lerComoDataUrl(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result);
    leitor.onerror = () => rejeitar(new Error('Não foi possível ler a imagem. Tente outro arquivo.'));
    leitor.readAsDataURL(arquivo);
  });
}

function comprimir(img) {
  return new Promise((resolver, rejeitar) => {
    try {
      let largura = img.width;
      let altura = img.height;
      if (!largura || !altura) throw new Error('A imagem não tem dimensões válidas.');
      const escalaInicial = Math.min(1, LADO_MAXIMO / Math.max(largura, altura));
      largura = Math.max(1, Math.round(largura * escalaInicial));
      altura = Math.max(1, Math.round(altura * escalaInicial));

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Não foi possível preparar a imagem. Tente outro arquivo.');

      for (let tentativa = 0; tentativa < 12; tentativa += 1) {
        canvas.width = largura;
        canvas.height = altura;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, largura, altura);
        ctx.drawImage(img, 0, 0, largura, altura);
        for (const qualidade of QUALIDADES) {
          const resultado = canvas.toDataURL('image/jpeg', qualidade);
          if (resultado.length <= MAX_IMAGEM_DATA_URL_CHARS) {
            resolver(resultado);
            return;
          }
        }
        largura = Math.max(1, Math.floor(largura * 0.75));
        altura = Math.max(1, Math.floor(altura * 0.75));
      }
      rejeitar(new Error('A imagem continua grande demais após a compressão. Escolha uma imagem menor e tente novamente.'));
    } catch (erro) {
      rejeitar(erro);
    }
  });
}

export async function reduzirImagem(arquivo) {
  const original = await lerComoDataUrl(arquivo);
  if (typeof document === 'undefined') {
    if (original.length <= MAX_IMAGEM_DATA_URL_CHARS) return original;
    throw new Error('A imagem excede o limite de tamanho. Abra o Chat no navegador e tente novamente.');
  }
  return new Promise((resolver, rejeitar) => {
    const img = new Image();
    img.onload = async () => {
      try {
        resolver(await comprimir(img));
      } catch (erro) {
        rejeitar(erro);
      }
    };
    img.onerror = () => rejeitar(new Error('Não foi possível abrir a imagem. Escolha outro arquivo e tente novamente.'));
    img.src = original;
  });
}
