import catalogo from './provedores.json' with { type: 'json' };
import plano from './plano.json' with { type: 'json' };

// Ranking ilustrativo de prioridade das chaves (determinístico, princípio nº 2): a categoria vem do
// catálogo; a barra vem do uso no plano de filas (soma de 1/posição em cada área).
const ORDEM = { S: 0, A: 1, B: 2, C: 3 };

export function calcularRanking({ contagem = {}, semCota = {} } = {}) {
  const usos = {};
  for (const [area, spec] of Object.entries(plano.plano)) {
    if (area === 'auto') continue; // mesma fila do "agente"
    spec.fila.forEach((item, i) => {
      const lista = (usos[item.provedor] ??= []);
      if (!lista.some(([a]) => a === area)) lista.push([area, i + 1]);
    });
  }
  const enxergam = new Set(plano.areas_visao.flatMap((a) => plano.plano[a].fila.map((i) => i.provedor)));
  const nReserva = plano.areas_reserva.length;

  const lista = Object.entries(catalogo.provedores)
    .filter(([, m]) => m.participa_ranking !== false)
    .map(([id, m]) => {
      const u = (usos[id] ?? []).sort((a, b) => a[1] - b[1]);
      const pontos = u.length ? u.reduce((s, [, p]) => s + 1 / p, 0) : (m.candidatos ? 0.15 * nReserva : 0);
      return {
        id,
        nome: m.nome,
        link: m.link,
        tipo: m.tipo,
        categoria: m.ranking.categoria,
        motivo: m.ranking.motivo,
        pontos: Math.round(pontos * 100) / 100,
        usos: u.slice(0, 6).map(([a, p]) => `${a} #${p}`).concat(u.length > 6 ? [`+${u.length - 6}`] : []),
        reserva: Boolean(m.candidatos) && u.length === 0,
        visao: enxergam.has(id) || Boolean(m.candidatos_visao),
        chaves: contagem[id] ?? 0,
        semCotaAte: semCota[id] ?? null,
      };
    });
  lista.sort((a, b) => ORDEM[a.categoria] - ORDEM[b.categoria] || b.pontos - a.pontos);
  return lista.map((x, i) => ({ ...x, posicao: i + 1 }));
}
