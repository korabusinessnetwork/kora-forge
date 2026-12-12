import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import Design from './Design.jsx';
import { mensagens } from '../../../mensagens.js';
import { TOKENS_PADRAO } from '@shared/schemas/design.js';
import { renderizarComProvedores } from '../../../testes/renderizar.jsx';
import * as servicoDesign from '../../../services/design.js';

const m = mensagens.wizard.passos.design;

function montar(estadoDesign) {
  return renderizarComProvedores(<Design projeto={{ id: 'p1' }} estadoDesign={estadoDesign} />);
}

// Design salvo mínimo para testes
const designSalvo = {
  versao: 3,
  payload: {
    tokens: TOKENS_PADRAO,
    catalogo: { versao: 1 },
    paginas: [],
  },
  pendencias: [],
  ativo: true,
  criadoEm: '2024-01-01T00:00:00.000Z',
};

describe('etapa Design', () => {
  it('leva ao Studio e explica o próximo passo', () => {
    montar({ isSuccess: true, data: null });
    expect(screen.getByRole('link', { name: m.abrir })).toHaveAttribute('href', '/projetos/p1/studio');
    expect(screen.getByText(m.proximo)).toBeInTheDocument();
  });

  it('expõe os estados do documento sem esconder o caminho padrão', () => {
    const { unmount } = montar({ isPending: true, data: undefined });
    expect(screen.getByRole('status')).toHaveTextContent(m.carregando);
    unmount();

    const { unmount: unmount2 } = montar({ isSuccess: true, data: null });
    expect(screen.getByText(m.padrao)).toBeInTheDocument();
    unmount2();

    montar({ isSuccess: true, data: { versao: 2 } });
    expect(screen.getByText(m.salvo(2))).toBeInTheDocument();
  });

  it('mostra preview com padrão Kora quando não há design salvo', () => {
    montar({ isSuccess: true, data: null });
    expect(screen.getByText(m.preview.titulo)).toBeInTheDocument();
    expect(screen.getByText(m.preview.usandoPadrao)).toBeInTheDocument();
    expect(screen.getByText(m.preview.textoAmostra)).toBeInTheDocument();
    // Verifica se as cores do padrão estão no estilo inline
    const preview = screen.getByText(m.preview.titulo).closest('div');
    expect(preview).toHaveStyle({ '--preview-cor-fundo': TOKENS_PADRAO.cor.fundo });
    expect(preview).toHaveStyle({ '--preview-cor-acento': TOKENS_PADRAO.cor.acento });
  });

  it('mostra preview com design salvo e opção de voltar ao padrão', () => {
    montar({ isSuccess: true, data: designSalvo });
    expect(screen.getByText(m.preview.titulo)).toBeInTheDocument();
    expect(screen.getByText(m.preview.versaoSalva(3))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: m.preview.usarPadrao })).toBeInTheDocument();
    expect(screen.getByText(m.preview.textoAmostra)).toBeInTheDocument();
    // Verifica se as cores do design salvo estão no estilo inline
    const preview = screen.getByText(m.preview.titulo).closest('div');
    expect(preview).toHaveStyle({ '--preview-cor-fundo': TOKENS_PADRAO.cor.fundo });
    expect(preview).toHaveStyle({ '--preview-cor-acento': TOKENS_PADRAO.cor.acento });
  });

  it('clicar em "Usar o padrão Kora" chama removerDesign do projeto', async () => {
    const espiRemover = vi.spyOn(servicoDesign, 'removerDesign').mockResolvedValue({ ok: true });
    montar({ isSuccess: true, data: designSalvo });

    const botao = screen.getByRole('button', { name: m.preview.usarPadrao });
    fireEvent.click(botao);

    await waitFor(() => {
      expect(espiRemover).toHaveBeenCalledWith('p1');
    });
    espiRemover.mockRestore();
  });

  it('mostra estado de carregamento', () => {
    montar({ isPending: true, data: undefined });
    expect(screen.getByRole('status')).toHaveTextContent(m.carregando);
  });

  it('mostra estado de erro graciosamente', () => {
    montar({ isError: true, data: undefined, error: new Error('falha') });
    expect(screen.getByRole('alert')).toHaveTextContent(m.erro);
  });
});
