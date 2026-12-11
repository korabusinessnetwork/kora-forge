import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarRelatorioIa, obterMemoriaObsidiana, obterRelatorioIa, sincronizarMemoriaObsidiana } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import TabelaProvedores from './TabelaProvedores.jsx';
import estilos from './ia.module.css';

const m = mensagens.ia.relatorio;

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
  const classeMemoria = mem?.estado === 'sincronizado' ? estilos.ok
    : mem?.estado === 'erro' ? estilos.ruim
      : mem?.estado === 'pendente' ? estilos.aviso : estilos.neutro;
  return (
    <section className={estilos.bloco} aria-labelledby="titulo-relatorio">
      <div className={estilos.linha}>
        <h2 id="titulo-relatorio">{m.titulo}</h2>
        <Botao variante="secundario" carregando={gerar.isPending} onClick={() => gerar.mutate()}>{m.gerar}</Botao>
      </div>
      <p className={estilos.muted}>{m.texto}</p>
      {gerar.isError ? <p role="alert" className={estilos.ruim}>{gerar.error?.message}</p> : null}
      <div className={estilos.memoria} aria-labelledby="titulo-memoria">
        <div className={estilos.linha}>
          <h3 id="titulo-memoria">{m.memoria.titulo}</h3>
          <strong className={classeMemoria} role="status">{estadoMemoria}</strong>
        </div>
        <p className={estilos.muted}>
          {mem?.vaultNome ? preencher(m.memoria.vault, { vault: mem.vaultNome }) : m.memoria.semVault}
          {mem?.pendentes ? ` · ${preencher(m.memoria.pendentes, { n: mem.pendentes })}` : ''}
        </p>
        {mem?.vaultPath ? <p className={estilos.codigo}>{mem.vaultPath}</p> : null}
        {mem?.vaultUri ? <p className={estilos.muted}>{m.memoria.fallback}</p> : null}
        {mem?.ultimaSincronizacao ? <p className={estilos.muted}>{preencher(m.memoria.ultimaSincronizacao, { data: new Date(mem.ultimaSincronizacao).toLocaleString('pt-BR') })}</p> : null}
        {mem?.detalhe ? <p role="alert" className={estilos.ruim}>{mem.detalhe}</p> : null}
        {memoria.isError ? <p role="alert" className={estilos.ruim}>{memoria.error?.message}</p> : null}
        {sincronizar.isError ? <p role="alert" className={estilos.ruim}>{sincronizar.error?.message}</p> : null}
        <div className={estilos.linha}>
          {mem?.vaultUri ? <a className={estilos.linkProvedor} href={mem.vaultUri}>{m.memoria.abrir}</a> : null}
          <Botao
            variante="secundario"
            carregando={sincronizar.isPending}
            onClick={() => sincronizar.mutate()}
            desabilitado={!mem || mem.estado === 'nao-configurado'}
          >
            {m.memoria.sincronizar}
          </Botao>
        </div>
      </div>
      {r ? (
        <>
          <p>{preencher(m.chamadas, r.chamadas)} · {preencher(m.acoes, r.acoes)}</p>
          {r.porProvedor.length ? <TabelaProvedores porProvedor={r.porProvedor} /> : <p className={estilos.muted}>{m.semDados}</p>}
          {r.porProjeto.length ? (
            <>
              <h3>{m.porProjeto}</h3>
              <ul className={estilos.resultado}>
                {r.porProjeto.map((p) => <li key={p.projeto}>{p.projeto}: {p.acoes} ({p.falhas} com falha)</li>)}
              </ul>
            </>
          ) : null}
          {r.relatorio ? <pre className={estilos.relatorio}>{r.relatorio}</pre> : <p className={estilos.muted}>{m.semRelatorio}</p>}
        </>
      ) : null}
    </section>
  );
}
