import {
  aprovacaoAutoForgeSchema,
  listaAutoForgeSchema,
  logAutoForgeSchema,
  rodadaAutoForgeSchema,
} from '../../../shared/schemas/autoforge.js';

// AutoForge (ADR-014). Criar e aprovar são as duas decisões com consequência; listar e ver o log
// são leitura. Nenhuma rota aceita caminho, branch ou prompt vindo do cliente.
export default async function rotasAutoForge(app, { autoforge }) {
  app.get('/autoforge', { config: { schemaSaida: listaAutoForgeSchema } }, async () => autoforge.listar());

  app.post('/autoforge/rodadas', { config: { schemaSaida: rodadaAutoForgeSchema } }, async (request, reply) => {
    const { rodada } = await autoforge.criar();
    reply.code(201);
    return rodada;
  });

  app.get('/autoforge/rodadas/:id/log', { config: { schemaSaida: logAutoForgeSchema } }, async (request) => autoforge.log(request.params.id));

  app.post('/autoforge/rodadas/:id/aprovar', { config: { schemaSaida: aprovacaoAutoForgeSchema } }, async (request) => autoforge.aprovar(request.params.id));

  app.post('/autoforge/rodadas/:id/descartar', { config: { schemaSaida: rodadaAutoForgeSchema } }, async (request) => autoforge.descartar(request.params.id));
}
