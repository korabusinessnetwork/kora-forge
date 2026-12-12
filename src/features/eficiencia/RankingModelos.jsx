import Selo from '../../components/shared/Selo/Selo.jsx';
import { mensagens } from '../../mensagens.js';
import { formatarInteiro, formatarMs, formatarPercentual, formatarUsd } from './formatar.js';
import estilos from './RankingModelos.module.css';

const m = mensagens.eficiencia.ranking;

// Barras finas horizontais, uma cor só (a série é uma: pontuação). Nome à esquerda, número tabular
// à direita, trilho no meio. A largura é dado de execução e entra como custom property.
// A tabela logo abaixo carrega todas as métricas, para nada depender de cor ou de hover.
export default function RankingModelos({ ranking }) {
  return (
    <section className={estilos.secao} aria-labelledby="titulo-ranking">
      <div className={estilos.cabecalho}>
        <h2 id="titulo-ranking">{m.titulo}</h2>
        <p className={estilos.micro}>{m.micro}</p>
      </div>

      <div className={estilos.grafico} role="img" aria-label={m.grafico}>
        {ranking.map((linha) => {
          const pontuacao = Math.max(0, Math.min(linha.pontuacao, 100));
          const titulo = `${linha.nome}: ${linha.pontuacao} · ${formatarInteiro(linha.chamadas)} ${m.colunas.chamadas.toLowerCase()} · ${formatarPercentual(linha.taxaSucesso)} ${m.colunas.taxaSucesso.toLowerCase()}`;
          return (
            <div key={linha.modelo} className={estilos.linha} data-modelo={linha.modelo} title={titulo}>
              <span className={estilos.rotulo}>{linha.nome}</span>
              <span className={estilos.trilha}>
                {pontuacao > 0 ? (
                  <span
                    className={[estilos.barra, linha.amostraPequena ? estilos.amostra : null].filter(Boolean).join(' ')}
                    style={{ '--largura': `${pontuacao}%` }}
                  />
                ) : null}
              </span>
              <span className={estilos.valor}>{linha.pontuacao}</span>
            </div>
          );
        })}
      </div>

      <div className={estilos.rolagem}>
        <table className={estilos.tabela}>
          <thead>
            <tr>
              <th scope="col">{m.colunas.modelo}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.pontuacao}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.chamadas}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.taxaSucesso}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.custoMedio}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.custoPorSucesso}</th>
              <th scope="col" className={estilos.numero}>{m.colunas.latencia}</th>
            </tr>
          </thead>
          <tbody>
            {ranking.map((linha) => (
              <tr key={linha.modelo}>
                <th scope="row" className={estilos.modelo}>
                  <span>{linha.nome}</span>
                  <span className={estilos.selos}>
                    {linha.tier ? <Selo estado={linha.tier} /> : null}
                    {linha.amostraPequena ? <Selo estado="amostra_pequena" /> : null}
                  </span>
                </th>
                <td className={estilos.numero}>{linha.pontuacao}</td>
                <td className={estilos.numero}>{formatarInteiro(linha.chamadas)}</td>
                <td className={estilos.numero}>{formatarPercentual(linha.taxaSucesso)}</td>
                <td className={estilos.numero}>{formatarUsd(linha.custoMedioUsd)}</td>
                <td className={estilos.numero}>{linha.custoPorSucessoUsd === null ? m.semSucesso : formatarUsd(linha.custoPorSucessoUsd)}</td>
                <td className={estilos.numero}>{linha.duracaoMediaMs === null ? m.semLatencia : formatarMs(linha.duracaoMediaMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
