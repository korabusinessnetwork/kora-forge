import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import Selo from '../../components/shared/Selo/Selo.jsx';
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
  obterEstadoCicloAutoForge,
  obterLog,
  obterRodadas,
  solicitarAtualizacaoAutoForge,
} from '../../services/autoforge.js';
import estilos from './autoforge.module.css';
import Carta from './Carta.jsx';
import HistoricoCiclo from './HistoricoCiclo.jsx';
import LoteMelhorias from './LoteMelhorias.jsx';
import PedidoRodada from './PedidoRodada.jsx';

const m = mensagens.autoforge;
const ml = mensagens.log;
const OPERACAO_LOCAL = { networkMode: 'always' };

// Estado da rodada lido pela forma e pela cor: ícone na frente e selo com o tom do estado.
// O Selo só conhece estados de projeto, então o tom vem emprestado do estado de mesmo sentido.
const VISUAL_DO_STATUS = {
  trabalhando: { icone: 'play', selo: 'pronto' },
  revisao: { icone: 'info', selo: 'amostra_pequena' },
  falhou: { icone: 'alerta', selo: 'invalida' },
  interrompida: { icone: 'parar', selo: 'invalida' },
  aprovada: { icone: 'ok', selo: 'ativa' },
  descartada: { icone: 'fechar', selo: 'pendente' },
};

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
    ...OPERACAO_LOCAL,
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
  const ciclo = useQuery({ ...OPERACAO_LOCAL, queryKey: ['autoforge', 'ciclo'], queryFn: obterEstadoCicloAutoForge });
  const ativa = (rodadas.data?.rodadas ?? []).find((rodada) => rodada.status === 'trabalhando');
  // Rodada em andamento já abre o log, para o dono ver do começo ao fim sem clicar em nada.
  useEffect(() => {
    if (ativa?.id) setLogAberto((atual) => atual ?? ativa.id);
  }, [ativa?.id]);
  const log = useQuery({
    ...OPERACAO_LOCAL,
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
  const criar = useMutation({ ...OPERACAO_LOCAL, mutationFn: (entrada) => criarRodada(entrada), onSuccess: atualizar });
  const aprovar = useMutation({ ...OPERACAO_LOCAL, mutationFn: (id) => aprovarRodada(id), onSuccess: () => { setAviso(m.aprovada); atualizar(); } });
  const descartar = useMutation({ ...OPERACAO_LOCAL, mutationFn: (id) => descartarRodada(id), onSuccess: atualizar });
  const gerarLote = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: gerarLoteAutoForge,
    onSuccess: () => { setAviso(null); atualizar(); },
  });
  const aprovarProposta = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: ({ loteId, propostaId }) => aprovarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const desaprovarProposta = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: ({ loteId, propostaId }) => desaprovarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const descartarProposta = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: ({ loteId, propostaId }) => descartarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const executarProposta = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: ({ loteId, propostaId }) => executarPropostaLote(loteId, propostaId),
    onSuccess: atualizar,
  });
  const executarSelecionadas = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: (loteId) => executarSelecionadasLote(loteId),
    onSuccess: atualizar,
  });
  const solicitarAtualizacao = useMutation({
    ...OPERACAO_LOCAL,
    mutationFn: solicitarAtualizacaoAutoForge,
    onSuccess: () => setAviso(m.atualizacaoSolicitada),
  });
  const erro = criar.error ?? aprovar.error ?? descartar.error ?? solicitarAtualizacao.error;
  const trabalhando = (rodadas.data?.rodadas ?? []).some((rodada) => rodada.status === 'trabalhando');
  const lotes = rodadas.data?.lotes ?? [];
  const loteGerando = lotes.some((lote) => lote.status === 'gerando');
  const bloqueadoParaLote = trabalhando || loteGerando;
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
        <p className={estilos.subtitulo}>{m.subtitulo}</p>
      </header>

      <div className={estilos.formulario}>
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
        <label className={estilos.opcao}>
          <input
            type="checkbox"
            checked={auditar}
            onChange={(evento) => setAuditar(evento.target.checked)}
            disabled={trabalhando || loteGerando || criar.isPending}
          />
          <span>{m.audit}</span>
        </label>
        <div className={estilos.acoes}>
          <Botao onClick={iniciarRodada} carregando={criar.isPending} desabilitado={trabalhando || loteGerando}>
            {criar.isPending ? m.criando : m.nova}
          </Botao>
        </div>
        <p className={estilos.avisoAutonomia}>
          <Icone nome="info" className={estilos.iconeAviso} />
          <span>{m.aviso}</span>
        </p>
      </div>

      <section className={estilos.caixa} aria-labelledby="titulo-ciclo-autoforge">
        <h2 id="titulo-ciclo-autoforge">{m.ciclo.titulo}</h2>
        <div className={estilos.acoes}>
          <Botao desabilitado aria-describedby="estado-ciclo-autoforge">{m.ciclo.iniciar}</Botao>
        </div>
        {ciclo.isPending ? (
          <p id="estado-ciclo-autoforge" role="status" className={estilos.carregando}>{mensagens.estados.carregando}</p>
        ) : ciclo.isError ? (
          <div id="estado-ciclo-autoforge" role="alert" className={estilos.erro}>
            <span>{m.ciclo.erro} {ciclo.error?.message}</span>
            <Botao variante="secundario" carregando={ciclo.isFetching} onClick={() => ciclo.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
          </div>
        ) : (
          <>
            <p id="estado-ciclo-autoforge" role="status" className={estilos.muted}>{m.ciclo.bloqueado}</p>
            <HistoricoCiclo controles={ciclo.data.controles} historico={ciclo.data.historico} />
          </>
        )}
      </section>

      {aviso ? (
        <p role="status" className={estilos.ok}>
          <Icone nome="ok" className={estilos.iconeAviso} />
          <span>{aviso}</span>
        </p>
      ) : null}
      {atualizacaoPendente ? (
        <div className={estilos.atualizacao}>
          <p>{m.status.comAtualizacao}</p>
          <Botao
            onClick={() => solicitarAtualizacao.mutate()}
            carregando={solicitarAtualizacao.isPending}
            desabilitado={trabalhando}
          >
            {solicitarAtualizacao.isPending ? m.atualizandoPrograma : m.atualizarPrograma}
          </Botao>
        </div>
      ) : null}
      {erro ? (
        <p role="alert" className={estilos.erro}>
          <Icone nome="alerta" className={estilos.iconeAviso} />
          <span>{erro.message}</span>
        </p>
      ) : null}

      <section className={estilos.caixa} aria-labelledby="titulo-caixa-autoforge">
        <div className={estilos.topoInbox}>
          <h2 id="titulo-caixa-autoforge">{m.inbox}</h2>
          <Botao variante="secundario" onClick={() => navegar('/autoforge/agentes')}>
            {m.escritorio.verAgentes}
          </Botao>
        </div>

        {rodadas.isError ? (
          <div role="alert" className={estilos.erro}>
            <Icone nome="alerta" className={estilos.iconeAviso} />
            <span>{rodadas.error?.message ?? mensagens.estados.erroGenerico}</span>
            <Botao variante="secundario" onClick={() => rodadas.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
          </div>
        ) : null}
        {rodadas.isPending ? <p role="status" className={estilos.carregando}>{mensagens.estados.carregando}</p> : null}
        {rodadas.data && rodadas.data.rodadas.length === 0 ? <p className={estilos.vazio}>{m.vazio}</p> : null}

        <ul className={estilos.lista}>
          {(rodadas.data?.rodadas ?? []).map((rodada) => {
            const visual = VISUAL_DO_STATUS[rodada.status] ?? VISUAL_DO_STATUS.descartada;
            const aberta = logAberto === rodada.id;
            return (
              <li key={rodada.id} className={`${estilos.carta} ${aberta ? estilos.cartaAberta : ''}`}>
                <div className={estilos.linha}>
                  <span className={`${estilos.estado} ${estilos[rodada.status] ?? ''}`}>
                    <Icone nome={visual.icone} />
                    <Selo estado={visual.selo}>{m.status[rodada.status] ?? rodada.status}</Selo>
                  </span>
                  <strong className={estilos.tituloCarta}>
                    {rodada.modo === 'audit' ? m.modo.audit : m.modo.melhoria}
                  </strong>
                  <time className={estilos.data} dateTime={rodada.criadoEm}>
                    {new Date(rodada.criadoEm).toLocaleString('pt-BR')}
                  </time>
                </div>
                <PedidoRodada pedido={rodada.pedido} />
                {!rodada.pedido && rodada.modo === 'melhoria' ? <p className={estilos.muted}>{m.pedidoVazio}</p> : null}
                {rodada.erro ? (
                  <p className={estilos.erro}>
                    <Icone nome="alerta" className={estilos.iconeAviso} />
                    <span>{rodada.erro}</span>
                  </p>
                ) : null}

                <div className={estilos.acoes}>
                  <Botao
                    variante="secundario"
                    aria-expanded={aberta}
                    onClick={() => setLogAberto(aberta ? null : rodada.id)}
                  >
                    {aberta
                      ? (rodada.status === 'trabalhando' ? m.fecharLog : m.carta.fechar)
                      : (rodada.status === 'trabalhando' ? m.verLog : m.carta.abrir)}
                  </Botao>
                  {rodada.status === 'revisao' ? (
                    <Botao onClick={() => aprovar.mutate(rodada.id)} carregando={aprovar.isPending}>{m.aprovar}</Botao>
                  ) : null}
                  {['revisao', 'falhou', 'interrompida'].includes(rodada.status) ? (
                    <details className={estilos.menu}>
                      <summary>
                        <span>{m.descartar}</span>
                        <Icone nome="seta" className={estilos.setaMenu} />
                      </summary>
                      <Botao variante="destrutivo" onClick={() => descartar.mutate(rodada.id)} carregando={descartar.isPending}>
                        {m.descartarRodada}
                      </Botao>
                    </details>
                  ) : null}
                </div>

                {aberta ? (
                  <div className={estilos.logContainer}>
                    {rodada.status !== 'trabalhando' && log.data ? (
                      <Carta rodada={rodada} resumo={log.data.resumo ?? ''} />
                    ) : null}
                    {log.isError ? (
                      <div role="alert" className={estilos.erro}>
                        <span>{log.error?.message ?? mensagens.estados.erroGenerico}</span>
                        <Botao variante="secundario" carregando={log.isFetching} onClick={() => log.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
                      </div>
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
            );
          })}
        </ul>
      </section>

      <LoteMelhorias
        lotes={lotes}
        onGerar={() => { setAviso(null); gerarLote.mutate(); }}
        onAprovar={(loteId, propostaId) => aprovarProposta.mutate({ loteId, propostaId })}
        onDesaprovar={(loteId, propostaId) => desaprovarProposta.mutate({ loteId, propostaId })}
        onDescartar={(loteId, propostaId) => descartarProposta.mutate({ loteId, propostaId })}
        onExecutar={(loteId, propostaId) => executarProposta.mutate({ loteId, propostaId })}
        onExecutarSelecionadas={(loteId) => executarSelecionadas.mutate(loteId)}
        erro={erroLote?.message}
        erroConsulta={rodadas.isError ? rodadas.error?.message ?? mensagens.estados.erroGenerico : null}
        onTentarConsulta={() => rodadas.refetch()}
        consultando={rodadas.isFetching}
        carregando={rodadas.isPending}
        ocupado={ocupadaAcaoLote}
        gerando={gerarLote.isPending || loteGerando}
        bloqueado={bloqueadoParaLote}
        trabalhando={trabalhando}
      />
    </section>
  );
}
