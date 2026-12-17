import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { criarConversa, enviarMensagem, listarPaginaConversas, listarModelosChat, mensagemDeFalhaDoChat, obterConversa, removerConversa } from '../../services/chat.js';
import { listarProjetosPorCursor, obterProjeto } from '../../services/projetos.js';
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
  const [buscaTitulo, setBuscaTitulo] = useState('');
  const [conversaId, setConversaId] = useState(null);
  const [modelo, setModelo] = useState('auto');
  const [emAndamento, setEmAndamento] = useState(null);
  const [erroMotor, setErroMotor] = useState(null);
  const [interrompida, setInterrompida] = useState(null);
  // O histórico não é região viva (anunciaria cada pedaço do streaming). Só o fim da resposta é dito.
  const [anuncio, setAnuncio] = useState('');
  const cancelar = useRef(null);
  const historico = useRef(null);
  const acompanhando = useRef(true);

  const modelos = useQuery({ queryKey: ['chat', 'modelos'], queryFn: () => listarModelosChat() });
  const projetos = useInfiniteQuery({
    queryKey: ['projetos', 'chat'],
    queryFn: ({ pageParam }) => listarProjetosPorCursor(pageParam),
    initialPageParam: undefined,
    getNextPageParam: (pagina) => pagina.proximoCursor ?? undefined,
  });
  const listaProjetos = [...new Map((projetos.data?.pages ?? []).flatMap((pagina) => pagina.projetos).map((p) => [p.id, p])).values()];
  // Projeto vindo da URL que não está nas páginas carregadas: busca só o nome dele, para o seletor
  // nunca mostrar o id cru. Enquanto carrega (ou se falhar) fica um rótulo humano.
  const projetoForaDaLista = Boolean(projetoId) && !listaProjetos.some((p) => p.id === projetoId);
  const projetoSelecionado = useQuery({
    queryKey: ['projeto', projetoId],
    queryFn: () => obterProjeto(projetoId),
    enabled: projetoForaDaLista && !projetos.isPending,
  });
  const busca = buscaTitulo.trim();
  const conversas = useInfiniteQuery({
    queryKey: ['chat', 'conversas', projetoId, busca],
    queryFn: ({ pageParam }) => listarPaginaConversas(projetoId || undefined, pageParam, busca || undefined),
    initialPageParam: undefined,
    getNextPageParam: (pagina) => pagina.proximoCursor ?? undefined,
  });
  const conversa = useInfiniteQuery({
    queryKey: ['chat', 'conversa', conversaId],
    queryFn: ({ pageParam }) => obterConversa(conversaId, pageParam),
    enabled: Boolean(conversaId),
    initialPageParam: undefined,
    getNextPageParam: (pagina) => pagina.proximoCursor ?? undefined,
  });

  const paginas = conversa.data?.pages ?? [];
  const lista = [...new Map([...paginas].reverse().flatMap((pagina) => pagina.mensagens).map((msg) => [msg.id, msg])).values()];
  const listaConversas = [...new Map((conversas.data?.pages ?? []).flatMap((pagina) => pagina.conversas).map((item) => [item.id, item])).values()];
  const conversaAtual = paginas[0];
  const respostaSalva = interrompida && lista.some((msg, i) => msg.papel === 'assistant' && msg.erro && msg.conteudo === interrompida.resposta.conteudo && lista.slice(0, i).some((anterior) => anterior.id === interrompida.pergunta.id));

  useEffect(() => () => cancelar.current?.abort(), []);

  // Mantém o fim da conversa à vista enquanto a resposta chega, mas só se a pessoa já estava lá:
  // quem subiu para reler não é puxado de volta.
  useEffect(() => {
    const el = historico.current;
    if (el && acompanhando.current) el.scrollTop = el.scrollHeight;
  }, [lista.length, emAndamento]);

  async function enviar({ conteudo, imagens }, tentativa = null) {
    setErroMotor(null);
    setInterrompida(null);
    setAnuncio('');
    acompanhando.current = true;
    let id = conversaId;
    let parcial = null;
    try {
      if (!id) {
        const nova = await criarConversa({ titulo: (conteudo || 'Imagem').slice(0, 60), modelo, projetoId: projetoId || null });
        id = nova.id;
        setConversaId(id);
      }
      const controle = new AbortController();
      cancelar.current = controle;
      const mensagemId = tentativa?.mensagemId ?? crypto.randomUUID();
      const modeloEnvio = tentativa?.modelo ?? modelo;
      parcial = { conversaId: id, mensagemId, modelo: modeloEnvio, pergunta: { id: mensagemId, papel: 'user', conteudo, imagens }, resposta: { papel: 'assistant', conteudo: '', raciocinio: '' } };
      let terminou = false;
      let falhou = false;
      setEmAndamento(parcial);
      await enviarMensagem(id, { conteudo, modelo: modeloEnvio, imagens, mensagemId }, (ev) => {
        if (ev.delta) parcial.resposta.conteudo += ev.delta;
        if (ev.raciocinio) parcial.resposta.raciocinio += ev.raciocinio;
        if (ev.erro) { parcial.resposta.erro = ev.erro; falhou = true; }
        if (ev.fim) terminou = true;
        setEmAndamento((atual) => {
          if (!atual) return atual;
          return { ...atual, resposta: { ...parcial.resposta } };
        });
      }, { sinal: controle.signal });
      if (terminou) setAnuncio(m.respostaPronta);
      else if (falhou) setInterrompida({ ...parcial, resposta: { ...parcial.resposta } });
      else throw new Error('A conexão terminou antes da resposta. Tente novamente.');
    } catch (erro) {
      if (erro?.codigo === 'FORGE_IA_INDISPONIVEL') setErroMotor(m.motorDesligado);
      else {
        const aviso = erro?.name === 'AbortError' ? 'Resposta cancelada. Você pode tentar novamente.' : mensagemDeFalhaDoChat(erro, e.erroGenerico);
        setErroMotor(aviso);
        if (parcial) setInterrompida({ ...parcial, resposta: { ...parcial.resposta, erro: aviso } });
      }
    } finally {
      cancelar.current = null;
      setEmAndamento(null);
      cliente.invalidateQueries({ queryKey: ['chat'] });
    }
  }

  const opcoesProjeto = [
    { valor: '', rotulo: m.todosProjetos },
    ...(projetoForaDaLista ? [{ valor: projetoId, rotulo: projetoSelecionado.data?.projeto?.nome ?? m.projetoSelecionado }] : []),
    ...listaProjetos.map((p) => ({ valor: p.id, rotulo: p.nome })),
  ];
  const opcoesModelo = (modelos.data ?? []).map((x) => ({ valor: x.id, rotulo: x.nome }));
  const motorDesligado = erroMotor === m.motorDesligado;
  // Quando a falha já aparece como alerta na própria resposta interrompida, o aviso geral repetiria o
  // mesmo texto e o leitor de tela anunciaria duas vezes. Ele só aparece se trouxer algo novo.
  const interrompidaVisivel = Boolean(interrompida) && interrompida.conversaId === conversaId;
  const errosNaConversa = new Set([
    ...lista.map((msg) => msg.erro),
    interrompidaVisivel && !respostaSalva ? interrompida.resposta.erro : null,
  ].filter(Boolean));
  const mostrarErroGeral = Boolean(erroMotor) && (motorDesligado || !errosNaConversa.has(erroMotor));

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-chat">
      <aside className={estilos.lateral}>
        <div className={estilos.lateralTopo}>
          <h1 id="titulo-chat" className={estilos.titulo}>{m.titulo}</h1>
          <Botao variante="secundario" desabilitado={Boolean(emAndamento)} onClick={() => { setConversaId(null); setInterrompida(null); }}>
            <span className={estilos.botaoConteudo}><Icone nome="mais" tamanho={14} />{m.nova}</span>
          </Botao>
        </div>
        <Campo id="chat-projeto" rotulo={m.filtroProjeto} microtexto={m.microProjeto}>
          <Selecao
            id="chat-projeto"
            className={estilos.selecaoLateral}
            valor={projetoId}
            disabled={Boolean(emAndamento)}
            onChange={(valor) => { setProjetoId(valor); setConversaId(null); setInterrompida(null); }}
            opcoes={opcoesProjeto}
            aria-describedby="chat-projeto-microtexto"
          />
        </Campo>
        {projetos.isPending ? <p role="status" className={estilos.estadoLista}>{m.carregandoProjetos}</p> : null}
        {projetos.data && listaProjetos.length === 0 ? <p className={estilos.estadoLista}>{m.semProjetos}</p> : null}
        {projetos.hasNextPage ? (
          <Botao variante="secundario" desabilitado={projetos.isFetchingNextPage} onClick={() => projetos.fetchNextPage()}>
            {m.carregarMaisProjetos}
          </Botao>
        ) : null}
        {projetos.isFetchNextPageError ? (
          <div role="alert" className={estilos.erroLista}>
            <p>{projetos.error?.message ?? e.erroGenerico}</p>
            <Botao variante="secundario" onClick={() => projetos.fetchNextPage()}>{e.tentarDeNovo}</Botao>
          </div>
        ) : null}
        {projetos.isError && !projetos.data ? (
          <div role="alert" className={estilos.erroLista}>
            <p>{projetos.error?.message ?? e.erroGenerico}</p>
            <Botao variante="secundario" onClick={() => projetos.refetch()}>{e.tentarDeNovo}</Botao>
          </div>
        ) : null}

        <Campo id="chat-busca-titulo" rotulo={m.buscaTitulo} microtexto={m.microBuscaTitulo}>
          <input
            id="chat-busca-titulo"
            className={estilos.buscaTitulo}
            type="search"
            value={buscaTitulo}
            onChange={(evento) => setBuscaTitulo(evento.target.value)}
            placeholder={m.placeholderBuscaTitulo}
            aria-describedby="chat-busca-titulo-microtexto"
          />
        </Campo>

        {conversas.isPending ? <p role="status" className={estilos.estadoLista}>{e.carregando}</p> : null}
        {conversas.isError ? (
          <div role="alert" className={estilos.erroLista}>
            <p>{conversas.error?.message ?? e.erroGenerico}</p>
            <Botao variante="secundario" onClick={() => conversas.refetch()}>{e.tentarDeNovo}</Botao>
          </div>
        ) : null}
        {conversas.data && listaConversas.length === 0 ? <p className={estilos.vazioLista}>{busca ? m.semResultadoBusca : m.semConversas}</p> : null}
        {listaConversas.length ? (
          <ul className={estilos.conversas}>
            {listaConversas.map((c) => (
              <li key={c.id} className={c.id === conversaId ? `${estilos.conversa} ${estilos.ativa}` : estilos.conversa}>
                <button
                  type="button"
                  className={estilos.itemConversa}
                  aria-current={c.id === conversaId ? 'true' : undefined}
                  disabled={Boolean(emAndamento)}
                  onClick={() => { setConversaId(c.id); setInterrompida(null); }}
                >
                  {c.titulo}
                </button>
                <button
                  type="button"
                  className={estilos.apagar}
                  disabled={Boolean(emAndamento)}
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
        {conversas.hasNextPage ? <Botao variante="secundario" desabilitado={conversas.isFetchingNextPage} onClick={() => conversas.fetchNextPage()}>Carregar mais conversas</Botao> : null}
      </aside>

      <div className={estilos.principal}>
        <div className={estilos.topo}>
          {/* O título só existe com conversa aberta; o espaço fica reservado para o topo não pular. */}
          {conversaId && conversaAtual?.titulo
            ? <h2 className={estilos.tituloConversa}>{conversaAtual.titulo}</h2>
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
            {conversaAtual?.historicoForaDoContexto ? <p className={estilos.estadoConversa}>Na próxima resposta, apenas as 30 mensagens mais recentes serão enviadas ao modelo; mensagens e imagens anteriores ficam fora do contexto.</p> : null}
            {conversa.hasNextPage ? <Botao variante="secundario" desabilitado={conversa.isFetchingNextPage} onClick={() => { acompanhando.current = false; conversa.fetchNextPage(); }}>Carregar mensagens anteriores</Botao> : null}
            {lista.map((msg, indice) => {
              const perguntaAnterior = msg.papel === 'assistant' && msg.erro ? lista[indice - 1] : null;
              const podeTentarNovamente = perguntaAnterior?.papel === 'user'
                && (!interrompida || interrompida.pergunta.id !== perguntaAnterior.id);
              return (
                <Fragment key={msg.id}>
                  <Mensagem mensagem={msg} />
                  {podeTentarNovamente ? (
                    <Botao
                      variante="secundario"
                      desabilitado={Boolean(emAndamento)}
                      onClick={() => enviar(perguntaAnterior, {
                        mensagemId: perguntaAnterior.id,
                        modelo: perguntaAnterior.modelo ?? modelo,
                      })}
                    >
                      Tentar resposta novamente
                    </Botao>
                  ) : null}
                </Fragment>
              );
            })}
            {emAndamento ? (
              <>
                {!lista.some((msg) => msg.id === emAndamento.pergunta.id) ? <Mensagem mensagem={emAndamento.pergunta} /> : null}
                <Mensagem mensagem={emAndamento.resposta} digitando />
              </>
            ) : null}
            {interrompidaVisivel ? (
              <>
                {!lista.some((msg) => msg.id === interrompida.pergunta.id) ? <Mensagem mensagem={interrompida.pergunta} /> : null}
                {!respostaSalva ? <Mensagem mensagem={interrompida.resposta} /> : null}
                <Botao variante="secundario" onClick={() => enviar(interrompida.pergunta, interrompida)}>Tentar resposta novamente</Botao>
              </>
            ) : null}
            {mostrarErroGeral ? (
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
