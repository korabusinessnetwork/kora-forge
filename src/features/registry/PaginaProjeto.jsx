import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { obterProjeto, atualizarProjeto, listarVersoesBlueprint } from '../../services/projetos.js';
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

export default function PaginaProjeto() {
  const { id } = useParams();
  const clienteQuery = useQueryClient();
  const consulta = useQuery({ queryKey: ['projeto', id], queryFn: () => obterProjeto(id) });
  const versoes = useQuery({ queryKey: ['projeto', id, 'versoes'], queryFn: () => listarVersoesBlueprint(id), enabled: Boolean(consulta.data) });
  const preset = useQuery({ queryKey: ['preset', consulta.data?.projeto.presetId], queryFn: () => obterPreset(consulta.data.projeto.presetId), enabled: Boolean(consulta.data) });
  const regras = useQuery({ queryKey: ['regras', id], queryFn: () => listarRegras(id), enabled: Boolean(consulta.data) });
  const [editando, setEditando] = useState(false);
  const [nomeNovo, setNomeNovo] = useState('');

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
    </section>
  );
}
