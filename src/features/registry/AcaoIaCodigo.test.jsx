import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import AcaoIaCodigo from './AcaoIaCodigo.jsx';

vi.mock('../../services/projetos.js', () => ({ abrirIaDeCodigo: vi.fn() }));
import { abrirIaDeCodigo } from '../../services/projetos.js';

const m = mensagens.projeto.ia;
const projeto = { id: 'p1', nome: 'Loja', caminhoDisco: 'D:/ws/loja' };

beforeEach(() => vi.clearAllMocks());

describe('AcaoIaCodigo', () => {
  it('abre a IA de código do projeto e confirma', async () => {
    abrirIaDeCodigo.mockResolvedValue({ aberto: true });
    renderizarComProvedores(<AcaoIaCodigo projeto={projeto} />);
    fireEvent.click(screen.getByRole('button', { name: m.abrir }));
    expect(await screen.findByText(m.aberto)).toBeInTheDocument();
    expect(abrirIaDeCodigo).toHaveBeenCalledWith('p1');
  });

  it('motor desligado mostra o erro com atalho para a página IA', async () => {
    abrirIaDeCodigo.mockRejectedValue(Object.assign(new Error('O motor de IA está desligado.'), { codigo: 'FORGE_IA_INDISPONIVEL' }));
    renderizarComProvedores(<AcaoIaCodigo projeto={projeto} />);
    fireEvent.click(screen.getByRole('button', { name: m.abrir }));
    expect(await screen.findByRole('link', { name: m.irParaIa })).toHaveAttribute('href', '/ia');
  });

  it('leva ao chat filtrado pelo projeto', () => {
    renderizarComProvedores(<AcaoIaCodigo projeto={projeto} />);
    expect(screen.getByRole('link', { name: m.conversar })).toHaveAttribute('href', '/chat?projeto=p1');
  });
});
