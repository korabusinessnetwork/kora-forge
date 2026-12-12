import estilos from './Icone.module.css';

// Atom. Ícones desenhados para o Forge: grade 24, traço 1.75, pontas e junções arredondadas.
// Um conjunto só, num traço só, para a ferramenta inteira falar a mesma língua visual.
const TRACOS = {
  projetos: ['M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'],
  chat: ['M4.5 6.5a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.5l-4.5 3.5v-3.5a2 2 0 0 1-2-2z', 'M8.5 9.5h7', 'M8.5 12.5h4.5'],
  ia: ['M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9z', 'M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z'],
  autoforge: ['M4 19.5h16', 'M6.5 19.5v-2.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2.5', 'M8 15v-3.5h8V15', 'M10 11.5L13.5 4l4 2-3.5 5.5'],
  eficiencia: ['M4.5 16.5a7.5 7.5 0 1 1 15 0', 'M12 16.5l3.5-5', 'M4.5 19.5h15'],
  config: ['M4.5 7h9', 'M17.5 7h2', 'M4.5 12h3', 'M11.5 12h8', 'M4.5 17h9', 'M17.5 17h2', 'M15.5 5v4', 'M9.5 10v4', 'M15.5 15v4'],
  ideia: ['M9 17.5h6', 'M10 20.5h4', 'M12 3.5a5.5 5.5 0 0 0-3.2 10c.7.5 1.2 1.3 1.2 2.2v1.8h4v-1.8c0-.9.5-1.7 1.2-2.2A5.5 5.5 0 0 0 12 3.5z'],
  voltar: ['M14.5 6.5L9 12l5.5 5.5'],
  seta: ['M9.5 6.5L15 12l-5.5 5.5'],
  mais: ['M12 5.5v13', 'M5.5 12h13'],
  fechar: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  busca: ['M10.5 4.5a6 6 0 1 1 0 12 6 6 0 0 1 0-12z', 'M15 15l4.5 4.5'],
  alerta: ['M12 4l8.5 15h-17z', 'M12 10v4', 'M12 16.8v.2'],
  info: ['M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z', 'M12 11v5', 'M12 8v.2'],
  ok: ['M5.5 12.5l4 4 9-9'],
  copiar: ['M9 9h9.5v10.5H9z', 'M15 9V5.5H5.5V15H9'],
  pasta: ['M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'],
  externo: ['M13.5 5.5h5v5', 'M18.5 5.5L11 13', 'M16.5 14v4.5h-11v-11H10'],
  parar: ['M7 7h10v10H7z'],
  play: ['M8 5.5v13l10-6.5z'],
};

export const NOMES_DE_ICONE = Object.keys(TRACOS);

export default function Icone({ nome, tamanho = 16, className, rotulo }) {
  const tracos = TRACOS[nome];
  if (!tracos) return null;
  const classes = [estilos.icone, className].filter(Boolean).join(' ');
  return (
    <svg
      className={classes}
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      role={rotulo ? 'img' : undefined}
      aria-label={rotulo}
      aria-hidden={rotulo ? undefined : 'true'}
      focusable="false"
    >
      {tracos.map((d) => <path key={d} d={d} />)}
    </svg>
  );
}
