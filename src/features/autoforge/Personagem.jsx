import estilos from './escritorio.module.css';

// Boneco cartoon de uma estação do escritório. Quem está trabalhando se mexe no lugar.
export default function Personagem({ estado }) {
  return (
    <svg
      className={`${estilos.personagem} ${estado === 'trabalhando' ? estilos.emTrabalho : ''}`}
      viewBox="0 0 24 40"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse className={estilos.sombra} cx="12" cy="38.4" rx="6.4" ry="1.6" />
      <g className={estilos.pernaEsquerda}>
        <rect className={`${estilos.calca} ${estilos.traco}`} x="8" y="23.4" width="3.6" height="10.6" rx="1.8" />
        <rect className={`${estilos.sapato} ${estilos.traco}`} x="6.6" y="33.6" width="6.2" height="4.4" rx="2.2" />
      </g>
      <g className={estilos.pernaDireita}>
        <rect className={`${estilos.calca} ${estilos.traco}`} x="12.4" y="23.4" width="3.6" height="10.6" rx="1.8" />
        <rect className={`${estilos.sapato} ${estilos.traco}`} x="11.2" y="33.6" width="6.2" height="4.4" rx="2.2" />
      </g>
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="7.2" y="12.4" width="9.6" height="11.6" rx="3.4" />
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="4.5" y="13.4" width="3.2" height="8.6" rx="1.6" transform="rotate(-8 6.1 17.7)" />
      <rect className={`${estilos.blusa} ${estilos.traco}`} x="16.3" y="13.4" width="3.2" height="8.6" rx="1.6" transform="rotate(8 17.9 17.7)" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="5.5" y="21.4" width="3.2" height="3.4" rx="1.7" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="15.3" y="21.4" width="3.2" height="3.4" rx="1.7" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="8.8" y="10.6" width="6.4" height="3" rx="1.5" />
      <rect className={`${estilos.pele} ${estilos.traco}`} x="6.2" y="0.6" width="11.6" height="11.2" rx="5.6" />
      <rect className={`${estilos.cabelo} ${estilos.traco}`} x="6" y="0.4" width="12" height="6" rx="5" />
      <circle className={estilos.olho} cx="9.6" cy="8.2" r="1" />
      <circle className={estilos.olho} cx="14.4" cy="8.2" r="1" />
      <path className={estilos.boca} d="M10.2 9.8c1 1 2.6 1 3.6 0" />
    </svg>
  );
}
