import { mensagens } from '../../mensagens.js';
import estilos from './escritorio.module.css';
import estilosPagina from './autoforge.module.css';

const m = mensagens.autoforge;

// `git diff --stat` termina com "10 files changed, +191 -6": é essa linha que o dono quer ver,
// não as doze linhas de arquivo por arquivo. Sem essa linha, mostra o texto como veio.
export function resumirDiff(estatistica = '') {
  const ultima = estatistica.trim().split('\n').pop();
  return /\d+ files? changed/.test(ultima) ? ultima.trim() : estatistica;
}

// A carta da caixa de correio: primeiro o que mudou em palavras simples, depois o detalhe técnico.
export default function Carta({ rodada, resumo = '' }) {
  const verificacao = [rodada.testes && `Testes: ${rodada.testes}`, rodada.build && `Build: ${rodada.build}`]
    .filter(Boolean)
    .join(' | ');
  return (
    <section className={estilos.carta} aria-label={m.carta.oQueFoi}>
      <h3 className={estilos.cartaRotulo}>{m.carta.oQueFoi}</h3>
      <p className={estilos.cartaResumo}>
        {resumo || rodada.commitResumo || m.carta.semCommit}
      </p>
      {rodada.branch || rodada.commitResumo || rodada.diffEstatistica || verificacao ? (
        <details className={estilosPagina.cartaDetalhes}>
          <summary>{m.carta.detalhes}</summary>
          {rodada.branch ? <p className={estilos.cartaTexto}>{m.rotulos.branch}: <code>{rodada.branch}</code></p> : null}
          {resumo && rodada.commitResumo ? <p className={estilos.cartaTexto}>{rodada.commitResumo}</p> : null}
          {rodada.diffEstatistica ? <pre className={estilos.cartaDiff}>{resumirDiff(rodada.diffEstatistica)}</pre> : null}
          {verificacao ? <p className={estilos.cartaTexto}>{verificacao}</p> : null}
        </details>
      ) : null}
    </section>
  );
}
