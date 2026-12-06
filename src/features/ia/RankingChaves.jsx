import { useState } from 'react';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import estilos from './ia.module.css';

const m = mensagens.ia.ranking;
const LIMITE = 8;

// Ranking ilustrativo: quais chaves vale mais a pena cadastrar primeiro. Clicar em "Cadastrar"
// abre a nova chave no cartão do provedor.
export default function RankingChaves({ ranking, onCadastrar }) {
  const [todos, setTodos] = useState(false);
  if (!ranking?.length) return null;
  const maximo = Math.max(...ranking.map((r) => r.pontos), 1);
  const visiveis = todos ? ranking : ranking.slice(0, LIMITE);
  return (
    <section className={estilos.bloco} aria-labelledby="titulo-ranking">
      <div className={estilos.linha}>
        <h2 id="titulo-ranking">{m.titulo}</h2>
        {ranking.length > LIMITE ? (
          <button type="button" className={estilos.linkBotao} onClick={() => setTodos(!todos)}>
            {todos ? m.verMenos : preencher(m.verTodos, { n: ranking.length })}
          </button>
        ) : null}
      </div>
      <p className={estilos.muted}>{m.legenda}</p>
      <ol className={estilos.ranking}>
        {visiveis.map((r) => (
          <li key={r.id} className={estilos.rk}>
            <span className={estilos.posicao}>{r.posicao}</span>
            <span className={`${estilos.categoria} ${estilos[`cat${r.categoria}`]}`} aria-label={`categoria ${r.categoria}`}>{r.categoria}</span>
            <div>
              <div className={estilos.rkNome}>
                {r.nome} <span className={estilos.etiqueta}>{r.tipo}</span>
                {r.visao ? <span className={estilos.etiqueta}>{m.imagens}</span> : null}
              </div>
              <p className={estilos.muted}>{r.motivo}</p>
              <p className={estilos.mono}>{r.usos.length ? preencher(m.usadoEm, { lista: r.usos.join(' · ') }) : r.reserva ? m.reserva : ''}</p>
              <div className={estilos.barra}><i style={{ width: `${Math.round((100 * r.pontos) / maximo)}%` }} /></div>
            </div>
            <div className={estilos.rkAcao}>
              {r.chaves ? <span className={estilos.ok}>{preencher(m.chaves, { n: r.chaves })}</span> : (
                <button type="button" className={estilos.linkBotao} onClick={() => onCadastrar?.(r.id)}>{m.cadastrar}</button>
              )}
              {r.semCotaAte ? <span className={estilos.aviso}>{preencher(m.semCota, { hora: r.semCotaAte })}</span> : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
