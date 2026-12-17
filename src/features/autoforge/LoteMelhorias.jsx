import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './loteMelhorias.module.css';

const m = mensagens.autoforge.lote;

// Executada ou excluída a melhoria sai do lote e vira histórico de produção; o lote só fica na
// tela enquanto tiver algo para decidir.
const PENDENTES = ['proposta', 'aprovada', 'executando', 'falhou'];
const PRODUZIDAS = ['revisao', 'concluida', 'descartada'];

export default function LoteMelhorias({
  lotes = [],
  onGerar,
  onAprovar,
  onDesaprovar,
  onDescartar,
  onExecutar,
  onExecutarSelecionadas,
  onTentarConsulta,
  erro,
  erroConsulta,
  consultando = false,
  carregando = false,
  ocupado = false,
  gerando = false,
  bloqueado = false,
  trabalhando = false,
}) {
  const visiveis = lotes.filter((lote) => (
    lote.propostas.some((proposta) => PENDENTES.includes(proposta.status))
    || ['gerando', 'falhou', 'interrompido'].includes(lote.status)
  ));
  const produzidas = lotes
    .flatMap((lote) => lote.propostas
      .filter((proposta) => PRODUZIDAS.includes(proposta.status))
      .map((proposta) => ({ lote, proposta })))
    .sort((a, b) => (b.proposta.atualizadoEm ?? '').localeCompare(a.proposta.atualizadoEm ?? ''));

  return (
    <section className={estilos.secao} aria-labelledby="titulo-lotes-autoforge">
      <header className={estilos.cabecalho}>
        <div>
          <h2 id="titulo-lotes-autoforge">{m.titulo}</h2>
          <p>{m.descricao}</p>
        </div>
        <Botao variante="secundario" onClick={onGerar} carregando={gerando} desabilitado={carregando || ocupado || bloqueado}>
          {gerando ? m.gerando : m.gerar}
        </Botao>
      </header>

      {erro ? <p role="alert" className={estilos.erro}>{erro}</p> : null}
      {erroConsulta ? (
        <div role="alert" className={estilos.erro}>
          <span>{erroConsulta}</span>
          <Botao variante="secundario" carregando={consultando} onClick={onTentarConsulta}>{mensagens.estados.tentarDeNovo}</Botao>
        </div>
      ) : null}
      {bloqueado ? <p className={estilos.aviso}>{m.avisos.bloqueado}</p> : null}
      {carregando ? <p role="status">{m.carregandoLista}</p> : null}
      {!carregando && !erroConsulta && lotes.length === 0 ? <p className={estilos.vazio}>{m.vazio}</p> : null}
      {!carregando && lotes.length > 0 && visiveis.length === 0 ? (
        <p className={estilos.vazio}>{m.semPendentes}</p>
      ) : null}
      {!carregando && visiveis.length > 0 ? (
        <ul className={estilos.listaLotes}>
          {visiveis.map((lote, indice) => {
            const pendentes = lote.propostas.filter((proposta) => PENDENTES.includes(proposta.status));
            const escolhidas = pendentes.filter((proposta) => proposta.status === 'aprovada');
            return (
              <li key={lote.id}>
                <details className={estilos.lote} open={indice === 0 || Boolean(lote.erro)}>
                  <summary>
                    <span>{new Date(lote.criadoEm).toLocaleString('pt-BR')}</span>
                    <strong className={`${estilos.status} ${estilos[lote.status]}`}>
                      {m.status[lote.status]}
                    </strong>
                  </summary>
                  {lote.erro ? <p role="alert" className={estilos.erro}>{lote.erro}</p> : null}
                  {lote.status === 'gerando' ? <p role="status">{m.gerando}</p> : null}
                  {pendentes.length === 0 && lote.status !== 'gerando' ? (
                    <p className={estilos.vazio}>{m.semPropostas}</p>
                  ) : null}
                  <ol className={estilos.listaPropostas}>
                    {pendentes.map((proposta) => {
                      const podeMarcar = ['proposta', 'aprovada'].includes(proposta.status);
                      const escolhida = proposta.status === 'aprovada';
                      const podeExecutar = escolhida;
                      const podeExcluir = ['proposta', 'aprovada', 'falhou'].includes(proposta.status);
                      return (
                        <li key={proposta.id} className={estilos.proposta}>
                          <div className={estilos.linha}>
                            <h3>{proposta.ordem}. {proposta.titulo}</h3>
                            <strong className={`${estilos.status} ${estilos[proposta.status]}`}>
                              {m.proposta[proposta.status]}
                            </strong>
                            <div className={estilos.acoes}>
                              {podeMarcar ? (
                                <label className={estilos.selecao}>
                                  <input
                                    type="checkbox"
                                    checked={escolhida}
                                    disabled={ocupado || lote.emExecucao}
                                    onChange={() => (escolhida ? onDesaprovar : onAprovar)(lote.id, proposta.id)}
                                    aria-label={m.acoes.escolherDe(proposta.titulo)}
                                  />
                                  {m.acoes.escolher}
                                </label>
                              ) : null}
                              {podeExecutar ? (
                                <Botao
                                  variante="secundario"
                                  onClick={() => onExecutar(lote.id, proposta.id)}
                                  desabilitado={ocupado || bloqueado || lote.emExecucao}
                                  aria-label={m.acoes.executarDe(proposta.titulo)}
                                >
                                  {m.acoes.executar}
                                </Botao>
                              ) : null}
                              {podeExcluir ? (
                                <Botao
                                  variante="destrutivo"
                                  onClick={() => onDescartar(lote.id, proposta.id)}
                                  desabilitado={ocupado || lote.emExecucao}
                                  aria-label={m.acoes.excluirDe(proposta.titulo)}
                                >
                                  {m.acoes.excluir}
                                </Botao>
                              ) : null}
                            </div>
                          </div>
                          <details className={estilos.detalhesProposta}>
                            <summary>{m.verDetalhes}</summary>
                            <p><strong>{m.campos.tipo}:</strong> {proposta.tipo}</p>
                            <p><strong>{m.campos.justificativa}:</strong> {proposta.justificativa}</p>
                            <div>
                              <strong>{m.campos.evidencias}:</strong>
                              <ul className={estilos.evidencias}>
                                {proposta.evidencias.map((evidencia) => (
                                  <li key={`${evidencia.caminho}-${evidencia.referencia}`}>
                                    <code>{evidencia.caminho}</code> · {evidencia.referencia} — {evidencia.motivo}
                                  </li>
                                ))}
                              </ul>
                            </div>
                            <p><strong>{m.campos.impacto}:</strong> {proposta.impactoEsperado}</p>
                            <p><strong>{m.campos.escopo}:</strong> {proposta.escopo}</p>
                            <div>
                              <strong>{m.campos.criterios}:</strong>
                              <ul className={estilos.criterios}>
                                {proposta.criteriosAceite.map((criterio) => <li key={criterio}>{criterio}</li>)}
                              </ul>
                            </div>
                            <p><strong>{m.campos.risco}:</strong> {proposta.risco}</p>
                          </details>
                          {proposta.erro ? (
                            <p role="alert" className={estilos.erro}>
                              <strong>{m.campos.erro}:</strong> {proposta.erro}
                            </p>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                  {lote.status === 'revisao' ? (
                    <div className={estilos.sequencia}>
                      <Botao
                        onClick={() => onExecutarSelecionadas(lote.id)}
                        carregando={lote.emExecucao}
                        desabilitado={ocupado || gerando || trabalhando || lote.emExecucao || escolhidas.length === 0}
                        aria-label={m.acoes.rodarEscolhidas(escolhidas.length)}
                      >
                        {m.acoes.rodarEscolhidas(escolhidas.length)}
                      </Botao>
                      <p className={estilos.aviso}>
                        {lote.emExecucao ? m.avisos.rodandoSequencia : m.avisos.escolha}
                      </p>
                    </div>
                  ) : null}
                </details>
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className={estilos.aviso}>{m.avisos.aprovacaoSeparada}</p>

      <section className={estilos.producao} aria-labelledby="titulo-producao-autoforge">
        <header className={estilos.cabecalho}>
          <div>
            <h2 id="titulo-producao-autoforge">{m.producao.titulo}</h2>
            <p>{m.producao.descricao}</p>
          </div>
        </header>
        {!carregando && !erroConsulta && produzidas.length === 0 ? <p className={estilos.vazio}>{m.producao.vazio}</p> : null}
        {produzidas.length > 0 ? (
          <ul className={estilos.listaProducao}>
            {produzidas.map(({ lote, proposta }) => (
              <li key={proposta.id} className={estilos.itemProducao}>
                <div className={estilos.linha}>
                  <strong>{proposta.titulo}</strong>
                  <strong className={`${estilos.status} ${estilos[proposta.status]}`}>
                    {m.proposta[proposta.status]}
                  </strong>
                </div>
                <p>
                  {proposta.tipo} · {new Date(proposta.atualizadoEm).toLocaleString('pt-BR')}
                </p>
                {proposta.status === 'revisao' ? <p>{m.avisos.aguardandoMerge}</p> : null}
                {proposta.erro ? <p role="alert" className={estilos.erro}>{proposta.erro}</p> : null}
                <span className={estilos.origem}>Lote de {new Date(lote.criadoEm).toLocaleDateString('pt-BR')}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </section>
  );
}
