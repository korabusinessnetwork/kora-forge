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
      className={`${estilos.personagem} ${estado === 'trabalhando' ? estilos.emTrabalho : ''}`}
      viewBox="0 0 24 40"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse className={estilos.sombra} cx="12" cy="38.4" rx="6.4" ry="1.6" />
      <g className={estilos.pernaEsquerda}>
        <rect className={`${estilos.calca} ${estilos.traco}`} x="8" y="23.4" width="3.6" height="10.6" rx="1.8" />
        <rect className={`${estilos.sapato} ${estilos.traco}`} x="6.6" y="33.6" width="6.2" height="4.4" rx="2.2" />
      </g>
      <g className={estilos.pernaDireita}>
        <rect className={`${estilos.calca} ${estilos.traco}`} x="12.4" y="23.4" width="3.6" height="10.6" rx="1.8" />
        <rect className={`${estilos.sapato} ${estilos.traco}`} x="11.2" y="33.6" width="6.2" height="4.4" rx="2.2" />
      </g>
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="7.2" y="12.4" width="9.6" height="11.6" rx="3.4" />
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="4.5" y="13.4" width="3.2" height="8.6" rx="1.6" transform="rotate(-8 6.1 17.7)" />
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="16.3" y="13.4" width="3.2" height="8.6" rx="1.6" transform="rotate(8 17.9 17.7)" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="5.5" y="21.4" width="3.2" height="3.4" rx="1.7" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="15.3" y="21.4" width="3.2" height="3.4" rx="1.7" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="8.8" y="10.6" width="6.4" height="3" rx="1.5" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="6.2" y="0.6" width="11.6" height="11.2" rx="5.6" />
      <rect className={`${estilos.cabelo} ${estilos.traco}`} x="6" y="0.4" width="12" height="6" rx="5" />
      <circle className={estilos.olho} cx="9.6" cy="8.2" r="1" />
      <circle className={estilos.olho} cx="14.4" cy="8.2" r="1" />
      <path className={estilos.boca} d="M10.2 9.8c1 1 2.6 1 3.6 0" />
    </svg>
  );
}

function CartaoSubagente({ subagente, testId = 'cartao-subagente' }) {
  const estado = estados[subagente.estado] ?? {
    rotulo: m.escritorio.estadoIndisponivel,
    classe: estilos.aguardando,
  };
  const papel = textoCurto(subagente.papel, 60) || m.escritorio.papelDesconhecido;
  const tarefa = textoCurto(subagente.tarefa) || m.escritorio.tarefaIndisponivel;
  const atividade = textoCurto(subagente.atividade, 100) || m.escritorio.atividadeSemDetalhes;

  return (
    <li className={estilos.cartaoAgente} data-testid={testId}>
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
  // O agente principal é real e está sempre trabalhando enquanto a rodada existe. Ele não é
  // subagente: tem cartão e marcador próprios.
  const atividadePrincipal = textoCurto(rodada?.atividadePrincipal, 60);
  const principal = rodada
    ? {
      id: 'agente-principal',
      papel: m.escritorio.agentePrincipal,
      tarefa: rodada.modo === 'audit'
        ? m.escritorio.tarefaPrincipalAuditoria
        : m.escritorio.tarefaPrincipal,
      atividade: atividadePrincipal || (aguardandoAtividade
        ? m.escritorio.principalConectando
        : indisponivel
          ? m.escritorio.principalSemTelemetria
          : m.escritorio.principalTrabalhando),
      // O balão do principal fala o arquivo que ele está mexendo, ou o que está fazendo.
      fala: atividadePrincipal || (rodada.modo === 'audit'
        ? m.escritorio.tarefaPrincipalAuditoria
        : m.escritorio.tarefaPrincipal),
      estado: 'trabalhando',
    }
    : null;
  const personagens = principal ? [principal, ...subagentes] : subagentes;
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
        <div className={estilos.sala} aria-hidden="true" />
        <span className={estilos.placa}>{m.escritorio.placa}</span>
        <span className={estilos.seloSala}>{m.escritorio.salas}</span>
        {personagens.length > 0 ? (
          <ul className={estilos.camadaPersonagens} aria-hidden="true">
            {personagens.map((agente, indice) => (
              <li
                key={agente.id}
                className={estilos.estacaoPersonagem}
                data-testid={agente.id === principal?.id ? 'personagem-principal' : 'personagem-subagente'}
              >
                <span className={estilos.balao}>
                  {textoCurto(agente.fala ?? agente.atividade, 60) || m.escritorio.atividadeSemDetalhes}
                </span>
                <span className={estilos.corpoPersonagem}>
                  <Personagem estado={agente.estado} />
                  <span className={estilos.numeroEstacao}>{agente.id === principal?.id ? 'P' : indice}</span>
                </span>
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
                : m.escritorio.principalSemSubagentes}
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

      {personagens.length > 0 && !erro ? (
        <ul className={estilos.listaAgentes} aria-label={m.escritorio.listaSubagentes} aria-live="polite" aria-relevant="additions text">
          {principal ? (
            <CartaoSubagente subagente={principal} testId="cartao-agente-principal" />
          ) : null}
          {subagentes.map((subagente) => (
            <CartaoSubagente key={subagente.id} subagente={subagente} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
