import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.relatorio;

// Chamadas de API por provedor, com falhas por tipo. Usada na página IA e na Eficiência.
export default function TabelaProvedores({ porProvedor }) {
  return (
    <table className={estilos.tabela}>
      <thead>
        <tr><th>{m.provedor}</th><th>{m.colChamadas}</th><th>{m.colFalhas}</th><th>{m.colTempo}</th><th>{m.colTipos}</th></tr>
      </thead>
      <tbody>
        {porProvedor.map((p) => (
          <tr key={p.provedor}>
            <td>{p.provedor}</td>
            <td>{p.chamadas}</td>
            <td>{p.falhas}</td>
            <td>{p.tempoMedio === null ? '–' : `${p.tempoMedio}s`}</td>
            <td>{Object.entries(p.tiposFalha).map(([t, n]) => `${t} ${n}`).join(', ') || '–'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
