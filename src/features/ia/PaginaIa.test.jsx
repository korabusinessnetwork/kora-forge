import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import PaginaIa from './PaginaIa.jsx';

vi.mock('../../services/health.js', () => ({ obterHealth: vi.fn() }));
vi.mock('../../services/copiloto.js', () => ({ obterConfigCopiloto: vi.fn(), alterarCopiloto: vi.fn() }));
import { obterConfigCopiloto, alterarCopiloto } from '../../services/copiloto.js';
vi.mock('../../services/cofre.js', () => ({ criarCofre: vi.fn(), destrancarCofre: vi.fn(), trancarCofre: vi.fn() }));
vi.mock('../../services/ia.js', () => ({
  obterMotor: vi.fn(),
  iniciarMotor: vi.fn(),
  obterProvedores: vi.fn(),
  obterRanking: vi.fn(),
  colarChaves: vi.fn(),
  testarChave: vi.fn(),
  removerChave: vi.fn(),
  obterRelatorioIa: vi.fn(),
  gerarRelatorioIa: vi.fn(),
  obterMemoriaObsidiana: vi.fn(),
  sincronizarMemoriaObsidiana: vi.fn(),
}));
import { obterHealth } from '../../services/health.js';
import { criarCofre, destrancarCofre } from '../../services/cofre.js';
import {
  obterMotor, iniciarMotor, obterProvedores, obterRanking, colarChaves, testarChave, obterRelatorioIa,
  obterMemoriaObsidiana, sincronizarMemoriaObsidiana,
} from '../../services/ia.js';

const m = mensagens.ia;
const health = (cofre) => ({ versao: '1', workspace: { configurado: false, caminho: null }, cofre, copiloto: { ligado: false } });
const PROVEDORES = [
  { id: 'groq', nome: 'Groq', link: 'https://console.groq.com/keys', dica: 'Crie a chave.', tipo: 'grátis', formato: 'gsk_...', auto: true,
    chaves: [{ id: 'c1', alias: 'ia-groq-1', status: 'ativa', testadaEm: null }] },
  { id: 'anthropic', nome: 'Claude API (Anthropic)', link: 'https://console.anthropic.com/settings/keys', dica: 'A geração pela API é paga. Salvar a chave aqui não ativa o Claude nem o motor de IA.', tipo: 'pago por uso', formato: 'sk-ant-...', auto: true, chaves: [] },
  { id: 'mistral', nome: 'Mistral', link: 'https://console.mistral.ai', dica: '', tipo: 'grátis', formato: '32 letras', auto: false, chaves: [] },
];
const RANKING = [
  { id: 'groq', nome: 'Groq', link: 'https://console.groq.com/keys', tipo: 'grátis', categoria: 'S', motivo: 'O mais rápido.', pontos: 5, usos: ['backend #1'], reserva: false, visao: false, chaves: 1, semCotaAte: null, posicao: 1 },
  { id: 'mistral', nome: 'Mistral', link: 'https://console.mistral.ai', tipo: 'grátis', categoria: 'A', motivo: 'Bom em código.', pontos: 1, usos: [], reserva: false, visao: true, chaves: 0, semCotaAte: '21:00', posicao: 2 },
];

