import { useEffect, useRef, useState } from 'react';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './chat.module.css';

const m = mensagens.chat;
const TEMPO_DO_AVISO = 1400;

// Bloco de código da resposta: barra com a linguagem e o botão de copiar. O rótulo só diz
// "Copiado" depois que a área de transferência confirmou; se ela recusar, diz que falhou.
export default function BlocoCodigo({ lingua, conteudo }) {
  const [estado, setEstado] = useState('ocioso');
  const temporizador = useRef(null);
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
      clearTimeout(temporizador.current);
    };
  }, []);

  async function copiar() {
    let resultado = 'copiado';
    try {
      if (!navigator.clipboard?.writeText) throw new Error('sem área de transferência');
      await navigator.clipboard.writeText(conteudo);
    } catch {
      resultado = 'falhou';
    }
    // A cópia é assíncrona: se o bloco sumiu no meio, não há rótulo para atualizar nem para voltar.
    if (!montado.current) return;
    setEstado(resultado);
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => setEstado('ocioso'), TEMPO_DO_AVISO);
  }

  const rotulo = estado === 'copiado' ? m.copiado : estado === 'falhou' ? m.copiaFalhou : m.copiar;
  const icone = estado === 'copiado' ? 'ok' : estado === 'falhou' ? 'alerta' : 'copiar';
  const classeBotao = [estilos.copiar, estado === 'falhou' ? estilos.copiarFalhou : null].filter(Boolean).join(' ');

  return (
    <div className={estilos.codigo}>
      <div className={estilos.codigoBarra}>
        <span className={estilos.codigoLingua}>{lingua || m.linguaPadrao}</span>
        <button type="button" className={classeBotao} onClick={copiar}>
          <Icone nome={icone} tamanho={14} />
          <span>{rotulo}</span>
        </button>
        <span className="so-leitor" role="status">{estado === 'ocioso' ? '' : rotulo}</span>
      </div>
      <pre className={estilos.codigoCorpo}><code>{conteudo}</code></pre>
    </div>
  );
}
