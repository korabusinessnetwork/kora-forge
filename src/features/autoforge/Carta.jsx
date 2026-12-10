import { mensagens } from '../../mensagens.js';
import { resumoDoLog } from './resumo.js';
import estilos from './escritorio.module.css';

const m = mensagens.autoforge;

// A carta da caixa de correio: primeiro o que mudou em palavras simples, depois o detalhe técnico.
export default function Carta({ rodada, textoLog = '' }) {
  const resumo = resumoDoLog(textoLog);
  const verificacao = [rodada.testes && `Testes: ${rodada.testes}`, rodada.build && `Build: ${rodada.build}`]
    .filter(Boolean)
    .join(' | ');
  return (
    <section className={estilos.carta} aria-label={m.carta.oQueFoi}>
      <p className={estilos.cartaRotulo}>{m.carta.oQueFoi}</p>
      <p className={estilos.cartaResumo}>
        {resumo || rodada.commitResumo || m.carta.semCommit}
      </p>
      {rodada.commitResumo || rodada.diffEstatistica || verificacao ? (
        <p className={estilos.cartaRotulo}>{m.carta.detalhes}</p>
      ) : null}
      {resumo && rodada.commitResumo ? <p className={estilos.cartaTexto}>{rodada.commitResumo}</p> : null}
      {rodada.diffEstatistica ? <pre className={estilos.cartaDiff}>{rodada.diffEstatistica}</pre> : null}
      {verificacao ? <p className={estilos.cartaTexto}>{verificacao}</p> : null}
    </section>
  );
}
