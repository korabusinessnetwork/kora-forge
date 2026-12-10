import { mensagens } from '../../mensagens.js';
import estilos from './escritorio.module.css';

const m = mensagens.autoforge;

// A carta da caixa de correio: o que a rodada entregou e como foi verificada.
export default function Carta({ rodada }) {
  const verificacao = [rodada.testes && `Testes: ${rodada.testes}`, rodada.build && `Build: ${rodada.build}`]
    .filter(Boolean)
    .join(' | ');
  return (
    <section className={estilos.carta} aria-label={m.carta.oQueFoi}>
      <p className={estilos.cartaRotulo}>{m.carta.oQueFoi}</p>
      <p className={estilos.cartaTexto}>{rodada.commitResumo || m.carta.semCommit}</p>
      {rodada.diffEstatistica ? <pre className={estilos.cartaDiff}>{rodada.diffEstatistica}</pre> : null}
      {verificacao ? (
        <>
          <p className={estilos.cartaRotulo}>{m.carta.verificacao}</p>
          <p className={estilos.cartaTexto}>{verificacao}</p>
        </>
      ) : null}
    </section>
  );
}
