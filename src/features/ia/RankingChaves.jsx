import { useState } from 'react';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import estilos from './ia.module.css';

const m = mensagens.ia.ranking;
const e = mensagens.estados;
const LIMITE = 8;

// Ranking ilustrativo: quais chaves vale mais a pena cadastrar primeiro. Clicar em "Cadastrar"
// abre a nova chave no cartão do provedor.
export default function RankingChaves({ ranking, carregando = false, erro = null, onTentarDeNovo, onCadastrar }) {
  const [todos, setTodos] = useState(false);
  if (!ranking?.length && !carregando && !erro) return null;
  const lista = ranking ?? [];
  const maximo = Math.max(...lista.map((r) => r.pontos), 1);
  const visiveis = todos ? lista : lista.slice(0, LIMITE);
  return (
    <section className={estilos.secao} aria-labelledby="titulo-ranking">
      <div className={estilos.cabecalhoSecao}>
        <div className={estilos.cabecalhoTexto}>
          <h2 id="titulo-ranking" className={estilos.tituloSecao}>{m.titulo}</h2>
          <p className={estilos.descricao}>{m.legenda}</p>
        </div>
        {lista.length > LIMITE ? (
          <Botao variante="fantasma" onClick={() => setTodos(!todos)}>
            {todos ? m.verMenos : preencher(m.verTodos, { n: lista.length })}
          </Botao>
        ) : null}
      </div>
      {carregando && !lista.length ? <p role="status" className={estilos.carregando}>{e.carregando}</p> : null}
      {erro ? (
        <div role="alert" className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p className={estilos.erroTexto}>{erro}</p>
          {onTentarDeNovo ? <Botao variante="secundario" onClick={onTentarDeNovo}>{e.tentarDeNovo}</Botao> : null}
        </div>
      ) : null}
      {visiveis.length ? (
        <ol className={estilos.ranking}>
          {visiveis.map((r) => (
            <li key={r.id} className={estilos.rk}>
              <span className={estilos.posicao}>{r.posicao}</span>
              <span className={`${estilos.categoria} ${estilos[`cat${r.categoria}`] ?? ''}`} aria-label={`categoria ${r.categoria}`}>{r.categoria}</span>
              <div className={estilos.rkCorpo}>
                <div className={estilos.rkNome}>
                  {r.nome} <span className={estilos.etiqueta}>{r.tipo}</span>
                  {r.visao ? <span className={estilos.etiqueta}>{m.imagens}</span> : null}
                </div>
                <p className={estilos.muted}>{r.motivo}</p>
                {r.usos.length || r.reserva ? (
                  <p className={estilos.mono}>{r.usos.length ? preencher(m.usadoEm, { lista: r.usos.join(' · ') }) : m.reserva}</p>
                ) : null}
                {/* A largura é dado de tempo de execução: entra como custom property, o CSS desenha. */}
                <span className={estilos.barra} aria-hidden="true">
                  <span className={estilos.barraValor} style={{ '--largura': `${Math.round((100 * r.pontos) / maximo)}%` }} />
                </span>
              </div>
              <div className={estilos.rkAcao}>
                {r.chaves ? (
                  <span className={estilos.contagem}>
                    <Icone nome="ok" tamanho={14} />
                    {preencher(m.chaves, { n: r.chaves })}
                  </span>
                ) : (
                  <Botao variante="fantasma" onClick={() => onCadastrar?.(r.id)}>
                    <span className={estilos.botaoConteudo}><Icone nome="mais" tamanho={14} />{m.cadastrar}</span>
                  </Botao>
                )}
                {r.semCotaAte ? <span className={estilos.aviso}>{preencher(m.semCota, { hora: r.semCotaAte })}</span> : null}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