beforeEach(() => {
  vi.clearAllMocks();
  obterMotor.mockResolvedValue({ estado: 'parado', detalhe: null, pendente: false, url: null });
  obterProvedores.mockResolvedValue(PROVEDORES);
  obterRanking.mockResolvedValue(RANKING);
  obterRelatorioIa.mockResolvedValue({ chamadas: { total: 3, falhas: 1 }, acoes: { total: 2, falhas: 0 }, porProvedor: [{ provedor: 'groq', chamadas: 3, falhas: 1, tempoMedio: 2.5, tiposFalha: { 'cota-diaria': 1 } }], porProjeto: [{ projeto: 'Loja', acoes: 2, falhas: 0 }], relatorio: '# Relatório de ações', resumo: null });
  obterMemoriaObsidiana.mockResolvedValue({
    estado: 'sincronizado',
    vaultNome: 'Obsidian Kora Forge',
    vaultPath: 'C:\\Users\\teste\\.kora-forge\\Obsidian Kora Forge',
    vaultUri: 'obsidian://open?path=memory',
    pendentes: 0,
    ultimaSincronizacao: null,
    detalhe: null,
  });
  sincronizarMemoriaObsidiana.mockResolvedValue({
    estado: 'sincronizado',
    vaultNome: 'Obsidian Kora Forge',
    vaultPath: 'C:\\Users\\teste\\.kora-forge\\Obsidian Kora Forge',
    vaultUri: 'obsidian://open?path=memory',
    pendentes: 0,
    ultimaSincronizacao: null,
    detalhe: null,
  });
  obterConfigCopiloto.mockResolvedValue({ ligado: false, provedor: 'ia-gratis' });
  alterarCopiloto.mockResolvedValue({ ligado: true, provedor: 'ia-gratis' });
});

