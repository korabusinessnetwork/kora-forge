import { useQuery } from '@tanstack/react-query';
import { obterGastosEspeculativos } from '../../services/eficiencia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import { formatarInteiro, formatarUsd } from './formatar.js';
import estilos from './GastosEspeculativos.module.css';

const m = mensagens.eficiencia.gastosEspeculativos;

export default function GastosEspeculativos({ periodo }) {
  const consulta = useQuery({
    queryKey: ['eficiencia', 'gastos-especulativos', periodo],
    queryFn: () => obterGastosEspeculativos({ periodo }),
    refetchInterval: 5000,
  });

  if (consulta.isPending) return <p role="status" className={estilos.estado}>{mensagens.estados.carregando}</p>;

  if (consulta.isError) {
    return (
      <div role="alert" className={estilos.erro}>
        <p>{consulta.error?.message ?? mensagens.estados.erroGenerico}</p>
        <Botao variante="secundario" onClick={() => consulta.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
      </div>
    );
  }

  const dados = consulta.data;
  return (
    <section className={estilos.painel} aria-labelledby="titulo-gastos-especulativos">
      <header className={estilos.cabecalho}>
        <h2 id="titulo-gastos-especulativos">{m.titulo}</h2>
        <p>{m.descricao}</p>
      </header>

      <div className={estilos.indicadores}>
        <div className={estilos.indicador}>
          <span>{m.tokensEntrada}</span>
          <strong>{formatarInteiro(dados.tokensEntrada)}</strong>
        </div>
        <div className={estilos.indicador}>
          <span>{m.tokensSaida}</span>
          <strong>{formatarInteiro(dados.tokensSaida)}</strong>
        </div>
        <div className={estilos.indicador}>
          <span>{m.chamadas}</span>
          <strong>{formatarInteiro(dados.chamadasTotal)}</strong>
        </div>
      </div>

      {dados.chamadasTotal === 0 ? <p className={estilos.vazio}>{m.vazio}</p> : null}

      <section className={estilos.cenarios} aria-labelledby="titulo-cenarios-claude">
        <h3 id="titulo-cenarios-claude">{m.cenarios}</h3>
        <div className={estilos.rolagem}>
          <table className={estilos.tabela}>
            <thead>
              <tr>
                <th scope="col">{m.colunas.modelo}</th>
                <th scope="col" className={estilos.numero}>{m.colunas.custo}</th>
              </tr>
            </thead>
            <tbody>
              {dados.modelos.map((modelo) => (
                <tr key={modelo.id}>
                  <th scope="row">
                    {modelo.nome}
                    {modelo.padraoKora ? <span className={estilos.selo}>{m.padraoKora}</span> : null}
                  </th>
                  <td className={estilos.numero}>{formatarUsd(modelo.custoEstimadoUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className={estilos.avisos}>
        <p>{m.cobertura}</p>
        <p>{m.semCache}</p>
        <p>
          {m.catalogo(dados.catalogoVersao, dados.catalogoAtualizadoEm)}{' '}
          <a href={dados.catalogoFonte} target="_blank" rel="noreferrer">{m.fonte}</a>
        </p>
        {dados.chamadasIncompletas > 0 ? (
          <p role="status">{m.incompletas(formatarInteiro(dados.chamadasIncompletas))}</p>
        ) : null}
        {dados.linhasInvalidas > 0 ? (
          <p role="status">{m.linhasInvalidas(formatarInteiro(dados.linhasInvalidas))}</p>
        ) : null}
        <p>{m.atualizacao}</p>
      </div>
    </section>
  );
}
