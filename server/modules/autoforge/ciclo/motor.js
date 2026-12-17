import { ErroForge } from '../../../lib/erro.js';
import { controlesPendentes } from './controles.js';
import { validarSaidaIsolada } from './importacao.js';
import { MAX_TENTATIVAS } from './repositorio.js';
import { normalizarTitulo, sanearCodigo, sanearEtapa, sanearLogRef, sanearResumo } from './texto.js';

const MAX_REPETICOES_SEGUIDAS = 5;
const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

export const MOTIVOS = Object.freeze({
  parado: 'FORGE_CICLO_PARADO_PELO_DONO',
  semIdeias: 'FORGE_CICLO_SEM_IDEIAS',
  repetidas: 'FORGE_CICLO_IDEIAS_REPETIDAS',
  limpeza: 'FORGE_CICLO_LIMPEZA',
  interno: 'FORGE_INTERNAL',
});

// Código vindo do ambiente só é gravado se tiver o formato estável FORGE_*; o resto é interno.
function codigoDe(erro) {
  return sanearCodigo(typeof erro?.codigo === 'string' ? erro.codigo : erro?.code, MOTIVOS.interno);
}

// Orquestra o ciclo. Não conhece Windows, Git nem IA: tudo isso entra por portas (`ambiente`,
// `selecionarIdeia`), para que o laço seja determinístico e testável sem executar nada real.
//   ambiente.controlesComprovados() -> ids dos controles comprovados
//   ambiente.executarTentativa({ cicloId, ideia, numero, signal }) -> { commit, entradas, logRef? }
//     e lança { etapa, codigo, message } em falha; FORGE_CICLO_COTA_GRATUITA não gasta tentativa
//   ambiente.limparSemSucesso?() / ambiente.cancelar?()
export function criarMotorCiclo({
  repo,
  ambiente = null,
  selecionarIdeia,
  temProvedorGratuito,
  outraTarefaAtiva = () => false,
  nomeDaBranch = (id) => `autoforge/ciclo-${id.slice(0, 8)}`,
  registrarEvento = () => {},
}) {
  let atual = null;

  function evento(tipo, dados) {
    try {
      registrarEvento(tipo, dados);
    } catch {
      // log de atividade nunca bloqueia o ciclo
    }
  }

  async function tratarIdeia(cicloId, ideia, signal) {
    const normalizado = normalizarTitulo(ideia.titulo);
    const ideiaId = repo.registrarIdeia(cicloId, String(ideia.titulo).slice(0, 160), normalizado);
    for (;;) {
      const contadas = repo.tentativasContadas(ideiaId);
      if (contadas >= MAX_TENTATIVAS) {
        repo.fecharIdeia(ideiaId, 'esgotada');
        evento('autoforge.ideia.esgotada', { cicloId });
        return null;
      }
      const numero = contadas + 1;
      const tentativaId = repo.iniciarTentativa(cicloId, ideiaId, numero);
      let resultado;
      let falha = null;
      try {
        resultado = await ambiente.executarTentativa({ cicloId, ideia: { titulo: ideia.titulo }, numero, signal });
      } catch (erro) {
        falha = erro;
      }
      if (signal.aborted) {
        repo.encerrarTentativa(tentativaId, { estado: 'interrompida', codigo: MOTIVOS.parado, resumo: 'Tentativa interrompida pelo dono.' });
        repo.fecharIdeia(ideiaId, 'interrompida');
        return MOTIVOS.parado;
      }
      if (!falha) {
        try {
          if (!resultado || !COMMIT.test(String(resultado.commit))) {
            throw Object.assign(new Error('O ambiente não devolveu um commit válido.'), { etapa: 'importacao', codigo: 'FORGE_CICLO_SAIDA_INVALIDA' });
          }
          validarSaidaIsolada(resultado.entradas);
        } catch (erro) {
          falha = erro.etapa ? erro : Object.assign(erro, { etapa: 'importacao' });
        }
      }
      if (!falha) {
        repo.encerrarTentativa(tentativaId, { estado: 'sucesso', etapa: 'concluida', commitRef: resultado.commit, logRef: sanearLogRef(resultado.logRef) });
        repo.fecharIdeia(ideiaId, 'concluida');
        evento('autoforge.ideia.concluida', { cicloId });
        return null;
      }
      const codigo = codigoDe(falha);
      if (codigo === 'FORGE_CICLO_COTA_GRATUITA') {
        repo.encerrarTentativa(tentativaId, { estado: 'interrompida', etapa: falha.etapa === undefined ? 'ia' : sanearEtapa(falha.etapa), codigo, resumo: 'A cota gratuita se esgotou.' });
        repo.fecharIdeia(ideiaId, 'interrompida');
        return codigo;
      }
      repo.encerrarTentativa(tentativaId, {
        estado: 'falha',
        etapa: sanearEtapa(falha.etapa),
        codigo,
        resumo: sanearResumo(falha.message),
        logRef: sanearLogRef(falha.logRef),
      });
      evento('autoforge.tentativa.falhou', { cicloId, numero, codigo });
    }
  }

  async function laco(cicloId, controller) {
    const { signal } = controller;
    let motivo = null;
    try {
      const vistos = repo.titulosJaVistos(cicloId);
      let repeticoes = 0;
      while (!signal.aborted && !motivo) {
        const ideia = await selecionarIdeia({ excluir: [...vistos], signal });
        if (signal.aborted) break;
        if (!ideia?.titulo) {
          motivo = MOTIVOS.semIdeias;
          break;
        }
        const normalizado = normalizarTitulo(ideia.titulo);
        if (!normalizado || vistos.has(normalizado)) {
          repeticoes += 1;
          if (repeticoes >= MAX_REPETICOES_SEGUIDAS) motivo = MOTIVOS.repetidas;
          continue;
        }
        repeticoes = 0;
        vistos.add(normalizado);
        motivo = await tratarIdeia(cicloId, ideia, signal);
      }
    } catch (erro) {
      // Parar durante a seleção de ideia costuma rejeitar com AbortError: isso é parada, não erro.
      motivo = signal.aborted ? MOTIVOS.parado : codigoDe(erro);
    }
    if (!motivo && signal.aborted) motivo = MOTIVOS.parado;
    return motivo;
  }

  async function encerrar(cicloId, motivo) {
    let limpeza = null;
    let sucessos = 0;
    try {
      repo.fecharPendentes(cicloId, motivo ?? MOTIVOS.interno);
    } catch {
      // melhor esforço: a recuperação no início do Forge repete este fechamento
    }
    try {
      sucessos = repo.contarSucessos(cicloId);
    } catch {
      sucessos = 0;
    }
    if (sucessos === 0) {
      try {
        await ambiente?.limparSemSucesso?.({ cicloId });
      } catch {
        limpeza = MOTIVOS.limpeza;
      }
    }
    const status = sucessos > 0 ? 'aguardando_merge' : 'parado';
    // O motivo da parada nunca é trocado pela falha de limpeza: cada um tem sua coluna. Com a limpeza
    // pendente o ciclo segue ocupando o sistema, porque o trabalho temporário ainda existe.
    try {
      repo.encerrarCiclo(cicloId, { status, motivo, limpeza });
    } catch {
      // sem gravar, o ciclo fica em 'ativo' ou 'parando', que continua ocupando o sistema; a
      // recuperação no próximo início do Forge corrige o estado
    }
    evento('autoforge.ciclo.encerrado', { cicloId, status, ...(limpeza ? { limpeza } : {}) });
  }

  // Repete a remoção do trabalho temporário de um ciclo que parou sem conseguir limpar. Só quando
  // ela dá certo a pendência sai e um novo ciclo pode começar.
  async function repetirLimpeza() {
    if (atual) throw new ErroForge('FORGE_CICLO_ATIVO');
    const pendente = repo.limpezaPendente();
    if (!pendente) return false;
    try {
      await ambiente?.limparSemSucesso?.({ cicloId: pendente.id });
    } catch {
      evento('autoforge.ciclo.limpeza_falhou', { cicloId: pendente.id });
      throw new ErroForge('FORGE_CICLO_LIMPEZA_PENDENTE');
    }
    repo.registrarLimpeza(pendente.id, null);
    evento('autoforge.ciclo.limpeza_concluida', { cicloId: pendente.id });
    return true;
  }

  function iniciar() {
    const pendentes = controlesPendentes(ambiente);
    if (pendentes.length > 0) {
      throw new ErroForge('FORGE_CICLO_INDISPONIVEL', undefined, { pendentes: pendentes.map((controle) => controle.id) });
    }
    if (atual) throw new ErroForge('FORGE_CICLO_ATIVO');
    if (outraTarefaAtiva()) {
      throw new ErroForge('FORGE_CICLO_ATIVO', 'Há uma rodada ou lote do AutoForge ativo ou aguardando decisão.');
    }
    if (repo.limpezaPendente()) throw new ErroForge('FORGE_CICLO_LIMPEZA_PENDENTE');
    if (!temProvedorGratuito()) throw new ErroForge('FORGE_CICLO_SEM_PROVEDOR_GRATUITO');
    const cicloId = repo.criarCiclo(nomeDaBranch);
    const controller = new AbortController();
    const execucao = laco(cicloId, controller)
      .then((motivo) => encerrar(cicloId, motivo))
      .finally(() => {
        atual = null;
      });
    atual = { cicloId, controller, execucao };
    evento('autoforge.ciclo.iniciado', { cicloId });
    return { cicloId, branch: nomeDaBranch(cicloId) };
  }

  async function parar() {
    if (!atual) return false;
    const { cicloId, controller, execucao } = atual;
    repo.definirStatus(cicloId, 'parando');
    controller.abort();
    try {
      await ambiente?.cancelar?.({ cicloId });
    } catch {
      // a parada segue: a tentativa já foi marcada como interrompida pelo laço
    }
    await execucao;
    return true;
  }

  return { iniciar, parar, repetirLimpeza, aguardar: () => atual?.execucao ?? Promise.resolve(), ativo: () => atual !== null };
}
