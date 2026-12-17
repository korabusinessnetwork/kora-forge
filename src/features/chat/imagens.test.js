import { afterEach, describe, expect, it, vi } from 'vitest';
import { reduzirImagem } from './imagens.js';
import { MAX_IMAGEM_DATA_URL_CHARS } from '../../../shared/schemas/chat.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function prepararNavegador(saidaCanvas) {
  vi.stubGlobal('Image', class {
    width = 2400;
    height = 1800;
    set src(_valor) {
      this.onload();
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '#fff',
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(saidaCanvas);
}

describe('reduzirImagem', () => {
  it('repete a compressão até a imagem ficar dentro do limite individual', async () => {
    let chamadas = 0;
    prepararNavegador(() => {
      chamadas += 1;
      return chamadas === 1
        ? `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGEM_DATA_URL_CHARS)}`
        : 'data:image/jpeg;base64,ABC';
    });

    const arquivo = new File(['imagem'], 'foto.png', { type: 'image/png' });
    const resultado = await reduzirImagem(arquivo);

    expect(resultado.length).toBeLessThanOrEqual(MAX_IMAGEM_DATA_URL_CHARS);
    expect(chamadas).toBeGreaterThan(1);
  });

  it('apresenta erro recuperável se nenhuma tentativa de compressão alcançar o limite', async () => {
    prepararNavegador(() => `data:image/jpeg;base64,${'A'.repeat(MAX_IMAGEM_DATA_URL_CHARS)}`);
    const arquivo = new File(['imagem'], 'foto.png', { type: 'image/png' });

    await expect(reduzirImagem(arquivo)).rejects.toThrow(/Escolha uma imagem menor e tente novamente/);
  });
});
