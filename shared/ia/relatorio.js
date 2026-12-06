// Agrega os logs do motor de IA (ADR-013): chamadas de API por provedor e ações do agente por projeto.
// Determinístico (princípio nº 2): os números saem só do que foi gravado.
export function agregarLogs({ proxy = [], acoes = [] }) {
  const prov = new Map();
  for (const c of proxy) {
    const chave = c.provedor ?? '?';
    const p = prov.get(chave) ?? { provedor: chave, chamadas: 0, falhas: 0, tempos: [], tiposFalha: {} };
    p.chamadas += 1;
    if (c.status === 'erro') {
      p.falhas += 1;
      const tipo = c.tipo ?? 'outro';
      p.tiposFalha[tipo] = (p.tiposFalha[tipo] ?? 0) + 1;
    } else if (typeof c.seg === 'number') {
      p.tempos.push(c.seg);
    }
    prov.set(chave, p);
  }
  const porProvedor = [...prov.values()]
    .map(({ tempos, ...p }) => ({ ...p, tempoMedio: tempos.length ? Math.round((tempos.reduce((a, b) => a + b, 0) / tempos.length) * 10) / 10 : null }))
    .sort((a, b) => b.chamadas - a.chamadas || a.provedor.localeCompare(b.provedor));

  const proj = new Map();
  for (const a of acoes) {
    const chave = a.projeto ?? '?';
    const p = proj.get(chave) ?? { projeto: chave, acoes: 0, falhas: 0 };
    p.acoes += 1;
    if (a.status === 'erro') p.falhas += 1;
    proj.set(chave, p);
  }
  const porProjeto = [...proj.values()].sort((a, b) => b.acoes - a.acoes || a.projeto.localeCompare(b.projeto));
  return {
    chamadas: { total: proxy.length, falhas: proxy.filter((c) => c.status === 'erro').length },
    acoes: { total: acoes.length, falhas: acoes.filter((a) => a.status === 'erro').length },
    porProvedor,
    porProjeto,
  };
}
