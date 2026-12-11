import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './loteMelhorias.module.css';

const m = mensagens.autoforge.lote;

export default function LoteMelhorias({
  lotes = [],
  onGerar,
  onAprovar,
  onDescartar,
  onExecutar,
  erro,
  carregando = false,
  ocupado = false,
  gerando = false,
  bloqueado = false,
}) {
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
      {bloqueado ? <p className={estilos.aviso}>{m.avisos.bloqueado}</p> : null}
      {carregando ? <p role="status">{m.carregandoLista}</p> : null}
      {!carregando && lotes.length === 0 ? <p className={estilos.vazio}>{m.vazio}</p> : null}
      {!carregando && lotes.length > 0 ? (
        <ul className={estilos.listaLotes}>
          {lotes.map((lote, indice) => (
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
                {lote.propostas.length === 0 && lote.status !== 'gerando' ? (
                  <p className={estilos.vazio}>{m.semPropostas}</p>
                ) : null}
                <ol className={estilos.listaPropostas}>
                  {lote.propostas.map((proposta) => {
                    const podeDecidir = proposta.status === 'proposta';
                    const podeExecutar = proposta.status === 'aprovada';
                    return (
                      <li key={proposta.id} className={estilos.proposta}>
                        <div className={estilos.linha}>
                          <h3>{proposta.ordem}. {proposta.titulo}</h3>
                          <strong className={`${estilos.status} ${estilos[proposta.status]}`}>
                            {m.proposta[proposta.status]}
                          </strong>
                          <div className={estilos.acoes}>
                            {podeDecidir ? (
                              <>
                                <Botao
                                  onClick={() => onAprovar(lote.id, proposta.id)}
                                  desabilitado={ocupado}
                                  aria-label={m.acoes.aprovarDe(proposta.titulo)}
                                >
                                  {m.acoes.aprovar}
                                </Botao>
                                <Botao
                                  variante="destrutivo"
                                  onClick={() => onDescartar(lote.id, proposta.id)}
                                  desabilitado={ocupado}
                                  aria-label={m.acoes.descartarDe(proposta.titulo)}
                                >
                                  {m.acoes.descartar}
                                </Botao>
                              </>
                            ) : null}
                            {podeExecutar ? (
                              <Botao
                                onClick={() => onExecutar(lote.id, proposta.id)}
                                desabilitado={ocupado || bloqueado}
                                aria-label={m.acoes.executarDe(proposta.titulo)}
                              >
                                {m.acoes.executar}
                              </Botao>
                            ) : null}
                            {proposta.status === 'falhou' ? (
                              <Botao
                                variante="destrutivo"
                                onClick={() => onDescartar(lote.id, proposta.id)}
                                desabilitado={ocupado}
                                aria-label={m.acoes.descartarDe(proposta.titulo)}
                              >
                                {m.acoes.descartar}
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
                        {proposta.status === 'revisao' ? (
                          <p role="status" className={estilos.aviso}>{m.avisos.aguardandoMerge}</p>
                        ) : null}
                      </li>
                    );
                  })}
                </ol>
              </details>
            </li>
          ))}
        </ul>
      ) : null}
      <p className={estilos.aviso}>{m.avisos.aprovacaoSeparada}</p>
    </section>
  );
}
