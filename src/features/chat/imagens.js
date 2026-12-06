// Reduz a imagem para no máximo 1568px e JPEG (menos tokens e menos espaço no banco).
// Usa canvas do browser; fora dele (testes), devolve o arquivo como data URL sem reduzir.
const LADO_MAXIMO = 1568;

export function lerComoDataUrl(arquivo) {
  return new Promise((resolver, rejeitar) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result);
    leitor.onerror = () => rejeitar(new Error('imagem ilegível'));
    leitor.readAsDataURL(arquivo);
  });
}

export async function reduzirImagem(arquivo) {
  const original = await lerComoDataUrl(arquivo);
  if (typeof document === 'undefined' || !document.createElement('canvas').getContext?.('2d')) return original;
  return new Promise((resolver) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, LADO_MAXIMO / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolver(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => resolver(original);
    img.src = original;
  });
}
