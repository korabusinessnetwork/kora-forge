import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { mensagens } from '../../mensagens.js';
import Compositor from './Compositor.jsx';

vi.mock('./imagens.js', () => ({ reduzirImagem: vi.fn() }));
import { reduzirImagem } from './imagens.js';

beforeEach(() => {
  reduzirImagem.mockReset();
});

describe('Compositor do Chat', () => {
  it('reserva vagas para impedir que anexos simultâneos ultrapassem seis imagens', async () => {
    const resolverImagens = [];
    reduzirImagem.mockImplementation(() => new Promise((resolve) => resolverImagens.push(resolve)));
    const { container } = render(<Compositor enviando={false} onEnviar={vi.fn()} onParar={vi.fn()} />);
    const entrada = document.querySelector('input[type="file"]');
    const primeiraLeva = Array.from({ length: 6 }, (_, i) => new File(['x'], `imagem-${i}.png`, { type: 'image/png' }));

    fireEvent.change(entrada, { target: { files: primeiraLeva } });
    await waitFor(() => expect(reduzirImagem).toHaveBeenCalledTimes(1));
    fireEvent.change(entrada, { target: { files: [new File(['x'], 'extra.png', { type: 'image/png' })] } });

    expect(reduzirImagem).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent(mensagens.chat.limiteImagens);
    for (let i = 0; i < 6; i += 1) {
      act(() => resolverImagens[i](`data:image/jpeg;base64,${i}`));
      if (i < 5) await waitFor(() => expect(reduzirImagem).toHaveBeenCalledTimes(i + 2));
    }
    await waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(6));
  });
});
