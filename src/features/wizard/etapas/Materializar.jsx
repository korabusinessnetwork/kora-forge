import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarPlano } from '../../../services/plano.js';
import { materializar, obterMaterializacao, decidirMaterializacao, pararRun } from '../../../services/materializacao.js';
import { abrirPastaDoProjeto } from '../../../services/projetos.js';
import { useLogDoRun } from '../../../hooks/useLogDoRun.js';
import Botao from '../../../components/shared/Botao/Botao.jsx';
import Icone from '../../../components/shared/Icone/Icone.jsx';
import CampoBooleano from '../../../components/shared/CampoBooleano/CampoBooleano.jsx';
import PainelPlano from '../../../components/plano/PainelPlano/PainelPlano.jsx';
import PainelMaterializacao from '../../../components/plano/PainelMaterializacao/PainelMaterializacao.jsx';
import PainelLog from '../../../components/plano/PainelLog/PainelLog.jsx';
import TelaFinal from '../../../components/plano/TelaFinal/TelaFinal.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './Fundacao.module.css';

const m = mensagens.wizard.passos.materializar;
const mm = mensagens.materializacao;
const EM_ANDAMENTO = ['escrevendo', 'rodando'];
const TERMINADA = ['concluida', 'abortada'];

// Qual comando o log acompanha quando ninguém escolheu: o que está rodando agora, e não havendo
// nenhum, o último que já rodou. O usuário não deveria precisar clicar para ver o que acontece.
export function runIdEmFoco(materializacao) {
  if (!materializacao) return null;
  const comandos = materializacao.comandos ?? [];
  const rodando = comandos.find((comando) => comando.estado === 'rodando' && comando.runId);
  if (rodando) return rodando.runId;
  const comRun = comandos.filter((comando) => comando.runId);
  return comRun.length > 0 ? comRun[comRun.length - 1].runId : null;
}

