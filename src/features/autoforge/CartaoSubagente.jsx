import { mensagens } from '../../mensagens.js';
import estilos from './escritorio.module.css';
import { textoCurto } from './textoCurto.js';

const m = mensagens.autoforge;
// Estado do agente vai por selo com ponto e fundo tingido, nunca por faixa colorida de um lado só.
// O cartão não leva SVG: o boneco mora só na planta.
const estados = {
  trabalhando: { rotulo: m.escritorio.estados.trabalhando, classe: estilos.trabalhando },
  aguardando: { rotulo: m.escritorio.estados.aguardando, classe: estilos.aguardando },
  concluido: { rotulo: m.escritorio.estados.concluido, classe: estilos.concluido },
  falhou: { rotulo: m.escritorio.estados.falhou, classe: estilos.falhou },
};

// Cartão de texto de um agente: papel, tarefa, atividade e estado. Sem boneco, que fica na planta.
export default function CartaoSubagente({ subagente, testId = 'cartao-subagente' }) {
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
        <p className={estilos.estadoAgente}>
          <span className={estilos.rotuloAgente}>{m.escritorio.rotulos.estado}</span>
          <span className={`${estilos.seloEstado} ${estado.classe}`}>
            {estado.rotulo}
          </span>
        </p>
      </div>
    </li>
  );
}
