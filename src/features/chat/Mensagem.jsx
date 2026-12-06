import { useState } from 'react';
import { mensagens } from '../../mensagens.js';
import { dividirBlocos } from './blocos.js';
import estilos from './chat.module.css';

const m = mensagens.chat;

function BlocoCodigo({ lingua, conteudo }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className={estilos.codigo}>
      <div className={estilos.codigoBarra}>
        <span>{lingua || 'código'}</span>
        <button
          type="button"
          className={estilos.linkBotao}
          onClick={() => {
            navigator.clipboard?.writeText(conteudo);
            setCopiado(true);
            setTimeout(() => setCopiado(false), 1400);
          }}
        >
          {copiado ? m.copiado : m.copiar}
        </button>
      </div>
      <pre><code>{conteudo}</code></pre>
    </div>
  );
}

// Uma mensagem. Texto vindo do modelo é sempre renderizado como texto (React escapa), nunca HTML.
export default function Mensagem({ mensagem, digitando = false }) {
  const usuario = mensagem.papel === 'user';
  return (
    <div className={usuario ? estilos.msgUsuario : estilos.msgIa}>
      {mensagem.imagens?.length ? (
        <div className={estilos.imagens}>
          {mensagem.imagens.map((src) => <img key={src.slice(-32)} src={src} alt="" className={estilos.imagem} />)}
        </div>
      ) : null}
      {mensagem.raciocinio ? (
        <details className={estilos.raciocinio}>
          <summary>{m.raciocinio}</summary>
          <p>{mensagem.raciocinio}</p>
        </details>
      ) : null}
      {mensagem.conteudo ? (
        <div className={usuario ? estilos.bolha : estilos.resposta}>
          {usuario
            ? mensagem.conteudo
            : dividirBlocos(mensagem.conteudo).map((b, i) => (b.tipo === 'codigo'
              ? <BlocoCodigo key={i} lingua={b.lingua} conteudo={b.conteudo} />
              : <p key={i} className={estilos.texto}>{b.conteudo}</p>))}
          {digitando ? <span className={estilos.cursor} aria-hidden="true" /> : null}
        </div>
      ) : null}
      {mensagem.erro ? <p role="alert" className={estilos.erro}>{mensagem.erro}</p> : null}
      {!usuario && mensagem.modelo && !digitando ? <span className={estilos.meta}>{mensagem.modelo}</span> : null}
    </div>
  );
}