describe('PaginaIa', () => {
  it('sem cofre mostra o formulário para criar, e criar chama o serviço com a senha', async () => {
    obterHealth.mockResolvedValue(health('ausente'));
    criarCofre.mockResolvedValue({ estado: 'destrancado' });
    renderizarComProvedores(<PaginaIa />);
    const campo = await screen.findByLabelText(m.cofre.senha);
    fireEvent.change(campo, { target: { value: 'senha-mestre-forte' } });
    fireEvent.click(screen.getByRole('button', { name: m.cofre.criar }));
    await waitFor(() => expect(criarCofre).toHaveBeenCalledWith('senha-mestre-forte'));
  });

  it('cofre trancado pede a senha e não mostra os provedores', async () => {
    obterHealth.mockResolvedValue(health('trancado'));
    destrancarCofre.mockResolvedValue({ estado: 'destrancado' });
    renderizarComProvedores(<PaginaIa />);
    fireEvent.change(await screen.findByLabelText(m.cofre.senha), { target: { value: 'minha-senha-1' } });
    fireEvent.click(screen.getByRole('button', { name: m.cofre.destrancar }));
    await waitFor(() => expect(destrancarCofre).toHaveBeenCalledWith('minha-senha-1'));
    expect(screen.queryByRole('heading', { name: m.provedores.titulo })).toBeNull();
  });

  it('cofre destrancado mostra ranking, provedores com link e as chaves por alias', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    renderizarComProvedores(<PaginaIa />);
    expect(await screen.findByRole('heading', { name: m.ranking.titulo })).toBeInTheDocument();
    expect(await screen.findByText('ia-groq-1')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: /console\.groq\.com/ });
    expect(links[0]).toHaveAttribute('href', 'https://console.groq.com/keys');
    expect(screen.getByText(/sem cota até 21:00/)).toBeInTheDocument();
  });

  it('mostra Claude na galeria como serviço pago sem sugerir que já está ativo', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    renderizarComProvedores(<PaginaIa />);
    const cartao = (await screen.findByRole('heading', { name: 'Claude API (Anthropic)', level: 3 })).closest('article');
    expect(within(cartao).getByText('pago por uso')).toBeInTheDocument();
    expect(within(cartao).getByText(/salvar a chave aqui não ativa o Claude/i)).toBeInTheDocument();
    expect(within(cartao).getByRole('link')).toHaveAttribute('href', 'https://console.anthropic.com/settings/keys');
    expect(within(cartao).getByRole('button', { name: m.provedores.nova })).toBeInTheDocument();
  });

  it('colar chaves mostra o resumo do que foi adicionado', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    colarChaves.mockResolvedValue({ adicionadas: [{ alias: 'ia-groq-2', provedor: 'groq', nome: 'Groq' }], repetidas: 1, desconhecidas: 0 });
    renderizarComProvedores(<PaginaIa />);
    fireEvent.change(await screen.findByLabelText(m.colar.rotulo), { target: { value: 'gsk_xxx' } });
    fireEvent.click(screen.getByRole('button', { name: m.colar.adicionar }));
    await waitFor(() => expect(colarChaves).toHaveBeenCalledWith('gsk_xxx', undefined));
    expect(await screen.findByText(/1 adicionada\(s\): Groq ia-groq-2/)).toBeInTheDocument();
    expect(screen.getByText(/1 já estava/)).toBeInTheDocument();
  });

  it('nova chave num provedor envia com o provedor fixo e "salvar e adicionar outra" mantém o campo aberto', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    colarChaves.mockResolvedValue({ adicionadas: [{ alias: 'ia-mistral-1', provedor: 'mistral', nome: 'Mistral' }], repetidas: 0, desconhecidas: 0 });
    renderizarComProvedores(<PaginaIa />);
    const cartao = (await screen.findByRole('heading', { name: 'Mistral', level: 3 })).closest('article');
    fireEvent.click(within(cartao).getByRole('button', { name: m.provedores.nova }));
    fireEvent.change(within(cartao).getByLabelText(/Chave do Mistral/), { target: { value: 'abc' } });
    fireEvent.click(within(cartao).getByRole('button', { name: m.provedores.salvarOutra }));
    await waitFor(() => expect(colarChaves).toHaveBeenCalledWith('abc', 'mistral'));
    expect(within(cartao).getByLabelText(/Chave do Mistral/)).toHaveValue('');
  });

  it('testar mostra o resultado ao lado da chave', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    testarChave.mockResolvedValue({ ok: true, detalhe: 'funcionando' });
    renderizarComProvedores(<PaginaIa />);
    await screen.findByText('ia-groq-1');
    fireEvent.click(screen.getByRole('button', { name: `${m.provedores.testar} ia-groq-1` }));
    expect(await screen.findByText(/funcionando/)).toBeInTheDocument();
  });

  it('chaves pendentes oferecem aplicar, que reinicia o motor', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    obterMotor.mockResolvedValue({ estado: 'ligado', detalhe: null, pendente: true, url: 'http://127.0.0.1:4000' });
    iniciarMotor.mockResolvedValue({ estado: 'ligado', detalhe: null, pendente: false, url: 'http://127.0.0.1:4000' });
    renderizarComProvedores(<PaginaIa />);
    fireEvent.click(await screen.findByRole('button', { name: m.motor.aplicar }));
    await waitFor(() => expect(iniciarMotor).toHaveBeenCalled());
  });

  it('liga o copiloto do wizard', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    renderizarComProvedores(<PaginaIa />);
    fireEvent.click(await screen.findByRole('button', { name: m.copiloto.ligar }));
    await waitFor(() => expect(alterarCopiloto).toHaveBeenCalledWith(true));
    expect(await screen.findByRole('button', { name: m.copiloto.desligar })).toBeInTheDocument();
  });

  it('mostra o relatório da IA com os números por provedor', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    renderizarComProvedores(<PaginaIa />);
    expect(await screen.findByRole('heading', { name: m.relatorio.titulo })).toBeInTheDocument();
    expect(await screen.findByText(/3 chamadas de API, 1 com falha/)).toBeInTheDocument();
    expect(screen.getByText('cota-diaria 1')).toBeInTheDocument();
    expect(screen.getByText('# Relatório de ações')).toBeInTheDocument();
  });

  it('mostra o vault dedicado e permite abrir e sincronizar a memória', async () => {
    obterHealth.mockResolvedValue(health('destrancado'));
    renderizarComProvedores(<PaginaIa />);
    expect(await screen.findByText(m.relatorio.memoria.vault.replace('{vault}', 'Obsidian Kora Forge'))).toBeInTheDocument();
    expect(screen.getByRole('link', { name: m.relatorio.memoria.abrir })).toHaveAttribute('href', 'obsidian://open?path=memory');
    expect(screen.getByText(m.relatorio.memoria.fallback)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: m.relatorio.memoria.sincronizar }));
    await waitFor(() => expect(sincronizarMemoriaObsidiana).toHaveBeenCalled());
  });
});
