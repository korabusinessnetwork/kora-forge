// Critério 15: cada controle precisa estar comprovado antes do início. O que existe hoje são provas
// pontuais (specs/autoforge-loop-continuo.md), nunca um conjunto integrado, então a lista só fica
// atendida quando um ambiente real registrar o controle. Sem ambiente, tudo bloqueia.
export const CONTROLES_OBRIGATORIOS = Object.freeze([
  { id: 'isolamento', rotulo: 'Ambiente isolado do sistema operacional', criterio: 12 },
  { id: 'limite_cpu', rotulo: 'Limite de CPU dentro do ambiente (um vCPU e tempo máximo)', criterio: 12 },
  { id: 'limite_recursos', rotulo: 'Limites de memória, disco e tempo', criterio: 12 },
  { id: 'canal_ia', rotulo: 'Canal de IA autenticado e limitado ao perfil gratuito', criterio: 13 },
  { id: 'sem_rede_direta', rotulo: 'Sem acesso direto à rede', criterio: 13 },
  { id: 'importacao_segura', rotulo: 'Importação validada da saída do ambiente', criterio: 14 },
  { id: 'parada_arvore', rotulo: 'Parada de toda a árvore de processos', criterio: 16 },
  { id: 'recuperacao', rotulo: 'Recuperação após queda do Forge', criterio: 10 },
]);

export function verificarControles(ambiente) {
  const comprovados = new Set(typeof ambiente?.controlesComprovados === 'function' ? ambiente.controlesComprovados() : []);
  return CONTROLES_OBRIGATORIOS.map((controle) => ({
    id: controle.id,
    rotulo: controle.rotulo,
    criterio: controle.criterio,
    atendido: comprovados.has(controle.id),
  }));
}

export function controlesPendentes(ambiente) {
  return verificarControles(ambiente).filter((controle) => !controle.atendido);
}
