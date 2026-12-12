import { useRef } from 'react';
import estilos from './AbasVisao.module.css';

// Abas acessíveis (padrão WAI-ARIA de tabs com ativação automática): setas trocam de aba, Home e
// End vão às pontas, e só a aba atual entra na ordem do Tab. O painel fica com quem chama, ligado
// pelos ids `aba-<id>` e `painel-<id>`.
export default function AbasVisao({ rotulo, visoes, atual, onTrocar }) {
  const refs = useRef({});

  function irPara(indice) {
    const total = visoes.length;
    const proxima = visoes[(indice + total) % total];
    onTrocar(proxima.id);
    refs.current[proxima.id]?.focus();
  }

  function aoTeclar(evento, indice) {
    const acoes = {
      ArrowRight: () => irPara(indice + 1),
      ArrowLeft: () => irPara(indice - 1),
      Home: () => irPara(0),
      End: () => irPara(visoes.length - 1),
    };
    const acao = acoes[evento.key];
    if (!acao) return;
    evento.preventDefault();
    acao();
  }

  return (
    <div className={estilos.abas} role="tablist" aria-label={rotulo}>
      {visoes.map((visao, indice) => {
        const selecionada = visao.id === atual;
        return (
          <button
            key={visao.id}
            ref={(elemento) => { refs.current[visao.id] = elemento; }}
            type="button"
            role="tab"
            id={`aba-${visao.id}`}
            aria-selected={selecionada}
            aria-controls={`painel-${visao.id}`}
            tabIndex={selecionada ? 0 : -1}
            className={`${estilos.aba} ${selecionada ? estilos.selecionada : ''}`}
            onClick={() => onTrocar(visao.id)}
            onKeyDown={(evento) => aoTeclar(evento, indice)}
          >
            {visao.rotulo}
          </button>
        );
      })}
    </div>
  );
}