export default function Materializar({ valor, onChange, projeto }) {
  const clienteQuery = useQueryClient();
  // Seleção manual do comando cujo log está na tela. `null` significa "siga o que está rodando";
  // uma escolha explícita é respeitada e não é atropelada pelo avanço da fila.
  const [runEscolhido, setRunEscolhido] = useState(null);
  const [tentativaDeLog, setTentativaDeLog] = useState(0);

  const plano = useQuery({ queryKey: ['plano', projeto.id], queryFn: () => gerarPlano(projeto.id), retry: false });
  const materializacao = useQuery({
    queryKey: ['materializacao', projeto.id],
    queryFn: () => obterMaterializacao(projeto.id),
    retry: false,
    // Enquanto está rodando, o estado muda sozinho. O log linha a linha chega pelo WebSocket.
    refetchInterval: (consulta) => (EM_ANDAMENTO.includes(consulta.state.data?.estado) ? 1000 : false),
  });

  const atualizar = (dados) => clienteQuery.setQueryData(['materializacao', projeto.id], dados);
  const aprovar = useMutation({
    mutationFn: () => materializar(projeto.id, plano.data.hashBlueprint),
    onSuccess: atualizar,
    onError: (erro) => {
      if (erro?.codigo === 'FORGE_PLAN_STALE' || (erro?.codigo === 'FORGE_RUN_FAILED' && erro?.detalhe?.relatorioParcial)) {
        void clienteQuery.invalidateQueries({ queryKey: ['plano', projeto.id] });
      }
    },
  });
  const decidir = useMutation({ mutationFn: (acao) => decidirMaterializacao(projeto.id, acao), onSuccess: atualizar });
  const parar = useMutation({
    mutationFn: (runId) => pararRun(runId),
    onSuccess: () => clienteQuery.invalidateQueries({ queryKey: ['materializacao', projeto.id] }),
  });
  // Abrir a pasta é capacidade própria do Forge (ADR-010), então passa pelo servidor. A função é
  // encapsulada em vez de passada direto porque o React Query entrega contexto próprio ao
  // `mutationFn`, e ele acabaria virando argumento do serviço (R-10).
  const abrir = useMutation({ mutationFn: () => abrirPastaDoProjeto(projeto.id) });

  const dados = materializacao.data ?? null;
  const runId = runEscolhido ?? runIdEmFoco(dados);
  // A tentativa entra na chave para "conectar de novo" refazer a assinatura do mesmo run.
  const log = useLogDoRun(runId ? `${runId}` : null, tentativaDeLog);
  // Sem run em foco não há comando em foco. Sem o `runId &&`, um `runId` nulo casaria com o
  // primeiro comando ainda pendente, que também tem `runId` nulo, e o log diria estar mostrando
  // a saída de um comando que nunca rodou.
  const comandoEmFoco = (runId && dados?.comandos.find((comando) => comando.runId === runId)) || null;

  const faltaWorkspace = plano.error?.detalhe?.issues?.[0]?.caminho === 'workspace';
  const ferramentas = aprovar.error?.detalhe?.ferramentas?.filter((ferramenta) => !ferramenta.ok) ?? [];
  const relatorioParcial = aprovar.error?.detalhe?.relatorioParcial;
  const planoVelho = aprovar.error?.codigo === 'FORGE_PLAN_STALE';
  const emAndamento = dados && EM_ANDAMENTO.includes(dados.estado);
  const terminada = dados && TERMINADA.includes(dados.estado);

  return (
    <>
      {plano.isPending ? <p role="status" className={estilos.texto}>{mensagens.plano.carregando}</p> : null}

      {plano.isError ? (
        <div role="alert" className={estilos.erro}>
          <p className={estilos.erroLinha}><Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />{plano.error?.message ?? mensagens.estados.erroGenerico}</p>
          {faltaWorkspace
            ? <Link to="/config">{mensagens.plano.erroWorkspace}</Link>
            : <Botao variante="secundario" onClick={() => plano.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>}
        </div>
      ) : null}

      {terminada ? (
        <TelaFinal
          materializacao={dados}
          projeto={projeto}
          onAbrir={() => abrir.mutate()}
          abrindo={abrir.isPending}
          erroAoAbrir={abrir.error}
        />
      ) : null}

      {plano.data && !terminada ? <PainelPlano plano={plano.data} /> : null}

      {dados ? (
        <>
          <PainelMaterializacao
            materializacao={dados}
            onDecidir={(acao) => decidir.mutate(acao)}
            onParar={(id) => parar.mutate(id)}
            decidindo={decidir.isPending}
            onSelecionar={setRunEscolhido}
            selecionado={runId}
          />
          <PainelLog
            comando={comandoEmFoco}
            eventos={log.eventos}
            descartados={log.descartados}
            estado={log.estado}
            onParar={(id) => parar.mutate(id)}
            onReconectar={() => setTentativaDeLog((n) => n + 1)}
          />
        </>
      ) : null}

      {aprovar.isError ? (
        <div role="alert" className={estilos.erro}>
          {ferramentas.length > 0 ? (
            <>
              <p className={estilos.erroLinha}><Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />{mm.ferramentasAusentes}</p>
              <ul className={estilos.erroLista}>
                {ferramentas.map((ferramenta) => (
                  <li key={ferramenta.bin}>{mm.ferramentaLinha(ferramenta.bin, ferramenta.min, ferramenta.encontrada)}</li>
                ))}
              </ul>
            </>
          ) : <p className={estilos.erroLinha}><Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />{planoVelho ? mm.planoVelho : (aprovar.error?.message ?? mensagens.estados.erroGenerico)}</p>}
          {relatorioParcial ? (
            <div>
              <p>A escrita parou em {relatorioParcial.alvoEmFalha}. Os arquivos já escritos foram mantidos; revise o plano atualizado antes de tentar novamente.</p>
              {[
                ['Criados', relatorioParcial.criados],
                ['Sobrescritos', relatorioParcial.sobrescritos],
                ['Pendentes', relatorioParcial.pendentes],
              ].map(([rotulo, arquivos]) => arquivos?.length ? (
                <div key={rotulo}>
                  <strong>{rotulo}</strong>
                  <ul className={estilos.erroLista}>{arquivos.map((arquivo) => <li key={arquivo}>{arquivo}</li>)}</ul>
                </div>
              ) : null)}
            </div>
          ) : null}
        </div>
      ) : null}

      {plano.data && !dados ? (
        <div className={estilos.aprovar}>
          <p className={estilos.aprovarTexto}>{mm.aprovarMicro}</p>
          <Botao variante="primario" carregando={aprovar.isPending || emAndamento || plano.isFetching} desabilitado={plano.isError || plano.isFetching} onClick={() => aprovar.mutate()}>{mm.aprovar}</Botao>
        </div>
      ) : null}

      <CampoBooleano id="confirmada" rotulo={m.confirmada.rotulo} microtexto={m.confirmada.micro} valor={valor.confirmada} padrao={false} onChange={(novo) => onChange({ ...valor, confirmada: novo })} />
    </>
  );
}
