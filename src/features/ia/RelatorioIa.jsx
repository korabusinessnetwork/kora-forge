import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarRelatorioIa, obterRelatorioIa } from '../../services/ia.js';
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
  const gerar = useMutation({
    mutationFn: () => gerarRelatorioIa(),
    onSuccess: (dados) => cliente.setQueryData(['ia', 'relatorio'], dados),
  });
  const r = relatorio.data;
  return (
    <section className={estilos.bloco} aria-labelledby="titulo-relatorio">
      <div className={estilos.linha}>
        <h2 id="titulo-relatorio">{m.titulo}</h2>
        <Botao variante="secundario" carregando={gerar.isPending} onClick={() => gerar.mutate()}>{m.gerar}</Botao>
      </div>
      <p className={estilos.muted}>{m.texto}</p>
      {gerar.isError ? <p role="alert" className={estilos.ruim}>{gerar.error?.message}</p> : null}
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
