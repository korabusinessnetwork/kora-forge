import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.relatorio;

// Chamadas de API por provedor, com falhas por tipo. Usada na página IA e na Eficiência.
// A moldura rola na horizontal sozinha, para a tabela não estourar a página em tela estreita.
export default function TabelaProvedores({ porProvedor }) {
  return (
    <div className={estilos.tabelaMoldura}>
      <table className={estilos.tabela}>
        <thead>
          <tr>
            <th scope="col">{m.provedor}</th>
            <th scope="col" className={estilos.numero}>{m.colChamadas}</th>
            <th scope="col" className={estilos.numero}>{m.colFalhas}</th>
            <th scope="col" className={estilos.numero}>{m.colTempo}</th>
            <th scope="col">{m.colTipos}</th>
          </tr>
        </thead>
        <tbody>
          {porProvedor.map((p) => (
            <tr key={p.provedor}>
              <td className={estilos.celulaProvedor}>{p.provedor}</td>
              <td className={estilos.numero}>{p.chamadas}</td>
              <td className={p.falhas ? `${estilos.numero} ${estilos.numeroFalha}` : estilos.numero}>{p.falhas}</td>
              <td className={estilos.numero}>{p.tempoMedio === null ? '–' : `${p.tempoMedio}s`}</td>
              <td className={estilos.celulaTipos}>{Object.entries(p.tiposFalha).map(([t, n]) => `${t} ${n}`).join(', ') || '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
