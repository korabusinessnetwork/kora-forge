import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { mensagens } from '../../mensagens.js';
import BlocoCodigo from './BlocoCodigo.jsx';

const m = mensagens.chat;
const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

function definirAreaDeTransferencia(writeText) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

afterEach(() => {
  if (original) Object.defineProperty(navigator, 'clipboard', original);
  else delete navigator.clipboard;
  vi.useRealTimers();
});

describe('BlocoCodigo', () => {
  it('sem linguagem mostra o rótulo padrão', () => {
    render(<BlocoCodigo lingua="" conteudo="x" />);
    expect(screen.getByText(m.linguaPadrao)).toBeInTheDocument();
  });

  it('só diz "Copiado" depois que a área de transferência confirma, e volta ao rótulo', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    definirAreaDeTransferencia(writeText);
    render(<BlocoCodigo lingua="js" conteudo="const x = 1;" />);
    fireEvent.click(screen.getByRole('button', { name: m.copiar }));
    expect(writeText).toHaveBeenCalledWith('const x = 1;');
    expect(await screen.findByRole('button', { name: m.copiado })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: m.copiar }, { timeout: 2500 })).toBeInTheDocument();
  });

  it('se a cópia falhar, diz que não deu para copiar', async () => {
    definirAreaDeTransferencia(vi.fn().mockRejectedValue(new Error('negado')));
    render(<BlocoCodigo lingua="js" conteudo="a" />);
    fireEvent.click(screen.getByRole('button', { name: m.copiar }));
    expect(await screen.findByRole('button', { name: m.copiaFalhou })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: m.copiado })).toBeNull();
  });

  it('sem área de transferência no navegador também mostra a falha', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    render(<BlocoCodigo lingua="js" conteudo="a" />);
    fireEvent.click(screen.getByRole('button', { name: m.copiar }));
    expect(await screen.findByRole('button', { name: m.copiaFalhou })).toBeInTheDocument();
  });

  it('desmontar antes do rótulo voltar não deixa temporizador pendente', async () => {
    definirAreaDeTransferencia(vi.fn().mockResolvedValue(undefined));
    const limpar = vi.spyOn(globalThis, 'clearTimeout');
    const { unmount } = render(<BlocoCodigo lingua="js" conteudo="a" />);
    fireEvent.click(screen.getByRole('button', { name: m.copiar }));
    await screen.findByRole('button', { name: m.copiado });
    limpar.mockClear();
    unmount();
    expect(limpar).toHaveBeenCalled();
    limpar.mockRestore();
  });
});
