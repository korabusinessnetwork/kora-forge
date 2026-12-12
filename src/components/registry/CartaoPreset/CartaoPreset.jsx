import { Link } from 'react-router-dom';
import Selo from '../../shared/Selo/Selo.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './CartaoPreset.module.css';

// Molecule. O menu na tela inicial: nome, categoria, o que gera, quantas etapas. Link ou botão.
// A categoria vem como selo ao lado do nome, nunca como rótulo em caixa alta acima dele.
// Como link o nome é heading (h3, abaixo do h2 da seção); dentro de <button> só cabe conteúdo
// de frase, então ali ele fica num span.
export default function CartaoPreset({ preset, to, onEscolher }) {
  const m = mensagens.preset;
  const Titulo = to ? 'h3' : 'span';
  const conteudo = (
    <>
      <span className={estilos.topo}>
        <Titulo className={estilos.nome}>{preset.nome}</Titulo>
        <Selo estado={preset.categoria}>{m.categoria[preset.categoria] ?? preset.categoria}</Selo>
      </span>
      <span className={estilos.descricao}>{preset.descricao}</span>
      <span className={estilos.rodape}>
        <span>{preset.etapas.length} {m.etapasSufixo}</span>
        <span aria-hidden="true">·</span>
        <span className={estilos.versao}>v{preset.versao}</span>
      </span>
    </>
  );
  if (to) return <Link to={to} className={estilos.cartao}>{conteudo}</Link>;
  return (
    <button type="button" className={estilos.cartao} onClick={() => onEscolher?.(preset)}>
      {conteudo}
    </button>
  );
}
