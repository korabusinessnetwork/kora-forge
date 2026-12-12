import { useEffect, useRef, useState } from 'react';
import Botao from '../../shared/Botao/Botao.jsx';
import Campo from '../../shared/Campo/Campo.jsx';
import Selo from '../../shared/Selo/Selo.jsx';
import Icone from '../../shared/Icone/Icone.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './PainelLog.module.css';

const m = mensagens.log;
const SELO_POR_ESTADO = { sucesso: 'materializado', falha: 'invalida', timeout: 'invalida', cancelado: 'arquivado', pulado: 'arquivado', rodando: 'pronto', pendente: 'rascunho' };
const ICONE_POR_ESTADO = { sucesso: 'ok', falha: 'alerta', timeout: 'alerta', cancelado: 'parar', pulado: 'seta', rodando: 'play' };

// Teto do que é renderizado. Um `npm install` escreve milhares de linhas, e prender tudo no DOM
// deixa a tela travada justamente enquanto ela mais precisa responder. O corte é dito em letras,
// nunca silencioso.
export const TETO_DE_LINHAS = 500;

// A sequência de escape do terminal **não** é limpa aqui. Ela sai no runner, em `limparAnsi`, no
// único ponto onde pedaço de stream vira linha, e por isso painel e banco recebem exatamente o
// mesmo texto (R-13). Limpar de novo na renderização daria duas implementações da mesma regra, que
// é justamente como as duas linhas de trabalho divergiram. Se um dia o painel for renderizar cor,
// a mudança é preservar no runner e interpretar aqui, nunca limpar nos dois lugares.

// Perto o bastante do fim para o autoscroll continuar valendo. Sem folga, um pixel de arredondamento
// travaria a rolagem sozinho.
const FOLGA_DO_FIM = 24;

