import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { obterProjeto, atualizarProjeto, listarVersoesBlueprint } from '../../services/projetos.js';
import { listarRunsProjeto, listarLogsRun } from '../../services/runner.js';
import { obterPreset } from '../../services/presets.js';
import { listarRegras } from '../../services/regras.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Chave from '../../components/shared/Chave/Chave.jsx';
import Selo from '../../components/shared/Selo/Selo.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { ESTADO_SELO_POR_STATUS } from '../../components/registry/CartaoProjeto/CartaoProjeto.jsx';
import { formatarData } from '../../utils/formatarData.js';
import { mensagens } from '../../mensagens.js';
import AcaoIaCodigo from './AcaoIaCodigo.jsx';
import estilos from './PaginaProjeto.module.css';

const m = mensagens.projeto;
const TAMANHO_PAGINA_LOG = 50;

const rotuloEstadoRun = {
  rodando: 'Em execução',
  sucesso: 'Concluído',
  falha: 'Falha de comando',
  cancelado: 'Cancelado',
  timeout: 'Tempo esgotado',
  interrompida: 'Interrompido pelo reinício do Forge',
};

function formatarDuracao(duracaoMs) {
  if (duracaoMs === null) return '—';
  const segundos = Math.floor(duracaoMs / 1000);
  if (segundos < 60) return `${segundos} s`;
  return `${Math.floor(segundos / 60)} min ${segundos % 60} s`;
}

