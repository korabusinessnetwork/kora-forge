import { mensagens } from '../../mensagens.js';
import estilos from './historicoCiclo.module.css';

const m = mensagens.autoforge.ciclo;

// Controles de segurança ainda sem prova e histórico de tentativas que falharam ou foram
// interrompidas. É leitura: nada aqui inicia ou altera o ciclo.
export default function HistoricoCiclo({ controles = [], historico = [] }) {
  const pendentes = controles.filter((controle) => !controle.atendido);
  return (
    <div className={estilos.raiz}>
      {pendentes.length > 0 ? (
        <section aria-labelledby="titulo-controles-ciclo">
          <h3 id="titulo-controles-ciclo" className={estilos.titulo}>{m.controles.titulo}</h3>
          <ul className={estilos.lista}>
            {pendentes.map((controle) => (
              <li key={controle.id} className={estilos.item}>{controle.rotulo}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby="titulo-historico-ciclo">
        <h3 id="titulo-historico-ciclo" className={estilos.titulo}>{m.historico.titulo}</h3>
        {historico.length === 0 ? (
          <p className={estilos.vazio}>{m.historico.vazio}</p>
        ) : (
          <ul className={estilos.lista}>
            {historico.map((tentativa) => (
              <li key={tentativa.id} className={estilos.item}>
                <strong>{tentativa.ideia}</strong>
                <span>{m.historico.tentativa(tentativa.tentativa, tentativa.estado)}</span>
                {tentativa.etapa ? <span>{m.historico.etapa(tentativa.etapa)}</span> : null}
                {tentativa.resumo ? <span>{tentativa.resumo}</span> : null}
                {tentativa.logRef ? <span>{m.historico.log(tentativa.logRef)}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