// Organism. Log ao vivo de **um** run: stdout e stderr diferenciados, autoscroll com trava e
// parar. Não abre WebSocket nem chama API: recebe os eventos já validados e devolve callbacks
// (regra 1 de docs/06). Linha vinda do processo é dado, nunca instrução (P-05), então é sempre
// renderizada como texto.
export default function PainelLog({
  comando = null,
  eventos = [],
  descartados = 0,
  estado = 'ocioso',
  onParar = null,
  onReconectar = null,
}) {
  const areaRef = useRef(null);
  const [seguindo, setSeguindo] = useState(true);
  const [termoFiltro, setTermoFiltro] = useState('');

  const linhas = eventos.filter((evento) => evento.tipo === 'linha');
  const fim = eventos.find((evento) => evento.tipo === 'fim') ?? null;

  const linhasFiltradas = termoFiltro.trim()
    ? linhas.filter((l) => l.linha.toLowerCase().includes(termoFiltro.toLowerCase()))
    : linhas;

  const cortadas = Math.max(0, linhasFiltradas.length - TETO_DE_LINHAS);
  const visiveis = cortadas > 0 ? linhasFiltradas.slice(-TETO_DE_LINHAS) : linhasFiltradas;

  // Autoscroll com trava: acompanha o fim enquanto a pessoa está no fim. Se ela subiu para ler,
  // a rolagem para de puxar a tela e a ação de voltar aparece.
  useEffect(() => {
    const area = areaRef.current;
    if (!area || !seguindo) return;
    area.scrollTop = area.scrollHeight;
  }, [visiveis.length, seguindo, fim]);

  function aoRolar(evento) {
    const area = evento.currentTarget;
    const noFim = area.scrollHeight - area.scrollTop - area.clientHeight <= FOLGA_DO_FIM;
    setSeguindo(noFim);
  }

  function voltarParaOFim() {
    const area = areaRef.current;
    if (area) area.scrollTop = area.scrollHeight;
    setSeguindo(true);
  }

  const rodando = comando?.estado === 'rodando';
  const conectando = estado === 'conectando';
  const comErro = estado === 'erro';
  const semSaida = !conectando && !comErro && linhas.length === 0;
  const semResultadosFiltro = !conectando && !comErro && linhas.length > 0 && visiveis.length === 0;

  return (
    <section className={estilos.painel} aria-labelledby="titulo-log">
      <header className={estilos.cabecalho}>
        <div className={estilos.linhaTitulo}>
          <h3 id="titulo-log" className={estilos.titulo}>{m.titulo}</h3>
          {/* Estado do comando em foco por selo + ícone: rodando, ok, falhou, sem ler o log. */}
          {comando ? (
            <span className={[estilos.estadoComando, estilos[comando.estado]].filter(Boolean).join(' ')}>
              {ICONE_POR_ESTADO[comando.estado] ? <Icone nome={ICONE_POR_ESTADO[comando.estado]} tamanho={14} /> : null}
              <Selo estado={SELO_POR_ESTADO[comando.estado] ?? 'rascunho'}>{mensagens.materializacao.comandoEstado[comando.estado] ?? comando.estado}</Selo>
            </span>
          ) : null}
          <p className={estilos.contagem}>{termoFiltro ? `${visiveis.length} de ${linhas.length} ${linhas.length === 1 ? 'linha' : 'linhas'}` : m.linhas(linhas.length)}</p>
        </div>
        {comando ? <p className={estilos.comando}>{m.de(`${comando.cmd} ${comando.args.join(' ')}`)}</p> : null}
        {/* A regra 6 do design system exige o parar dentro do log ao vivo, e a fila também o tem.
            O nome aqui carrega o comando, para os dois não virarem dois botões iguais na tela
            nem duas leituras idênticas no leitor de tela. */}
        {rodando && onParar ? (
          <div className={estilos.parar}>
            <Botao variante="secundario" onClick={() => onParar(comando.runId)}>{m.parar(`${comando.cmd} ${comando.args.join(' ')}`)}</Botao>
          </div>
        ) : null}
      </header>

      {!comando ? (
        <div className={estilos.estadoVazio}>
          <p>{m.semComando}</p>
          <p className={estilos.microtexto}>{m.semComandoTexto}</p>
        </div>
      ) : (
        <>
          {conectando ? <p role="status" className={estilos.microtexto}>{m.conectando}</p> : null}

          {comErro ? (
            <div role="alert" className={estilos.erro}>
              <p className={estilos.erroTexto}><Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />{m.erro}</p>
              {onReconectar ? <Botao variante="secundario" onClick={onReconectar}>{m.reconectar}</Botao> : null}
            </div>
          ) : null}

          {semSaida ? (
            <div className={estilos.estadoVazio}>
              <p>{m.vazio}</p>
              <p className={estilos.microtexto}>{m.vazioTexto}</p>
            </div>
          ) : null}

          {linhas.length > 0 ? (
            <div className={estilos.blocoFiltro}>
              <Campo
                id="filtro-log"
                rotulo={m.filtro.rotulo}
                microtexto={m.filtro.micro}
                placeholder={m.filtro.placeholder}
                value={termoFiltro}
                onChange={(e) => setTermoFiltro(e.target.value)}
              />
            </div>
          ) : null}

          {semResultadosFiltro ? (
            <div className={estilos.estadoVazio}>
              <p>{m.filtro.vazio}</p>
              <Botao variante="secundario" onClick={() => setTermoFiltro('')}>{m.filtro.limpar}</Botao>
            </div>
          ) : (
            <>
              {cortadas > 0 ? <p className={estilos.microtexto}>{m.cortado(TETO_DE_LINHAS)}</p> : null}

              <div
                ref={areaRef}
                className={estilos.area}
                onScroll={aoRolar}
                role="log"
                aria-live="polite"
                aria-label={comando ? m.de(`${comando.cmd} ${comando.args.join(' ')}`) : m.titulo}
                tabIndex={0}
              >
                {visiveis.map((evento, indice) => (
                  <p
                    // A chave leva o índice porque duas linhas idênticas no mesmo instante são
                    // normais em log, e o índice é estável: a lista só cresce no fim.
                    key={`${evento.ts}-${indice}`}
                    className={estilos.linha}
                    data-stream={evento.stream}
                  >
                    <span className={estilos.rotuloStream}>{m.stream[evento.stream]}</span>
                    <span className={estilos.texto}>{evento.linha}</span>
                  </p>
                ))}
                {fim && !termoFiltro ? <p className={estilos.fim} data-stream="fim">{m.fim(mensagens.materializacao.comandoEstado[fim.estado] ?? fim.estado)}</p> : null}
              </div>

              {!seguindo && !termoFiltro ? (
                <div className={estilos.trava}>
                  <p className={estilos.microtexto}>{m.travado}</p>
                  <Botao variante="secundario" onClick={voltarParaOFim}>{m.seguirOFim}</Botao>
                </div>
              ) : null}
            </>
          )}

          {descartados > 0 ? <p role="status" className={estilos.microtexto}>{m.descartados(descartados)}</p> : null}
        </>
      )}
    </section>
  );
}
