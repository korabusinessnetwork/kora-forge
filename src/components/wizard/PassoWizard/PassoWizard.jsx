import Botao from '../../shared/Botao/Botao.jsx';
import Icone from '../../shared/Icone/Icone.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './PassoWizard.module.css';

// Organism. Casca de uma etapa: progresso, título, microtexto, campos, avisos, navegação e pular.
// A região de avisos existe desde já; o motor de regras (bloco 5) a preenche.
export default function PassoWizard({
  titulo, microtexto, indice, total, avisos = [], podePular, salvando, erro,
  onVoltar, onAvancar, onPular, onTentarDeNovo, avancarDesabilitado = false, rotuloAvancar, children,
}) {
  const m = mensagens.wizard;
  const ultima = indice === total - 1;
  // A largura da barra é dado em tempo de execução: entra como custom property e o CSS lê.
  const progresso = total > 0 ? `${Math.round(((indice + 1) / total) * 100)}%` : '0%';
  return (
    <section className={estilos.passo} aria-labelledby="titulo-etapa">
      <header className={estilos.cabecalho}>
        {/* Única exceção de rótulo acima do título: carrega progresso, e progresso sempre vem
            com número (regra 10). A barra é reforço visual; o texto é a informação. */}
        <div className={estilos.progresso}>
          <span className={estilos.barra} style={{ '--progresso': progresso }} aria-hidden="true" />
          <p className={estilos.contador}>{m.etapaXdeY(indice + 1, total)}</p>
        </div>
        <h1 id="titulo-etapa" className={estilos.titulo}>{titulo}</h1>
        <p className={estilos.microtexto}>{microtexto}</p>
      </header>

      {avisos.length > 0 ? (
        <div className={estilos.avisos} role="region" aria-label={m.avisos}>
          {avisos}
        </div>
      ) : null}

      <div className={estilos.campos}>{children}</div>

      {erro ? (
        <div role="alert" className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p className={estilos.erroTexto}>{erro}</p>
          <Botao variante="secundario" onClick={onTentarDeNovo}>{mensagens.estados.tentarDeNovo}</Botao>
        </div>
      ) : null}

      <footer className={estilos.rodape}>
        <div className={estilos.acoes}>
          <div className={estilos.esquerda}>
            {onVoltar ? <Botao variante="secundario" onClick={onVoltar} desabilitado={salvando}>{m.voltar}</Botao> : null}
            {podePular ? <Botao variante="fantasma" onClick={onPular} desabilitado={salvando}>{m.pular}</Botao> : null}
          </div>
          <Botao onClick={onAvancar} carregando={salvando} desabilitado={avancarDesabilitado}>{ultima ? m.concluir : (rotuloAvancar ?? m.avancar)}</Botao>
        </div>
        <p className={estilos.nota}>{m.notaSalvamento}</p>
      </footer>
    </section>
  );
}