export default function PaginaProjeto() {
  const { id } = useParams();
  const clienteQuery = useQueryClient();
  const consulta = useQuery({ queryKey: ['projeto', id], queryFn: () => obterProjeto(id) });
  const versoes = useQuery({ queryKey: ['projeto', id, 'versoes'], queryFn: () => listarVersoesBlueprint(id), enabled: Boolean(consulta.data) });
  const preset = useQuery({ queryKey: ['preset', consulta.data?.projeto.presetId], queryFn: () => obterPreset(consulta.data.projeto.presetId), enabled: Boolean(consulta.data) });
  const regras = useQuery({ queryKey: ['regras', id], queryFn: () => listarRegras(id), enabled: Boolean(consulta.data) });
  const [editando, setEditando] = useState(false);
  const [nomeNovo, setNomeNovo] = useState('');
  const [runSelecionado, setRunSelecionado] = useState(null);
  const [deslocamentoLogs, setDeslocamentoLogs] = useState(0);
  const runs = useQuery({
    queryKey: ['projeto', id, 'runs'],
    queryFn: () => listarRunsProjeto(id),
    enabled: Boolean(consulta.data),
  });
  const logs = useQuery({
    queryKey: ['projeto', id, 'run', runSelecionado, 'logs', deslocamentoLogs],
    queryFn: () => listarLogsRun(id, runSelecionado, { limite: TAMANHO_PAGINA_LOG, deslocamento: deslocamentoLogs }),
    enabled: Boolean(consulta.data && runSelecionado),
  });

  useEffect(() => {
    setRunSelecionado(null);
    setDeslocamentoLogs(0);
  }, [id]);

  const atualizar = useMutation({
    mutationFn: (patch) => atualizarProjeto(id, patch),
    onSuccess: (dados) => {
      clienteQuery.setQueryData(['projeto', id], dados);
      clienteQuery.invalidateQueries({ queryKey: ['projetos'] });
      setEditando(false);
    },
  });

  if (consulta.isPending) return <p role="status" className={estilos.estado}>{mensagens.estados.carregando}</p>;

  if (consulta.isError) {
    const naoEncontrado = consulta.error?.codigo === 'FORGE_NOT_FOUND';
    return (
      <div role="alert" className={estilos.erro}>
        <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
        <p>{naoEncontrado ? m.naoEncontrado : (consulta.error?.message ?? mensagens.estados.erroGenerico)}</p>
        {naoEncontrado ? <Link to="/">{m.voltar}</Link> : <Botao variante="secundario" onClick={() => consulta.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>}
      </div>
    );
  }

  const { projeto, blueprint } = consulta.data;
  const etapasDoPreset = preset.data?.etapas ?? [];
  const arquivado = projeto.status === 'arquivado';
  const erroNome = atualizar.isError ? (atualizar.error?.detalhe?.issues?.find((i) => i.caminho === 'nome')?.mensagem ?? null) : null;
  const erroGeral = atualizar.isError && !erroNome ? (atualizar.error?.message ?? mensagens.estados.erroGenerico) : null;

  const salvarNome = (evento) => {
    evento.preventDefault();
    atualizar.mutate({ nome: nomeNovo.trim() });
  };

  const feitas = blueprint.payload.etapasConcluidas.length + blueprint.payload.assumidas.length;
  const bloqueios = regras.data?.bloqueios ?? 0;

  // A volta para a lista mora na trilha da casca ("Projetos > nome"); repetir o link aqui
  // duplicava o mesmo caminho a poucos pixels de distância.
  return (
    <section className={estilos.pagina} aria-labelledby="titulo-projeto">
      <div className={estilos.cabecalho}>
        {editando ? (
          <form className={estilos.formNome} onSubmit={salvarNome} noValidate>
            <Campo id="nome" rotulo={m.nome.rotulo} microtexto={m.nome.micro} erro={erroNome} value={nomeNovo} onChange={(evento) => setNomeNovo(evento.target.value)} autoComplete="off" maxLength={80} />
            <div className={estilos.acoes}>
              <Botao tipo="submit" carregando={atualizar.isPending}>{m.salvarNome}</Botao>
              <Botao variante="fantasma" onClick={() => setEditando(false)}>{m.cancelar}</Botao>
            </div>
          </form>
        ) : (
          <div className={estilos.titulo}>
            <h1 id="titulo-projeto">{projeto.nome}</h1>
            <Selo estado={ESTADO_SELO_POR_STATUS[projeto.status]} />
          </div>
        )}
        {/* Renomear e arquivar são manutenção, não o próximo passo: ficam discretas no canto. */}
        <div className={estilos.acoes}>
          {!editando && !arquivado ? <Botao variante="fantasma" onClick={() => { setNomeNovo(projeto.nome); setEditando(true); }}>{m.renomear}</Botao> : null}
          {arquivado
            ? <Botao variante="secundario" carregando={atualizar.isPending} onClick={() => atualizar.mutate({ arquivado: false })}>{m.restaurar}</Botao>
            : <Botao variante="fantasma" carregando={atualizar.isPending} onClick={() => atualizar.mutate({ arquivado: true })}>{m.arquivar}</Botao>}
        </div>
      </div>

      {erroGeral ? (
        <p role="alert" className={estilos.erroFaixa}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <span>{erroGeral}</span>
        </p>
      ) : null}
      {arquivado ? (
        <p role="note" className={estilos.aviso}>
          <Icone nome="info" tamanho={16} className={estilos.avisoIcone} />
          <span>{m.arquivado}</span>
        </p>
      ) : null}

      <div className={estilos.painel}>
        <dl className={estilos.dados}>
          <div className={estilos.dado}><dt>{m.preset}</dt><dd>{projeto.presetNome} <span className={estilos.mono}>v{projeto.presetVersao}</span></dd></div>
          <div className={estilos.dado}><dt>{m.etapaAtual}</dt><dd>{mensagens.etapas[blueprint.payload.etapaAtual]}</dd></div>
          <div className={estilos.dado}><dt>{m.caminho}</dt><dd>{projeto.caminhoDisco ? <Chave valor={projeto.caminhoDisco} rotulo={m.caminho} /> : <span className={estilos.vazioTexto}>{m.semCaminho}</span>}</dd></div>
          <div className={estilos.dado}><dt>{m.blueprintVersao}</dt><dd><span className={estilos.mono}>v{blueprint.versao}</span> <span className={estilos.sutil}>· <time dateTime={blueprint.criadoEm}>{formatarData(blueprint.criadoEm)}</time></span></dd></div>
        </dl>

        {!arquivado ? (
          <div className={estilos.proximo}>
            <Link to={`/projetos/${projeto.id}/wizard`} className={estilos.acaoPrimaria}>
              <span>{feitas > 0 ? m.continuar : m.comecar}</span>
              <Icone nome="seta" tamanho={16} />
            </Link>
            <span className={estilos.progressoTexto}>{m.progresso(feitas, etapasDoPreset.length)}</span>
            {regras.data ? (
              <span className={[estilos.estadoRegras, bloqueios > 0 ? estilos.comBloqueio : estilos.semBloqueio].join(' ')}>
                <Icone nome={bloqueios > 0 ? 'alerta' : 'ok'} tamanho={14} />
                {bloqueios > 0 ? mensagens.regras.bloqueiosAbertos(bloqueios) : mensagens.regras.semBloqueios}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className={estilos.ferramentas}>
        <div className={estilos.ferramenta}>
          <Link to={`/projetos/${projeto.id}/studio`} className={estilos.acaoSecundaria}>{mensagens.studio.abrir}</Link>
          <span className={estilos.micro}>{mensagens.studio.micro}</span>
        </div>
        {projeto.caminhoDisco && !arquivado ? <AcaoIaCodigo projeto={projeto} /> : null}
      </div>

      <section aria-labelledby="titulo-versoes" className={estilos.versoes}>
        <h2 id="titulo-versoes">{m.versoes}</h2>
        {versoes.data ? (
          <ol className={estilos.linhaDoTempo}>
            {versoes.data.map((versao) => (
              <li key={versao.versao} className={versao.ativo ? estilos.versaoAtiva : estilos.versao}>
                <span className={estilos.marco} aria-hidden="true" />
                <span className={estilos.mono}>v{versao.versao}</span>
                <time dateTime={versao.criadoEm} className={estilos.sutil}>{formatarData(versao.criadoEm)}</time>
                {versao.ativo ? <Selo estado="ativa">{m.versaoAtiva}</Selo> : null}
              </li>
            ))}
          </ol>
        ) : <p role="status" className={estilos.estado}>{mensagens.estados.carregando}</p>}
      </section>

      <section aria-labelledby="titulo-runs" className={estilos.historicoRuns}>
        <h2 id="titulo-runs">Histórico de execuções</h2>
        {runs.isPending ? <p role="status" className={estilos.estado}>Carregando execuções…</p> : null}
        {runs.isError ? (
          <div role="alert" className={estilos.erro}>
            <p>{runs.error?.message ?? mensagens.estados.erroGenerico}</p>
            <Botao variante="secundario" onClick={() => runs.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
          </div>
        ) : null}
        {runs.data?.runs.length === 0 ? <p className={estilos.estado}>Ainda não há execuções registradas para este projeto.</p> : null}
        {runs.data?.runs.length > 0 ? (
          <ol className={estilos.listaRuns}>
            {runs.data.runs.map((run) => (
              <li key={run.id} className={estilos.run}>
                <div className={estilos.runResumo}>
                  <strong>{run.cmd} · {run.comandoId}</strong>
                  <span>{rotuloEstadoRun[run.estado] ?? run.estado}</span>
                  <span>Duração: {formatarDuracao(run.duracaoMs)}</span>
                  <span>Exit code: {run.exitCode ?? '—'}</span>
                  <time dateTime={run.iniciadoEm}>{formatarData(run.iniciadoEm)}</time>
                </div>
                <div className={estilos.acoesRun}>
                  <Botao
                    variante="fantasma"
                    aria-pressed={runSelecionado === run.id}
                    onClick={() => {
                      setRunSelecionado(run.id);
                      setDeslocamentoLogs(0);
                    }}
                  >
                    {runSelecionado === run.id ? 'Log aberto' : 'Ver log'}
                  </Botao>
                  {run.estado === 'interrompida' ? (
                    <Link to={`/projetos/${projeto.id}/wizard`} className={estilos.linkDiscreto}>
                      Gerar novo plano para retomar
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        ) : null}
        {runs.data && runs.data.total > runs.data.runs.length ? (
          <p className={estilos.sutil}>Mostrando as {runs.data.runs.length} execuções mais recentes.</p>
        ) : null}
        {runSelecionado ? (
          <div className={estilos.painelLog} role="region" aria-labelledby="titulo-log-run">
            <h3 id="titulo-log-run">Log da execução</h3>
            {logs.isPending ? <p role="status" className={estilos.estado}>Carregando log…</p> : null}
            {logs.isError ? (
              <div role="alert" className={estilos.erro}>
                <p>{logs.error?.message ?? mensagens.estados.erroGenerico}</p>
                <Botao variante="secundario" onClick={() => logs.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
              </div>
            ) : null}
            {logs.data?.aviso ? <p role="note" className={estilos.aviso}>{logs.data.aviso}</p> : null}
            {logs.data?.linhas.length > 0 ? (
              <>
                <pre className={estilos.saidaLog} role="log">
                  {logs.data.linhas.map((linha) => `${linha.stream === 'stderr' ? '[stderr] ' : ''}${linha.linha}`).join('\n')}
                </pre>
                <div className={estilos.paginacaoLogs}>
                  <Botao
                    variante="fantasma"
                    desabilitado={deslocamentoLogs === 0}
                    onClick={() => setDeslocamentoLogs(Math.max(0, deslocamentoLogs - TAMANHO_PAGINA_LOG))}
                  >
                    Linhas anteriores
                  </Botao>
                  <span className={estilos.sutil}>
                    {deslocamentoLogs + 1}–{Math.min(deslocamentoLogs + logs.data.linhas.length, logs.data.paginacao.total)} de {logs.data.paginacao.total}
                  </span>
                  <Botao
                    variante="fantasma"
                    desabilitado={!logs.data.paginacao.temMais}
                    onClick={() => setDeslocamentoLogs(deslocamentoLogs + TAMANHO_PAGINA_LOG)}
                  >
                    Próximas linhas
                  </Botao>
                </div>
              </>
            ) : null}
          </div>
        ) : null}
        {runs.data?.runs.some((run) => run.estado === 'interrompida') ? (
          <p className={estilos.micro}>
            A retomada sempre exige um novo plano, revisão dos conflitos atuais e aprovação antes de qualquer escrita.
          </p>
        ) : null}
      </section>
    </section>
  );
}
