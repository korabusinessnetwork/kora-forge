import Selo from '../../shared/Selo/Selo.jsx';
import Icone from '../../shared/Icone/Icone.jsx';
import { formatarBytes } from '../../../utils/formatarBytes.js';
import { mensagens } from '../../../mensagens.js';
import estilos from './LinhaPlano.module.css';

const ESTADO_POR_ACAO = { criar: 'pronto', sobrescrever: 'invalida', pular: 'arquivado' };

// Molecule. Um arquivo do dry-run: caminho, ação, tamanho e de qual template ele veio.
// Conflito se marca pela linha inteira tingida e pelo ícone na frente, não por faixa lateral.
export default function LinhaPlano({ arquivo }) {
  const m = mensagens.plano;
  return (
    <li className={[estilos.linha, estilos[arquivo.acao]].join(' ')}>
      <span className={estilos.marca}>
        {arquivo.acao === 'sobrescrever' ? <Icone nome="alerta" tamanho={14} /> : null}
      </span>
      <code className={estilos.caminho}>{arquivo.caminho}</code>
      <Selo estado={ESTADO_POR_ACAO[arquivo.acao]}>{m.acao[arquivo.acao]}</Selo>
      <span className={estilos.tamanho}>
        {formatarBytes(arquivo.tamanho)}
        {arquivo.acao === 'sobrescrever' ? ` ${m.substitui(formatarBytes(arquivo.tamanhoAtual ?? 0))}` : ''}
      </span>
      <span className={estilos.template}>{arquivo.template}</span>
    </li>
  );
}
