import { mensagens } from '../../mensagens.js';
import CartaoSubagente from './CartaoSubagente.jsx';
import estilos from './escritorio.module.css';
import Personagem from './Personagem.jsx';
import { textoCurto } from './textoCurto.js';

const m = mensagens.autoforge;

// Planta do escritório com um boneco por agente ativo e, abaixo, o cartão de texto de cada um.
// `planejando`: um lote está sendo gerado. O planejador ocupa a estação principal quando não há rodada.
export default function Escritorio({ rodada = null, planejando = false, carregando = false, erro = false, expandido = false }) {
  const subagentes = Array.isArray(rodada?.subagentes) ? rodada.subagentes : [];
  const planejador = !rodada && planejando;
  const semRodada = !rodada && !planejador && !carregando && !erro;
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
    : planejador
      ? {
        id: 'agente-principal',
        papel: m.escritorio.agentePlanejador,
        tarefa: m.escritorio.tarefaPlanejador,
        atividade: m.escritorio.atividadePlanejador,
        fala: m.escritorio.tarefaPlanejador,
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
        {erro ? <p role="alert" className={estilos.erroCarregamento}>{m.escritorio.erroCarregamento}</p> : null}
        {semRodada ? <p role="status" className={estilos.semRodada}>{m.escritorio.semRodada}</p> : null}
        {planejador && !carregando && !erro ? <p role="status">{m.escritorio.planejandoSemSubagentes}</p> : null}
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
