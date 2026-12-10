import { mensagens } from '../../mensagens.js';
import estilos from './escritorio.module.css';

const m = mensagens.autoforge;

function minutosDesde(instante) {
  const desde = new Date(instante).getTime();
  if (!Number.isFinite(desde)) return 0;
  return Math.max(1, Math.round((Date.now() - desde) / 60_000));
}

// Cena do escritório: os bonequinhos andam enquanto há rodada trabalhando. É decorativa (aria-hidden);
// a legenda embaixo é o texto que conta o estado de verdade.
export default function Escritorio({ rodada = null }) {
  const trabalhando = Boolean(rodada);
  return (
    <section className={estilos.escritorio} aria-label={m.escritorio.titulo}>
      <div className={`${estilos.sala} ${trabalhando ? estilos.ativo : ''}`} aria-hidden="true">
        <span className={estilos.placa}>{m.escritorio.placa}</span>
        <span className={estilos.relogio} />
        <span className={`${estilos.boneco} ${estilos.bonecoA}`} />
        <span className={`${estilos.boneco} ${estilos.bonecoB}`} />
        <span className={`${estilos.boneco} ${estilos.bonecoC}`} />
        <span className={estilos.mesa} />
        <span className={estilos.monitor} />
        <span className={estilos.caixa} />
        <span className={estilos.planta} />
        <span className={estilos.chao} />
      </div>
      <p className={estilos.legenda} role="status">
        {trabalhando
          ? m.escritorio.ocupado(rodada.id, minutosDesde(rodada.criadoEm))
          : m.escritorio.vazio}
      </p>
    </section>
  );
}
