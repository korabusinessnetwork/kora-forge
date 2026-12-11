import {
  colarChavesEntradaSchema,
  colarChavesSaidaSchema,
  motorEstadoSchema,
  okSchema,
  provedoresIaSchema,
  rankingIaSchema,
  relatorioIaSchema,
  memoriaObsidianaSchema,
  testeChaveSchema,
} from '../../../shared/schemas/ia.js';
import { validar } from '../../lib/validar.js';

// Rotas de IA (ADR-013): chaves dos provedores (valor só no cofre) e o motor auxiliar.
export default async function rotasIa(app, { motorIa, chavesIa, relatorioIa, memoriaObsidiana }) {
  app.get('/ia/motor', { config: { schemaSaida: motorEstadoSchema } }, async () => motorIa.estado());
  app.post('/ia/motor/iniciar', { config: { schemaSaida: motorEstadoSchema } }, async () => motorIa.iniciar());
  app.post('/ia/motor/parar', { config: { schemaSaida: motorEstadoSchema } }, async () => motorIa.parar());

  app.get('/ia/provedores', { config: { schemaSaida: provedoresIaSchema } }, async () => chavesIa.provedores());
  app.get('/ia/ranking', { config: { schemaSaida: rankingIaSchema } }, async () => chavesIa.ranking());

  app.post('/ia/chaves/colar', { config: { schemaSaida: colarChavesSaidaSchema } }, async (request) => {
    const { texto, provedor } = validar(colarChavesEntradaSchema, request.body ?? {});
    return chavesIa.colar(texto, provedor);
  });
  app.post('/ia/chaves/:id/testar', { config: { schemaSaida: testeChaveSchema } }, async (request) => chavesIa.testar(request.params.id));
  app.delete('/ia/chaves/:id', { config: { schemaSaida: okSchema } }, async (request) => chavesIa.remover(request.params.id));

  app.get('/ia/relatorio', { config: { schemaSaida: relatorioIaSchema } }, async () => relatorioIa.obter());
  app.post('/ia/relatorio/gerar', { config: { schemaSaida: relatorioIaSchema } }, async () => relatorioIa.gerar());
  app.get('/ia/memoria', { config: { schemaSaida: memoriaObsidianaSchema } }, async () => memoriaObsidiana.estado());
  app.post('/ia/memoria/sincronizar', { config: { schemaSaida: memoriaObsidianaSchema } }, async () => memoriaObsidiana.sincronizar());
}
