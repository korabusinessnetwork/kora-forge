import { useRef, useState } from 'react';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import { reduzirImagem } from './imagens.js';
import estilos from './chat.module.css';

const m = mensagens.chat;
const MAX_IMAGENS = 6;

// Caixa de mensagem: texto, imagens (botão, colar ou arrastar), enviar e parar.
export default function Compositor({ enviando, onEnviar, onParar }) {
  const [texto, setTexto] = useState('');
  const [imagens, setImagens] = useState([]);
  const [aviso, setAviso] = useState(null);
  const entrada = useRef(null);

  async function anexar(arquivos) {
    const lista = [...arquivos].filter((a) => a.type?.startsWith('image/'));
    const novas = [];
    for (const a of lista) {
      if (imagens.length + novas.length >= MAX_IMAGENS) {
        setAviso(m.limiteImagens);
        break;
      }
      novas.push(await reduzirImagem(a));
    }
    if (novas.length) setImagens((atual) => [...atual, ...novas]);
  }

  function enviar() {
    if (enviando || (!texto.trim() && !imagens.length)) return;
    onEnviar({ conteudo: texto.trim(), imagens });
    setTexto('');
    setImagens([]);
    setAviso(null);
  }

  return (
    <div
      className={estilos.compositor}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        anexar(e.dataTransfer.files);
      }}
    >
      {imagens.length ? (
        <div className={estilos.miniaturas}>
          {imagens.map((src, i) => (
            <div key={src.slice(-32) + i} className={estilos.miniatura}>
              <img src={src} alt="" />
              <button type="button" aria-label={m.removerImagem} onClick={() => setImagens(imagens.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>
      ) : null}
      <div className={estilos.linhaCompositor}>
        <button type="button" className={estilos.anexar} aria-label={m.anexar} title={m.anexar} onClick={() => entrada.current?.click()}>🖼</button>
        <input ref={entrada} type="file" accept="image/*" multiple hidden onChange={(e) => { anexar(e.target.files); e.target.value = ''; }} />
        <textarea
          className={estilos.caixa}
          rows={1}
          placeholder={m.placeholder}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onPaste={(e) => {
            const arquivos = [...(e.clipboardData?.files ?? [])];
            if (arquivos.some((a) => a.type.startsWith('image/'))) {
              e.preventDefault();
              anexar(arquivos);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              enviar();
            }
          }}
        />
        {enviando
          ? <Botao variante="secundario" onClick={onParar}>{m.parar}</Botao>
          : <Botao onClick={enviar} desabilitado={!texto.trim() && !imagens.length}>{m.enviar}</Botao>}
      </div>
      {aviso ? <p className={estilos.meta} role="status">{aviso}</p> : null}
    </div>
  );
}
