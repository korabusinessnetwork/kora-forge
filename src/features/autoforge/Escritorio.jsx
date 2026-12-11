import { mensagens } from '../../mensagens.js';
import estilos from './escritorio.module.css';

const m = mensagens.autoforge;
const estados = {
  trabalhando: { rotulo: m.escritorio.estados.trabalhando, classe: estilos.trabalhando },
  aguardando: { rotulo: m.escritorio.estados.aguardando, classe: estilos.aguardando },
  concluido: { rotulo: m.escritorio.estados.concluido, classe: estilos.concluido },
  falhou: { rotulo: m.escritorio.estados.falhou, classe: estilos.falhou },
};

function textoCurto(valor, limite = 140) {
  return String(valor ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limite);
}

function Personagem({ estado }) {
  return (
    <svg
      className={`${estilos.personagem} ${estado === 'trabalhando' ? estilos.caminhando : ''}`}
      viewBox="0 0 24 40"
      aria-hidden="true"
      focusable="false"
      shapeRendering="crispEdges"
    >
      <rect className={estilos.pele} x="7" y="1" width="10" height="9" />
      <rect className={estilos.cabelo} x="6" y="0" width="12" height="4" />
      <rect className={estilos.cabelo} x="5" y="4" width="3" height="5" />
      <rect className={estilos.blusa} x="8" y="11" width="8" height="13" />
      <rect className={estilos.pele} x="4" y="12" width="4" height="11" />
      <rect className={estilos.pele} x="16" y="12" width="4" height="11" />
      <rect className={`${estilos.calca} ${estilos.pernaEsquerda}`} x="7" y="24" width="4" height="13" />
      <rect className={`${estilos.calca} ${estilos.pernaDireita}`} x="13" y="24" width="4" height="13" />
      <rect className={estilos.sapato} x="5" y="36" width="7" height="3" />
      <rect className={estilos.sapato} x="12" y="36" width="7" height="3" />
    </svg>
  );
}

function CartaoSubagente({ subagente }) {
  const estado = estados[subagente.estado] ?? {
    rotulo: m.escritorio.estadoIndisponivel,
    classe: estilos.aguardando,
  };
  const papel = textoCurto(subagente.papel, 60) || m.escritorio.papelDesconhecido;
  const tarefa = textoCurto(subagente.tarefa) || m.escritorio.tarefaIndisponivel;
  const atividade = textoCurto(subagente.atividade, 100) || m.escritorio.atividadeSemDetalhes;

  return (
    <li className={estilos.cartaoAgente} data-testid="cartao-subagente">
      <div className={estilos.detalhesAgente}>
        <h3 className={estilos.papel}>{papel}</h3>
        <p className={estilos.campoAgente}>
          <span className={estilos.rotuloAgente}>{m.escritorio.rotulos.tarefa}</span>
          <span>{tarefa}</span>
        </p>
        <p className={estilos.campoAgente}>
          <span className={estilos.rotuloAgente}>{m.escritorio.rotulos.atividade}</span>
          <span>{atividade}</span>
        </p>
        <p className={`${estilos.estadoAgente} ${estado.classe}`}>
          <span className={estilos.rotuloAgente}>{m.escritorio.rotulos.estado}</span>
          <span>{estado.rotulo}</span>
        </p>
      </div>
    </li>
  );
}

export default function Escritorio({ rodada = null, carregando = false, erro = false, expandido = false }) {
  const subagentes = Array.isArray(rodada?.subagentes) ? rodada.subagentes : [];
  const semRodada = !rodada && !carregando && !erro;
  const aguardandoAtividade = rodada?.atividadeEstado === 'aguardando';
  const indisponivel = rodada?.atividadeEstado === 'indisponivel';
  const tituloId = 'titulo-escritorio-autoforge';

  return (
    <section
      className={`${estilos.escritorio} ${expandido ? estilos.expandido : ''}`}
      aria-labelledby={tituloId}
    >
      <h2 id={tituloId} className={estilos.titulo}>{m.escritorio.titulo}</h2>
      <div
        className={estilos.planta}
        role="img"
        aria-label={m.escritorio.descricaoPlanta}
      >
        <div className={estilos.salapixel} aria-hidden="true" />
        <span className={estilos.placa}>{m.escritorio.placa}</span>
        <span className={estilos.seloSala}>{m.escritorio.salas}</span>
        {subagentes.length > 0 ? (
          <ul className={estilos.camadaPersonagens} aria-hidden="true">
            {subagentes.map((subagente, indice) => (
              <li key={subagente.id} className={estilos.estacaoPersonagem}>
                <Personagem estado={subagente.estado} />
                <span className={estilos.numeroEstacao}>{indice + 1}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className={estilos.statusAtividade} aria-live="polite" aria-atomic="true">
        {carregando ? <p role="status">{m.escritorio.carregando}</p> : null}
        {erro ? <p role="alert">{m.escritorio.erroCarregamento}</p> : null}
        {semRodada ? <p role="status">{m.escritorio.semRodada}</p> : null}
        {rodada && !carregando && !erro && subagentes.length === 0 ? (
          <p role="status">
            {aguardandoAtividade
              ? m.escritorio.atividadeAguardando
              : indisponivel
                ? m.escritorio.atividadeIndisponivel
                : m.escritorio.rodadaSemSubagentes}
          </p>
        ) : null}
        {rodada && aguardandoAtividade && subagentes.length > 0 ? (
          <p role="status">{m.escritorio.atividadeAguardando}</p>
        ) : null}
        {rodada && indisponivel && subagentes.length > 0 ? (
          <p role="status">{m.escritorio.atividadeIndisponivel}</p>
        ) : null}
        {indisponivel && rodada?.atividadeErro ? (
          <p className={estilos.erroAtividade}>{textoCurto(rodada.atividadeErro, 180)}</p>
        ) : null}
      </div>

      {subagentes.length > 0 && !erro ? (
        <ul className={estilos.listaAgentes} aria-label={m.escritorio.listaSubagentes} aria-live="polite" aria-relevant="additions text">
          {subagentes.map((subagente) => (
            <CartaoSubagente key={subagente.id} subagente={subagente} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
