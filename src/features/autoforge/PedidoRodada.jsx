import Selo from '../../components/shared/Selo/Selo.jsx';
import { mensagens } from '../../mensagens.js';
import { lerPedido } from './lerPedido.js';
import estilos from './PedidoRodada.module.css';

const m = mensagens.autoforge;
const campos = mensagens.autoforge.lote.campos;

// O pedido da rodada, legível. Texto livre aparece como o dono escreveu; proposta de lote (JSON)
// vira lista: título em destaque, tipo como selo, justificativa em texto e evidência com caminho.
export default function PedidoRodada({ pedido }) {
  const lido = lerPedido(pedido);
  if (lido.forma === 'vazio') return null;

  if (lido.forma === 'texto') {
    return (
      <div className={estilos.pedido}>
        <p className={estilos.rotulo}>{m.carta.pedido}</p>
        <p className={estilos.texto}>{lido.texto}</p>
      </div>
    );
  }

  return (
    <div className={estilos.pedido}>
      <p className={estilos.rotulo}>{m.carta.pedido}</p>
      <ul className={estilos.melhorias}>
        {lido.melhorias.map((melhoria, indice) => (
          <li key={`${melhoria.titulo}-${indice}`} className={estilos.melhoria}>
            <div className={estilos.topo}>
              <strong className={estilos.titulo}>{melhoria.titulo}</strong>
              {melhoria.tipo ? <Selo estado="pendente">{melhoria.tipo}</Selo> : null}
            </div>
            {melhoria.justificativa ? <p className={estilos.texto}>{melhoria.justificativa}</p> : null}
            {melhoria.evidencias.length > 0 ? (
              <div className={estilos.grupo}>
                <p className={estilos.rotulo}>{campos.evidencias}</p>
                <ul className={estilos.evidencias}>
                  {melhoria.evidencias.map((evidencia, posicao) => (
                    <li key={`${evidencia.caminho}-${evidencia.referencia}-${posicao}`}>
                      {evidencia.caminho ? <code className={estilos.caminho}>{evidencia.caminho}</code> : null}
                      {evidencia.referencia ? <span className={estilos.referencia}>{evidencia.referencia}</span> : null}
                      {evidencia.motivo ? <span>{evidencia.motivo}</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {melhoria.impactoEsperado ? (
              <p className={estilos.texto}>
                <span className={estilos.rotuloEmLinha}>{campos.impacto}:</span> {melhoria.impactoEsperado}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
