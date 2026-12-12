import estilos from './Indicador.module.css';

// Uma célula da faixa de métricas: rótulo pequeno, valor e detalhe. Quem chama monta a faixa; a
// célula não tem caixa própria, para a faixa ler como um painel só e não como cartões repetidos.
// `progresso` é a fração do teto: a barra fina vira aviso a partir de 70% e perigo em 100%.
// A largura da barra é dado de execução, então entra como custom property e o CSS a lê.
export default function Indicador({ rotulo, valor, detalhe, heroi = false, progresso = null }) {
  const fracao = typeof progresso === 'number' && Number.isFinite(progresso) ? Math.max(0, Math.min(progresso, 1)) : null;
  const tom = fracao === null ? null : fracao >= 1 ? estilos.perigo : fracao >= 0.7 ? estilos.aviso : estilos.normal;
  const percentual = fracao === null ? 0 : Math.round(fracao * 100);
  return (
    <div className={[estilos.celula, heroi ? estilos.heroi : null].filter(Boolean).join(' ')}>
      <p className={estilos.rotulo}>{rotulo}</p>
      <p className={estilos.valor}>{valor}</p>
      {fracao !== null ? (
        <div
          className={estilos.medidor}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentual}
          aria-label={rotulo}
        >
          <span className={[estilos.preenchimento, tom].join(' ')} style={{ '--largura': `${percentual}%` }} />
        </div>
      ) : null}
      {detalhe ? <p className={estilos.detalhe}>{detalhe}</p> : null}
    </div>
  );
}
