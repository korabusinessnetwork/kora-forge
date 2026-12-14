import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import PainelBackups from './PainelBackups.jsx';
import { listarBackups, criarBackup, prepararRestauracao, confirmarRestauracao, exportarEventos } from '../../services/backups.js';

vi.mock('../../services/backups.js', () => ({
  listarBackups: vi.fn(), criarBackup: vi.fn(), prepararRestauracao: vi.fn(),
  confirmarRestauracao: vi.fn(), exportarEventos: vi.fn(),
}));
const nome = 'manual-20261214T000000000Z-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.sqlite';

beforeEach(() => {
  vi.resetAllMocks();
  listarBackups.mockResolvedValue({ backups: [{ nome, tipo: 'manual', tamanho: 100 }], pendente: false });
  prepararRestauracao.mockResolvedValue({ id: 'a'.repeat(32), nome });
  confirmarRestauracao.mockResolvedValue({ pendente: true, reinicioAutomatico: false });
});

describe('PainelBackups', () => {
  it('prepara e exige confirmação explícita antes de agendar restauração', async () => {
    renderizarComProvedores(<PainelBackups />);
    fireEvent.click(await screen.findByRole('button', { name: 'Preparar restauração' }));
    expect(await screen.findByText(/banco atual será substituído/)).toBeInTheDocument();
    expect(confirmarRestauracao).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar restauração' }));
    expect(await screen.findByText(/Feche e inicie o Forge/)).toBeInTheDocument();
    expect(confirmarRestauracao).toHaveBeenCalledWith('a'.repeat(32));
  });

  it('mostra erro e permite tentar de novo ao carregar', async () => {
    listarBackups.mockRejectedValueOnce(new Error('Falha ao carregar')).mockResolvedValueOnce({ backups: [], pendente: false });
    renderizarComProvedores(<PainelBackups />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Falha ao carregar');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Nenhum backup disponível.')).toBeInTheDocument();
  });

  it('não cria backup nem exporta eventos antes da confirmação', async () => {
    criarBackup.mockResolvedValue({ nome, tipo: 'manual', tamanho: 100 });
    renderizarComProvedores(<PainelBackups />);
    await screen.findByRole('button', { name: 'Preparar restauração' });
    fireEvent.click(screen.getByRole('button', { name: 'Criar backup' }));
    expect(criarBackup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Exportar eventos' }));
    expect(exportarEventos).not.toHaveBeenCalled();
  });
});
