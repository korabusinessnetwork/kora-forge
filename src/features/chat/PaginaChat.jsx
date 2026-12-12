import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { criarConversa, enviarMensagem, listarConversas, listarModelosChat, obterConversa, removerConversa } from '../../services/chat.js';
import { listarProjetos } from '../../services/projetos.js';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Selecao from '../../components/shared/Selecao/Selecao.jsx';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import Mensagem from './Mensagem.jsx';
import Compositor from './Compositor.jsx';
import estilos from './chat.module.css';

const m = mensagens.chat;
const e = mensagens.estados;
// Distância do fim (px) em que ainda consideramos que a pessoa está acompanhando a resposta.
const PERTO_DO_FIM = 96;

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
  // O histórico não é região viva (anunciaria cada pedaço do streaming). Só o fim da resposta é dito.
  const [anuncio, setAnuncio] = useState('');
  const cancelar = useRef(null);
  const historico = useRef(null);
  const acompanhando = useRef(true);

  const modelos = useQuery({ queryKey: ['chat', 'modelos'], queryFn: () => listarModelosChat() });
  const projetos = useQuery({ queryKey: ['projetos', 'chat'], queryFn: () => listarProjetos() });
  const conversas = useQuery({ queryKey: ['chat', 'conversas', projetoId], queryFn: () => listarConversas(projetoId || undefined) });
  const conversa = useQuery({ queryKey: ['chat', 'conversa', conversaId], queryFn: () => obterConversa(conversaId), enabled: Boolean(conversaId) });

  const lista = conversa.data?.mensagens ?? [];

  // Mantém o fim da conversa à vista enquanto a resposta chega, mas só se a pessoa já estava lá:
  // quem subiu para reler não é puxado de volta.
  useEffect(() => {
    const el = historico.current;
    if (el && acompanhando.current) el.scrollTop = el.scrollHeight;
  }, [lista.length, emAndamento]);

  async function enviar({ conteudo, imagens }) {
    setErroMotor(null);
    setAnuncio('');
    acompanhando.current = true;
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
      setAnuncio(m.respostaPronta);
    } catch (erro) {
      if (erro?.codigo === 'FORGE_IA_INDISPONIVEL') setErroMotor(m.motorDesligado);
      else if (erro?.name !== 'AbortError') setErroMotor(erro?.message ?? e.erroGenerico);
    } finally {
      cancelar.current = null;
      setEmAndamento(null);
      cliente.invalidateQueries({ queryKey: ['chat'] });
    }
  }

  const opcoesProjeto = [{ valor: '', rotulo: m.todosProjetos }, ...(projetos.data ?? []).map((p) => ({ valor: p.id, rotulo: p.nome }))];
  const opcoesModelo = (modelos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }));
  const motorDesligado = erroMotor === m.motorDesligado;

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-chat">
      <aside className={estilos.lateral}>
        <div className={estilos.lateralTopo}>
          <h1 id="titulo-chat" className={estilos.titulo}>{m.titulo}</h1>
          <Botao variante="secundario" onClick={() => setConversaId(null)}>
            <span className={estilos.botaoConteudo}><Icone nome="mais" tamanho={14} />{m.nova}</span>
          </Botao>
        </div>
        <Campo id="chat-projeto" rotulo={m.filtroProjeto} microtexto={m.microProjeto}>
          <Selecao
            id="chat-projeto"
            className={estilos.selecaoLateral}
            valor={projetoId}
            onChange={(valor) => { setProjetoId(valor); setConversaId(null); }}
            opcoes={opcoesProjeto}
            aria-describedby="chat-projeto-microtexto"
          />
        </Campo>

        {conversas.isPending ? <p role="status" className={estilos.estadoLista}>{e.carregando}</p> : null}
        {conversas.isError ? (
          <div role="alert" className={estilos.erroLista}>
            <p>{conversas.error?.message ?? e.erroGenerico}</p>
            <Botao variante="secundario" onClick={() => conversas.refetch()}>{e.tentarDeNovo}</Botao>
          </div>
        ) : null}
        {conversas.data?.length === 0 ? <p className={estilos.vazioLista}>{m.semConversas}</p> : null}
        {conversas.data?.length ? (
          <ul className={estilos.conversas}>
            {conversas.data.map((c) => (
              <li key={c.id} className={c.id === conversaId ? `${estilos.conversa} ${estilos.ativa}` : estilos.conversa}>
                <button
                  type="button"
                  className={estilos.itemConversa}
                  aria-current={c.id === conversaId ? 'true' : undefined}
                  onClick={() => setConversaId(c.id)}
                >
                  {c.titulo}
                </button>
                <button
                  type="button"
                  className={estilos.apagar}
                  aria-label={`${m.apagar} ${c.titulo}`}
                  onClick={async () => {
                    if (!window.confirm(m.confirmarApagar)) return;
                    await removerConversa(c.id);
                    if (c.id === conversaId) setConversaId(null);
                    cliente.invalidateQueries({ queryKey: ['chat'] });
                  }}
                >
                  <Icone nome="fechar" tamanho={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </aside>

      <div className={estilos.principal}>
        <div className={estilos.topo}>
          {/* O título só existe com conversa aberta; o espaço fica reservado para o topo não pular. */}
          {conversaId && conversa.data?.titulo
            ? <h2 className={estilos.tituloConversa}>{conversa.data.titulo}</h2>
            : <span className={estilos.tituloConversa} aria-hidden="true" />}
          {opcoesModelo.length ? (
            <div className={estilos.modelo} title={m.microModelo}>
              <label htmlFor="chat-modelo" className={estilos.rotuloModelo}>{m.modelo}</label>
              <Selecao
                id="chat-modelo"
                className={estilos.selecaoModelo}
                valor={modelo}
                onChange={setModelo}
                opcoes={opcoesModelo}
                aria-describedby="chat-modelo-microtexto"
              />
              {/* No topo compacto o microtexto fica para leitor de tela e dica ao passar o mouse. */}
              <span id="chat-modelo-microtexto" className="so-leitor">{m.microModelo}</span>
            </div>
          ) : null}
        </div>

        <div
          ref={historico}
          className={estilos.historico}
          onScroll={(ev) => {
            const el = ev.currentTarget;
            acompanhando.current = el.scrollHeight - el.scrollTop - el.clientHeight < PERTO_DO_FIM;
          }}
        >
          <div className={estilos.coluna}>
            {!conversaId && !emAndamento ? (
              <div className={estilos.vazio}>
                <span className={estilos.vazioIcone}><Icone nome="chat" tamanho={20} /></span>
                <h2 className={estilos.vazioTitulo}>{m.vazio}</h2>
                <p className={estilos.vazioTexto}>{m.vazioTexto}</p>
              </div>
            ) : null}
            {conversaId && conversa.isPending && !emAndamento ? <p role="status" className={estilos.estadoConversa}>{e.carregando}</p> : null}
            {conversa.isError ? (
              <div role="alert" className={estilos.erro}>
                <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
                <p className={estilos.erroTexto}>{conversa.error?.message ?? e.erroGenerico}</p>
                <Botao variante="secundario" onClick={() => conversa.refetch()}>{e.tentarDeNovo}</Botao>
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
              <div role="alert" className={motorDesligado ? `${estilos.erro} ${estilos.erroMotor}` : estilos.erro}>
                <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
                <p className={estilos.erroTexto}>{erroMotor}</p>
                {motorDesligado ? <Link to="/ia" className={estilos.erroLink}>{m.irParaIa}</Link> : null}
              </div>
            ) : null}
          </div>
        </div>
        <p className="so-leitor" role="status">{anuncio}</p>

        <div className={estilos.pe}>
          <Compositor enviando={Boolean(emAndamento)} onEnviar={enviar} onParar={() => cancelar.current?.abort()} />
        </div>
      </div>
    </section>
  );
}
