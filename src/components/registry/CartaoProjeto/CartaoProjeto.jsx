import { Link } from 'react-router-dom';
import Selo from '../../shared/Selo/Selo.jsx';
import Icone from '../../shared/Icone/Icone.jsx';
import { formatarData } from '../../../utils/formatarData.js';
import { mensagens } from '../../../mensagens.js';
import estilos from './CartaoProjeto.module.css';

export const ESTADO_SELO_POR_STATUS = {
  rascunho: 'rascunho',
  pronto_para_materializar: 'pronto',
  materializado: 'materializado',
  arquivado: 'arquivado',
};

// Molecule. Nome, preset, status, caminho, última alteração. Abre o projeto.
// O nome é heading (h2 abaixo do h1 da tela) para quem navega por títulos achar cada projeto;
// a hierarquia visual segue a de leitura: nome e selo, depois menu e etapa, por fim pasta e data.
export default function CartaoProjeto({ projeto }) {
  const m = mensagens.registry;
  const etapa = mensagens.etapas[projeto.etapaAtual] ?? projeto.etapaAtual ?? '';
  return (
    <Link to={`/projetos/${projeto.id}`} className={estilos.cartao}>
      <span className={estilos.topo}>
        <h2 className={estilos.nome}>{projeto.nome}</h2>
        <Selo estado={ESTADO_SELO_POR_STATUS[projeto.status]} />
      </span>
      <span className={estilos.meta}>
        <span>{projeto.presetNome}</span>
        <span className={estilos.separador} aria-hidden="true">·</span>
        <span>{m.etapa}: {etapa}</span>
      </span>
      <span className={estilos.rodape}>
        <span className={estilos.pasta}>
          <Icone nome="pasta" tamanho={14} className={estilos.icone} />
          {projeto.caminhoDisco
            ? <code className={estilos.caminho}>{projeto.caminhoDisco}</code>
            : <span>{m.semCaminho}</span>}
        </span>
        <span className={estilos.data}>
          {m.ultimaAlteracao} <time dateTime={projeto.atualizadoEm}>{formatarData(projeto.atualizadoEm)}</time>
        </span>
      </span>
    </Link>
  );
}
