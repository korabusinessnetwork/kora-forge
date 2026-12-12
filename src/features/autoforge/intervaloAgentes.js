// A planta só precisa de 2s enquanto alguém trabalha. Parada, consulta devagar, só para notar uma
// rodada ou um lote que comece em outra aba.
export function intervaloAgentes(dados) {
  const rodadaAtiva = (dados?.rodadas ?? []).some((rodada) => rodada.status === 'trabalhando');
  const loteGerando = (dados?.lotes ?? []).some((lote) => lote.status === 'gerando');
  return rodadaAtiva || loteGerando ? 2000 : 15000;
}
