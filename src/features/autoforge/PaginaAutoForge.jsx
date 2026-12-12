import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import {
  aprovarPropostaLote,
  aprovarRodada,
  criarRodada,
  desaprovarPropostaLote,
  descartarPropostaLote,
  descartarRodada,
  executarPropostaLote,
  executarSelecionadasLote,
  gerarLoteAutoForge,
  obterLog,
  obterRodadas,
  solicitarAtualizacaoAutoForge,
} from '../../services/autoforge.js';
import estilos from './autoforge.module.css';
import Carta from './Carta.jsx';
import estilosEscritorio from './escritorio.module.css';
import LoteMelhorias from './LoteMelhorias.jsx';

const m = mensagens.autoforge;
const ml = mensagens.log;

// AutoForge (ADR-014). O dono cria a rodada, lê o que a IA fez e decide: aprovar mescla na main,
// descartar joga a worktree fora. Nada acontece sem esses dois cliques.
export default function PaginaAutoForge() {
  const cliente = useQueryClient();
  const navegar = useNavigate();
  const [logAberto, setLogAberto] = useState(null);
  const [pedido, setPedido] = useState('');
  const [auditar, setAuditar] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [seguindo, setSeguindo] = useState(true);
  const logRef = useRef(null);
  const rodadas = useQuery({
    queryKey: ['autoforge'],
    queryFn: obterRodadas,
    refetchInterval: (query) => {
      const dados = query.state.data;
      const rodadaAtiva = (dados?.rodadas ?? []).some((rodada) => rodada.status === 'trabalhando');
      const loteAtivo = (dados?.lotes ?? []).some((lote) => (
        lote.status === 'gerando'
        || lote.emExecucao
        || lote.propostas.some((proposta) => proposta.status === 'executando')
      ));
      return rodadaAtiva || loteAtivo ? 2000 : false;
    },
  });
  const ativa = (rodadas.data?.rodadas ?? []).find((rodada) => rodada.status === 'trabalhando');
  // Rodada em andamento já abre o log, para o dono ver do começo ao fim sem clicar em nada.
  useEffect(() => {
    if (ativa?.id) setLogAberto((atual) => atual ?? ativa.id);
  }, [ativa?.id]);
  const log = useQuery({
    queryKey: ['autoforge', 'log', logAberto],
    queryFn: () => obterLog(logAberto),
    enabled: Boolean(logAberto),
    refetchInterval: ativa && logAberto === ativa.id ? 2000 : false,
  });

  // Autoscroll com trava: acompanha o fim enquanto a pessoa está no fim. Se ela subiu para ler,
  // a rolagem para de puxar a tela e a ação de voltar aparece.
  const FOLGA_DO_FIM = 24;
  useEffect(() => {
    const area = logRef.current;
    if (!area || !seguindo) return;
    area.scrollTop = area.scrollHeight;
  }, [log.data?.texto, logAberto, seguindo]);

  function aoRolar(evento) {
    const area = evento.currentTarget;
    const noFim = area.scrollHeight - area.scrollTop - area.clientHeight <= FOLGA_DO_FIM;
    setSeguindo(noFim);
  }

  function voltarParaOFim() {
    const area = logRef.current;
    if (area) area.scrollTop = area.scrollHeight;
    setSeguindo(true);
  }

  const atualizar = () => cliente.invalidateQueries({ queryKey: ['autoforge'] });
  const criar = useMutation({ mutationFn: (entrada) => criarRodada(entrada), onSuccess: atualizar });
  const aprovar = useMutation({ mutationFn: (id) => aprovarRodada(id), onSuccess: () => { setAviso(m.aprovada); atualizar(); } });
  const descartar = useMutation({ mutationFn: (id) => descartarRodada(id), onSuccess: atualizar });
  const gerarLote = useMutation({
    mutationFn: gerarLoteAutoForge,
    onSuccess: () => { setAviso(null); atualizar(); },
  });
  const aprovarProposta = useMutation({
    mutationFn: ({ loteId, propostaId }) => aprovarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const desaprovarProposta = useMutation({
    mutationFn: ({ loteId, propostaId }) => desaprovarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const descartarProposta = useMutation({
    mutationFn: ({ loteId, propostaId }) => descartarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const executarProposta = useMutation({
    mutationFn: ({ loteId, propostaId }) => executarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const executarSelecionadas = useMutation({
    mutationFn: (loteId) => executarSelecionadasLote(loteId),
    onSuccess: atualizar,
  });
  const solicitarAtualizacao = useMutation({
    mutationFn: solicitarAtualizacaoAutoForge,
    onSuccess: () => setAviso(m.atualizacaoSolicitada),
  });
  const erro = criar.error ?? aprovar.error ?? descartar.error ?? solicitarAtualizacao.error;
  const trabalhando = (rodadas.data?.rodadas ?? []).some((rodada) => rodada.status === 'trabalhando');
  const lotes = rodadas.data?.lotes ?? [];
  const loteGerando = lotes.some((lote) => lote.status === 'gerando');
  const rodadaAguardandoRevisao = (rodadas.data?.rodadas ?? []).some((rodada) => rodada.status === 'revisao');
  const bloqueadoParaLote = trabalhando || loteGerando || rodadaAguardandoRevisao;
  const ocupadaAcaoLote = gerarLote.isPending
    || aprovarProposta.isPending
    || desaprovarProposta.isPending
    || descartarProposta.isPending
    || executarProposta.isPending
    || executarSelecionadas.isPending;
  const erroLote = gerarLote.error
    ?? aprovarProposta.error
    ?? desaprovarProposta.error
    ?? descartarProposta.error
    ?? executarProposta.error
    ?? executarSelecionadas.error;
  const atualizacaoPendente = Boolean(rodadas.data?.atualizacaoPendente)
    || (rodadas.data?.rodadas ?? []).some((rodada) => rodada.atualizarPrograma);

  function iniciarRodada() {
    criar.mutate({ modo: auditar ? 'audit' : 'melhoria', pedido: auditar ? null : pedido });
  }

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-autoforge">
      <header className={estilos.cabecalho}>
        <h1 id="titulo-autoforge">{m.titulo}</h1>
        <p className={estilos.muted}>{m.subtitulo}</p>
      </header>

      <div className={estilos.barra}>
        <Campo
          id="pedido-autoforge"
          rotulo={m.campoPedido.rotulo}
          microtexto={m.campoPedido.micro}
        >
          <textarea
            id="pedido-autoforge"
            className={estilos.pedido}
            value={pedido}
            onChange={(evento) => setPedido(evento.target.value)}
            placeholder={m.campoPedido.placeholder}
            maxLength={2000}
            rows={3}
            disabled={trabalhando || loteGerando || criar.isPending}
          />
        </Campo>
        <div className={estilos.acoes}>
          <Botao onClick={iniciarRodada} carregando={criar.isPending} desabilitado={trabalhando || loteGerando}>
            {criar.isPending ? m.criando : m.nova}
          </Botao>
        </div>
        <label className={estilos.opcao}>
          <input
            type="checkbox"
            checked={auditar}
            onChange={(evento) => setAuditar(evento.target.checked)}
            disabled={trabalhando || loteGerando || criar.isPending}
          />
          {m.audit}
        </label>
        <p className={estilos.muted}>{m.aviso}</p>
      </div>

      {aviso ? <p role="status" className={estilos.ok}>{aviso}</p> : null}
      {atualizacaoPendente ? (
        <div className={estilos.atualizacao}>
          <p className={estilos.muted}>{m.status.comAtualizacao}</p>
          <Botao
            onClick={() => solicitarAtualizacao.mutate()}
            carregando={solicitarAtualizacao.isPending}
            desabilitado={trabalhando}
          >
            {solicitarAtualizacao.isPending ? m.atualizandoPrograma : m.atualizarPrograma}
          </Botao>
        </div>
      ) : null}
      {erro ? <p role="alert" className={estilos.erro}>{erro.message}</p> : null}
      {rodadas.data && rodadas.data.rodadas.length === 0 ? <p className={estilos.muted}>{m.vazio}</p> : null}

      <div className={estilos.topoInbox}>
        {rodadas.data?.rodadas.length ? (
          <h2 className={estilosEscritorio.inbox}>
            <span className={estilosEscritorio.envelope} aria-hidden="true" />
            {m.inbox}
          </h2>
        ) : null}
        <Botao variante="secundario" onClick={() => navegar('/autoforge/agentes')}>
          {m.escritorio.verAgentes}
        </Botao>
      </div>

      <ul className={estilos.lista}>
        {(rodadas.data?.rodadas ?? []).map((rodada) => (
          <li key={rodada.id} className={estilos.cartao}>
            <div className={estilos.linha}>
              <strong className={`${estilos.status} ${estilos[rodada.status]}`}>
                {rodada.modo === 'audit' ? m.modo.audit : m.modo.melhoria} · {m.status[rodada.status]}
              </strong>
              <span className={estilos.muted}>{new Date(rodada.criadoEm).toLocaleString('pt-BR')}</span>
            </div>
            {rodada.pedido ? <p><strong>{m.carta.pedido}:</strong> {rodada.pedido}</p> : null}
            {!rodada.pedido && rodada.modo === 'melhoria' ? <p className={estilos.muted}>{m.pedidoVazio}</p> : null}
            {rodada.erro ? <p className={estilos.erro}>{rodada.erro}</p> : null}

            <div className={estilos.acoes}>
              <Botao variante="secundario" onClick={() => setLogAberto(logAberto === rodada.id ? null : rodada.id)}>
                {logAberto === rodada.id
                  ? (rodada.status === 'trabalhando' ? m.fecharLog : m.carta.fechar)
                  : (rodada.status === 'trabalhando' ? m.verLog : m.carta.abrir)}
              </Botao>
              {rodada.status === 'revisao' ? (
                <Botao onClick={() => aprovar.mutate(rodada.id)} carregando={aprovar.isPending}>{m.aprovar}</Botao>
              ) : null}
              {['revisao', 'falhou', 'interrompida'].includes(rodada.status) ? (
                <details className={estilos.menu}>
                  <summary aria-label={m.maisAcoes}>⋯</summary>
                  <Botao variante="destrutivo" onClick={() => descartar.mutate(rodada.id)} carregando={descartar.isPending}>
                    {m.descartarRodada}
                  </Botao>
                </details>
              ) : null}
            </div>

            {logAberto === rodada.id ? (
              <div className={estilos.logContainer}>
                {rodada.status !== 'trabalhando' && log.data ? (
                  <Carta rodada={rodada} resumo={log.data.resumo ?? ''} />
                ) : null}
                <pre
                  ref={logRef}
                  className={estilos.log}
                  role="log"
                  aria-live="polite"
                  aria-label={`${m.verLog} - ${rodada.branch}`}
                  tabIndex={0}
                  onScroll={aoRolar}
                >
                  {log.isPending ? mensagens.estados.carregando : log.data?.texto ?? ''}
                </pre>
                {!seguindo && rodada.status === 'trabalhando' ? (
                  <div className={estilos.trava}>
                    <p className={estilos.microtexto}>{ml.travado}</p>
                    <Botao variante="secundario" onClick={voltarParaOFim}>{ml.seguirOFim}</Botao>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      <LoteMelhorias
        lotes={lotes}
        onGerar={() => { setAviso(null); gerarLote.mutate(); }}
        onAprovar={(loteId, propostaId) => aprovarProposta.mutate({ loteId, propostaId })}
        onDesaprovar={(loteId, propostaId) => desaprovarProposta.mutate({ loteId, propostaId })}
        onDescartar={(loteId, propostaId) => descartarProposta.mutate({ loteId, propostaId })}
        onExecutar={(loteId, propostaId) => executarProposta.mutate({ loteId, propostaId })}
        onExecutarSelecionadas={(loteId) => executarSelecionadas.mutate(loteId)}
        erro={erroLote?.message ?? rodadas.error?.message}
        carregando={rodadas.isPending}
        ocupado={ocupadaAcaoLote}
        gerando={gerarLote.isPending || loteGerando}
        bloqueado={bloqueadoParaLote}
        trabalhando={trabalhando}
      />
    </section>
  );
}
