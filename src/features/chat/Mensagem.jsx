import { mensagens } from '../../mensagens.js';
import { dividirBlocos } from './blocos.js';
import BlocoCodigo from './BlocoCodigo.jsx';
import estilos from './chat.module.css';

const m = mensagens.chat;

// Uma mensagem. Texto vindo do modelo é sempre renderizado como texto (React escapa), nunca HTML.
// A pergunta vai em bolha à direita; a resposta corre sem bolha, na largura de leitura.
export default function Mensagem({ mensagem, digitando = false }) {
  const usuario = mensagem.papel === 'user';
  return (
    <div className={usuario ? estilos.msgUsuario : estilos.msgIa}>
      {mensagem.imagens?.length ? (
        <div className={usuario ? `${estilos.imagens} ${estilos.imagensUsuario}` : estilos.imagens}>
          {mensagem.imagens.map((src) => <img key={src.slice(-32)} src={src} alt="" className={estilos.imagem} />)}
        </div>
      ) : null}
      {mensagem.raciocinio ? (
        <details className={estilos.raciocinio}>
          <summary className={estilos.raciocinioTitulo}>{m.raciocinio}</summary>
          <p className={estilos.raciocinioTexto}>{mensagem.raciocinio}</p>
        </details>
      ) : null}
      {mensagem.conteudo || (digitando && !usuario) ? (
        <div className={usuario ? estilos.bolha : estilos.resposta}>
          {usuario
            ? mensagem.conteudo
            : dividirBlocos(mensagem.conteudo).map((b, i) => (b.tipo === 'codigo'
              ? <BlocoCodigo key={i} lingua={b.lingua} conteudo={b.conteudo} />
              : <p key={i} className={estilos.texto}>{b.conteudo}</p>))}
          {digitando ? <span className={estilos.cursor} aria-hidden="true" /> : null}
        </div>
      ) : null}
      {mensagem.erro ? <p role="alert" className={estilos.erroMensagem}>{mensagem.erro}</p> : null}
      {!usuario && mensagem.modelo && !digitando ? <span className={estilos.modeloUsado}>{mensagem.modelo}</span> : null}
    </div>
  );
}
