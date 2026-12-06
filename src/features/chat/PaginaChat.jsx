import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { criarConversa, enviarMensagem, listarConversas, listarModelosChat, obterConversa, removerConversa } from '../../services/chat.js';
import { listarProjetos } from '../../services/projetos.js';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Selecao from '../../components/shared/Selecao/Selecao.jsx';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import Mensagem from './Mensagem.jsx';
import Compositor from './Compositor.jsx';
import estilos from './chat.module.css';

const m = mensagens.chat;

// Chat da fusão com o IA Grátis (ADR-013): conversas separadas por projeto do Registry, resposta em
// streaming vinda do servidor (que fala com o motor), imagens e escolha do modelo por área.
export default function PaginaChat() {
  const cliente = useQueryClient();
  const [parametros] = useSearchParams();
  const [projetoId, setProjetoId] = useState(parametros.get('projeto') ?? '');
  const [conversaId, setConversaId] = useState(null);
  const [modelo, setModelo] = useState('auto');
  const [emAndamento, setEmAndamento] = useState(null);
  const [erroMotor, setErroMotor] = useState(null);
  const cancelar = useRef(null);

  const modelos = useQuery({ queryKey: ['chat', 'modelos'], queryFn: () => listarModelosChat() });
  const projetos = useQuery({ queryKey: ['projetos', 'chat'], queryFn: () => listarProjetos() });
  const conversas = useQuery({ queryKey: ['chat', 'conversas', projetoId], queryFn: () => listarConversas(projetoId || undefined) });
  const conversa = useQuery({ queryKey: ['chat', 'conversa', conversaId], queryFn: () => obterConversa(conversaId), enabled: Boolean(conversaId) });

  async function enviar({ conteudo, imagens }) {
    setErroMotor(null);
    let id = conversaId;
    try {
      if (!id) {
        const nova = await criarConversa({ titulo: (conteudo || 'Imagem').slice(0, 60), modelo, projetoId: projetoId || null });
        id = nova.id;
        setConversaId(id);
      }
      const controle = new AbortController();
      cancelar.current = controle;
      setEmAndamento({ pergunta: { papel: 'user', conteudo, imagens }, resposta: { papel: 'assistant', conteudo: '', raciocinio: '' } });
      await enviarMensagem(id, { conteudo, modelo, imagens }, (ev) => {
        setEmAndamento((atual) => {
          if (!atual) return atual;
          const r = { ...atual.resposta };
          if (ev.delta) r.conteudo += ev.delta;
          if (ev.raciocinio) r.raciocinio += ev.raciocinio;
          if (ev.erro) r.erro = ev.erro;
          return { ...atual, resposta: r };
        });
      }, { sinal: controle.signal });
    } catch (erro) {
      if (erro?.codigo === 'FORGE_IA_INDISPONIVEL') setErroMotor(m.motorDesligado);
      else if (erro?.name !== 'AbortError') setErroMotor(erro?.message ?? mensagens.estados.erroGenerico);
    } finally {
      cancelar.current = null;
      setEmAndamento(null);
      cliente.invalidateQueries({ queryKey: ['chat'] });
    }
  }

  const lista = conversa.data?.mensagens ?? [];
  const opcoesProjeto = [{ valor: '', rotulo: m.todosProjetos }, ...(projetos.data ?? []).map((p) => ({ valor: p.id, rotulo: p.nome }))];
  const opcoesModelo = (modelos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }));

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-chat">
      <aside className={estilos.lateral}>
        <h1 id="titulo-chat" className={estilos.titulo}>{m.titulo}</h1>
        <Botao variante="secundario" onClick={() => setConversaId(null)}>{m.nova}</Botao>
        <Campo id="chat-projeto" rotulo={m.filtroProjeto} microtexto={m.microProjeto}>
          <select id="chat-projeto" className={estilos.selecao} value={projetoId} onChange={(e) => { setProjetoId(e.target.value); setConversaId(null); }}>
            {opcoesProjeto.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
        </Campo>
        <ul className={estilos.conversas}>
          {(conversas.data ?? []).map((c) => (
            <li key={c.id} className={c.id === conversaId ? estilos.ativa : undefined}>
              <button type="button" className={estilos.itemConversa} onClick={() => setConversaId(c.id)}>{c.titulo}</button>
              <button
                type="button"
                className={estilos.linkBotao}
                aria-label={`${m.apagar} ${c.titulo}`}
                onClick={async () => {
                  if (!window.confirm(m.confirmarApagar)) return;
                  await removerConversa(c.id);
                  if (c.id === conversaId) setConversaId(null);
                  cliente.invalidateQueries({ queryKey: ['chat'] });
                }}
              >
                ✕
              </button>
            </li>
          ))}
          {conversas.data?.length === 0 ? <li className={estilos.meta}>{m.semConversas}</li> : null}
        </ul>
      </aside>

      <div className={estilos.principal}>
        {opcoesModelo.length ? (
          <div className={estilos.topo}>
            <Campo id="chat-modelo" rotulo={m.modelo} microtexto={m.microModelo}>
              <Selecao id="chat-modelo" valor={modelo} onChange={setModelo} opcoes={opcoesModelo} />
            </Campo>
          </div>
        ) : null}

        <div className={estilos.mensagens} aria-live="polite">
          {!conversaId && !emAndamento ? (
            <div className={estilos.vazio}>
              <h2>{m.vazio}</h2>
              <p className={estilos.meta}>{m.vazioTexto}</p>
            </div>
          ) : null}
          {lista.map((msg) => <Mensagem key={msg.id} mensagem={msg} />)}
          {emAndamento ? (
            <>
              <Mensagem mensagem={emAndamento.pergunta} />
              <Mensagem mensagem={emAndamento.resposta} digitando />
            </>
          ) : null}
          {erroMotor ? (
            <div role="alert" className={estilos.aviso}>
              <p>{erroMotor}</p>
              {erroMotor === m.motorDesligado ? <Link to="/ia">{m.irParaIa}</Link> : null}
            </div>
          ) : null}
        </div>

        <Compositor enviando={Boolean(emAndamento)} onEnviar={enviar} onParar={() => cancelar.current?.abort()} />
      </div>
    </section>
  );
}
