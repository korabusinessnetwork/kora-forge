import { useQuery } from '@tanstack/react-query';
import { obterGastosEspeculativos } from '../../services/eficiencia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import Selo from '../../components/shared/Selo/Selo.jsx';
import { mensagens } from '../../mensagens.js';
import { formatarInteiro, formatarUsd } from './formatar.js';
import Indicador from './Indicador.jsx';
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
        <Icone nome="alerta" className={estilos.iconeErro} />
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

      {/* Mesma faixa de métricas do painel: uma superfície, três células, números tabulares. */}
      <div className={estilos.indicadores}>
        <Indicador rotulo={m.tokensEntrada} valor={formatarInteiro(dados.tokensEntrada)} />
        <Indicador rotulo={m.tokensSaida} valor={formatarInteiro(dados.tokensSaida)} />
        <Indicador rotulo={m.chamadas} valor={formatarInteiro(dados.chamadasTotal)} />
      </div>

      {dados.chamadasTotal === 0 ? (
        <p className={estilos.vazio}>
          <Icone nome="info" className={estilos.iconeVazio} />
          <span>{m.vazio}</span>
        </p>
      ) : null}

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
                    <span className={estilos.modelo}>
                      <span>{modelo.nome}</span>
                      {modelo.padraoKora ? <Selo estado="recomendado">{m.padraoKora}</Selo> : null}
                    </span>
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
