import { mensagens } from '../../mensagens.js';
import { recadoDoLog } from './recado.js';
import estilos from './escritorio.module.css';

const m = mensagens.autoforge;

// A carta da caixa de correio: o que a rodada entregou e o recado que a IA deixou no fim.
export default function Carta({ rodada, textoLog = '' }) {
  const recado = recadoDoLog(textoLog);
  return (
    <section className={estilos.carta} aria-label={m.carta.oQueFoi}>
      <p className={estilos.cartaRotulo}>{m.carta.oQueFoi}</p>
      <p className={estilos.cartaTexto}>{rodada.commitResumo || m.carta.semCommit}</p>
      <p className={estilos.cartaRotulo}>{m.carta.recado}</p>
      <p className={estilos.cartaTexto}>{recado || m.carta.semRecado}</p>
    </section>
  );
}
