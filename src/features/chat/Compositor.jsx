import { useRef, useState } from 'react';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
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
  const anexosReservados = useRef(0);
  const temConteudo = Boolean(texto.trim() || imagens.length);

  async function anexar(arquivos) {
    const lista = [...arquivos].filter((a) => a.type?.startsWith('image/'));
    const vagas = Math.max(0, MAX_IMAGENS - imagens.length - anexosReservados.current);
    const aceitos = lista.slice(0, vagas);
    const novas = [];
    if (aceitos.length < lista.length) setAviso(m.limiteImagens);
    anexosReservados.current += aceitos.length;
    try {
      for (const a of aceitos) {
        try {
          novas.push(await reduzirImagem(a));
        } catch (erro) {
          setAviso(erro?.message ?? m.erroImagem);
        }
      }
      if (novas.length) setImagens((atual) => [...atual, ...novas]);
    } finally {
      anexosReservados.current -= aceitos.length;
    }
  }

  function enviar() {
    if (enviando || !temConteudo) return;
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
              <img src={src} alt="" className={estilos.miniaturaImagem} />
              <button
                type="button"
                className={estilos.removerMiniatura}
                aria-label={m.removerImagem}
                onClick={() => setImagens(imagens.filter((_, j) => j !== i))}
              >
                <Icone nome="fechar" tamanho={12} />
              </button>
            </div>
          ))}
        </div>
      ) : null}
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
      <div className={estilos.acoesCompositor}>
        <button type="button" className={estilos.anexar} aria-label={m.anexar} title={m.anexar} onClick={() => entrada.current?.click()}>
          <Icone nome="mais" tamanho={18} />
        </button>
        <input ref={entrada} type="file" accept="image/*" multiple hidden onChange={(e) => { anexar(e.target.files); e.target.value = ''; }} />
        {aviso ? <p className={estilos.avisoCompositor} role="status">{aviso}</p> : null}
        {enviando ? (
          <Botao variante="secundario" className={estilos.botaoPe} onClick={onParar}>
            <span className={estilos.botaoConteudo}><Icone nome="parar" tamanho={14} />{m.parar}</span>
          </Botao>
        ) : (
          <Botao className={estilos.botaoPe} onClick={enviar} desabilitado={!temConteudo}>{m.enviar}</Botao>
        )}
      </div>
    </div>
  );
}
