import { Link, useLocation } from 'react-router-dom';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaNaoEncontrada.module.css';

const m = mensagens.naoEncontrada;

// Rota coringa. Endereço desconhecido nunca vira tela em branco: diz o que aconteceu, mostra o
// endereço pedido e oferece a saída, dentro da casca, com o menu à mão.
export default function PaginaNaoEncontrada() {
  const { pathname } = useLocation();
  return (
    <section className={estilos.pagina} aria-labelledby="titulo-nao-encontrada">
      <span className={estilos.selo} aria-hidden="true"><Icone nome="busca" tamanho={20} /></span>
      <h1 id="titulo-nao-encontrada" className={estilos.titulo}>{m.titulo}</h1>
      <p className={estilos.texto}>{m.texto}</p>
      <dl className={estilos.endereco}>
        <dt>{m.endereco}</dt>
        <dd><code>{pathname}</code></dd>
      </dl>
      <Link to="/" className={estilos.acao}>
        <Icone nome="voltar" tamanho={16} />
        <span>{m.voltar}</span>
      </Link>
    </section>
  );
}
