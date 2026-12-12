import Botao from '../../shared/Botao/Botao.jsx';
import Selo from '../../shared/Selo/Selo.jsx';
import Chave from '../../shared/Chave/Chave.jsx';
import Icone from '../../shared/Icone/Icone.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './PainelMaterializacao.module.css';

const m = mensagens.materializacao;
const SELO_POR_ESTADO = { sucesso: 'materializado', falha: 'invalida', timeout: 'invalida', cancelado: 'arquivado', pulado: 'arquivado', rodando: 'pronto', pendente: 'rascunho' };
// O ícone repete o estado pela forma, para quem não lê a cor do selo.
const ICONE_POR_ESTADO = { sucesso: 'ok', falha: 'alerta', timeout: 'alerta', cancelado: 'parar', pulado: 'seta', rodando: 'play' };
const ICONE_DA_MATERIALIZACAO = { escrevendo: 'play', rodando: 'play', parado_em_falha: 'alerta', concluida: 'ok', abortada: 'parar' };
const AINDA_NAO_TERMINOU = ['pendente', 'rodando'];

// Organism. O que está acontecendo agora: arquivos escritos, comandos em fila, e as três saídas
// quando algo falha (RN-05.5). O log linha a linha vive ao lado, no PainelLog.
//
// Comando que já tem `runId` é selecionável e troca o log exibido. Comando ainda pendente não é:
// não existe execução para mostrar, e um botão que não faz nada é pior que botão nenhum.
export default function PainelMaterializacao({ materializacao, onDecidir, onParar, decidindo, onSelecionar = null, selecionado = null }) {
  const paradoEmFalha = materializacao.estado === 'parado_em_falha';
  const total = materializacao.comandos.length;
  const feitos = materializacao.comandos.filter((comando) => !AINDA_NAO_TERMINOU.includes(comando.estado)).length;
  // Progresso sempre com número (regra 10): a barra é reforço, o "x/y" é a informação.
  const progresso = total > 0 ? `${Math.round((feitos / total) * 100)}%` : '0%';
  return (
    <section className={estilos.painel} data-estado={materializacao.estado} aria-labelledby="titulo-materializacao">
      <header className={estilos.cabecalho}>
        <h3 id="titulo-materializacao" className={estilos.titulo}>{m.titulo}</h3>
        <p role="status" className={estilos.estado}>
          <Icone nome={ICONE_DA_MATERIALIZACAO[materializacao.estado] ?? 'info'} tamanho={16} className={estilos.estadoIcone} />
          <span>{m.estado[materializacao.estado]}</span>
        </p>
      </header>

      {total > 0 ? (
        <div className={estilos.progresso}>
          <span
            className={estilos.barra}
            style={{ '--progresso': progresso }}
            role="progressbar"
            aria-labelledby="titulo-materializacao"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={feitos}
          />
          <span className={estilos.contagem}>{feitos}/{total}</span>
        </div>
      ) : null}

      <p className={estilos.resumo}>{m.arquivos(materializacao.arquivos.criados, materializacao.arquivos.sobrescritos, materializacao.arquivos.pulados)}</p>
      <Chave valor={materializacao.raiz} rotulo={mensagens.plano.raiz} />

      <ul className={estilos.comandos}>
        {materializacao.comandos.map((comando) => (
          <li key={comando.id} className={[estilos.comando, estilos[comando.estado]].filter(Boolean).join(' ')} aria-current={selecionado === comando.runId ? 'true' : undefined}>
            <span className={estilos.marca}>
              {ICONE_POR_ESTADO[comando.estado] ? <Icone nome={ICONE_POR_ESTADO[comando.estado]} tamanho={14} /> : null}
            </span>
            {onSelecionar && comando.runId ? (
              <button
                type="button"
                className={[estilos.mono, estilos.selecionavel, selecionado === comando.runId ? estilos.ativo : null].filter(Boolean).join(' ')}
                onClick={() => onSelecionar(comando.runId)}
                aria-label={m.verSaida(comando.id)}
              >
                {comando.cmd} {comando.args.join(' ')}
              </button>
            ) : (
              <code className={estilos.mono}>{comando.cmd} {comando.args.join(' ')}</code>
            )}
            <Selo estado={SELO_POR_ESTADO[comando.estado] ?? 'rascunho'}>{m.comandoEstado[comando.estado]}</Selo>
            {comando.exitCode !== null && comando.exitCode !== 0 ? <span className={estilos.codigo}>exit {comando.exitCode}</span> : null}
            {comando.estado === 'rodando' && comando.runId ? <Botao variante="fantasma" onClick={() => onParar(comando.runId)}>{m.parar}</Botao> : null}
            {comando.erro ? <span className={estilos.saida}>{comando.erro}</span> : null}
          </li>
        ))}
      </ul>

      {paradoEmFalha ? (
        <div role="alert" className={estilos.decisao}>
          <p className={estilos.decisaoTexto}>
            <Icone nome="alerta" tamanho={16} className={estilos.decisaoIcone} />
            <span>{m.estado.parado_em_falha}</span>
          </p>
          <div className={estilos.acoes}>
            <Botao variante="secundario" carregando={decidindo} onClick={() => onDecidir('repetir')}>{m.repetir}</Botao>
            <Botao variante="fantasma" carregando={decidindo} onClick={() => onDecidir('pular')}>{m.pular}</Botao>
            <Botao variante="destrutivo" carregando={decidindo} onClick={() => onDecidir('abortar')}>{m.abortar}</Botao>
          </div>
        </div>
      ) : null}
    </section>
  );
}
