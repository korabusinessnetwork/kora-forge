import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarRelatorioIa, obterMemoriaObsidiana, obterRelatorioIa, sincronizarMemoriaObsidiana } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import TabelaProvedores from './TabelaProvedores.jsx';
import estilos from './ia.module.css';

const m = mensagens.ia.relatorio;
const e = mensagens.estados;

// Logs, relatório e aprendizado da IA (ADR-013, base do painel da Fase 6).
export default function RelatorioIa() {
  const cliente = useQueryClient();
  const relatorio = useQuery({ queryKey: ['ia', 'relatorio'], queryFn: () => obterRelatorioIa() });
  const memoria = useQuery({
    queryKey: ['ia', 'memoria'],
    queryFn: () => obterMemoriaObsidiana(),
    refetchInterval: 5000,
  });
  const gerar = useMutation({
    mutationFn: () => gerarRelatorioIa(),
    onSuccess: (dados) => cliente.setQueryData(['ia', 'relatorio'], dados),
  });
  const sincronizar = useMutation({
    mutationFn: () => sincronizarMemoriaObsidiana(),
    onSuccess: (dados) => cliente.setQueryData(['ia', 'memoria'], dados),
  });
  const r = relatorio.data;
  const mem = memoria.data;
  const estadoMemoria = !mem ? m.memoria.carregando
    : mem.estado === 'nao-configurado' ? m.memoria.estados.naoConfigurado
      : m.memoria.estados[mem.estado];
  const tomMemoria = mem?.estado === 'sincronizado' ? 'ok'
    : mem?.estado === 'erro' ? 'perigo'
      : mem?.estado === 'pendente' ? 'aviso' : 'neutro';
  return (
    <section className={estilos.secao} aria-labelledby="titulo-relatorio">
      <div className={estilos.cabecalhoSecao}>
        <div className={estilos.cabecalhoTexto}>
          <h2 id="titulo-relatorio" className={estilos.tituloSecao}>{m.titulo}</h2>
          <p className={estilos.descricao}>{m.texto}</p>
        </div>
        <Botao variante="secundario" carregando={gerar.isPending} onClick={() => gerar.mutate()}>{m.gerar}</Botao>
      </div>
      {gerar.isError ? <p role="alert" className={estilos.erroCurto}>{gerar.error?.message}</p> : null}

      <section className={estilos.painel} aria-labelledby="titulo-memoria">
        <div className={estilos.linha}>
          <h3 id="titulo-memoria" className={estilos.tituloPainel}>{m.memoria.titulo}</h3>
          <strong className={`${estilos.selo} ${estilos[`tom_${tomMemoria}`]}`} role="status">{estadoMemoria}</strong>
        </div>
        <p className={estilos.muted}>
          {mem?.vaultNome ? preencher(m.memoria.vault, { vault: mem.vaultNome }) : m.memoria.semVault}
          {mem?.pendentes ? ` · ${preencher(m.memoria.pendentes, { n: mem.pendentes })}` : ''}
        </p>
        {mem?.vaultPath ? <p className={estilos.comando}>{mem.vaultPath}</p> : null}
        {mem?.vaultUri ? <p className={estilos.muted}>{m.memoria.fallback}</p> : null}
        {mem?.ultimaSincronizacao ? <p className={estilos.muted}>{preencher(m.memoria.ultimaSincronizacao, { data: new Date(mem.ultimaSincronizacao).toLocaleString('pt-BR') })}</p> : null}
        {mem?.detalhe ? <p role="alert" className={estilos.erroCurto}>{mem.detalhe}</p> : null}
        {memoria.isError ? <p role="alert" className={estilos.erroCurto}>{memoria.error?.message}</p> : null}
        {sincronizar.isError ? <p role="alert" className={estilos.erroCurto}>{sincronizar.error?.message}</p> : null}
        <div className={estilos.acoes}>
          <Botao
            variante="secundario"
            carregando={sincronizar.isPending}
            onClick={() => sincronizar.mutate()}
            desabilitado={!mem || mem.estado === 'nao-configurado'}
          >
            {m.memoria.sincronizar}
          </Botao>
          {mem?.vaultUri ? (
            <a className={estilos.linkAcao} href={mem.vaultUri}>
              <span>{m.memoria.abrir}</span>
              <Icone nome="externo" tamanho={14} />
            </a>
          ) : null}
        </div>
      </section>

      {relatorio.isPending ? <p role="status" className={estilos.carregando}>{e.carregando}</p> : null}
      {relatorio.isError ? (
        <div role="alert" className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p className={estilos.erroTexto}>{relatorio.error?.message ?? e.erroGenerico}</p>
          <Botao variante="secundario" onClick={() => relatorio.refetch()}>{e.tentarDeNovo}</Botao>
        </div>
      ) : null}
      {r ? (
        <>
          <p className={estilos.resumoNumeros}>{preencher(m.chamadas, r.chamadas)} · {preencher(m.acoes, r.acoes)}</p>
          {r.porProvedor.length ? <TabelaProvedores porProvedor={r.porProvedor} /> : <p className={estilos.vazio}>{m.semDados}</p>}
          {r.porProjeto.length ? (
            <div className={estilos.subsecao}>
              <h3 className={estilos.tituloPainel}>{m.porProjeto}</h3>
              <ul className={estilos.resultado}>
                {r.porProjeto.map((p) => <li key={p.projeto}>{p.projeto}: {p.acoes} ({p.falhas} com falha)</li>)}
              </ul>
            </div>
          ) : null}
          {r.relatorio ? <pre className={estilos.relatorio}>{r.relatorio}</pre> : <p className={estilos.vazio}>{m.semRelatorio}</p>}
        </>
      ) : null}
    </section>
  );
}
