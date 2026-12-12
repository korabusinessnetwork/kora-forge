import {
  acaoPropostaLoteAutoForgeSchema,
  acaoLoteAutoForgeSchema,
  aprovacaoAutoForgeSchema,
  atualizacaoAutoForgeSchema,
  criarLoteAutoForgeSchema,
  criarRodadaAutoForgeSchema,
  executarPropostaLoteAutoForgeSchema,
  loteAutoForgeSchema,
  listaAutoForgeSchema,
  logAutoForgeSchema,
  parametrosPropostaLoteAutoForgeSchema,
  rodadaAutoForgeSchema,
  solicitarAtualizacaoAutoForgeSchema,
} from '../../../shared/schemas/autoforge.js';
import { validar } from '../../lib/validar.js';

// AutoForge (ADR-014). Pedido de melhoria é texto limitado pelo schema; caminho, branch e comando
// continuam sendo definidos exclusivamente pelo servidor.
export default async function rotasAutoForge(app, { autoforge, solicitarEncerramento = () => {} }) {
  app.get('/autoforge', { config: { schemaSaida: listaAutoForgeSchema } }, async () => autoforge.listar());

  app.post('/autoforge/lotes', { config: { schemaSaida: loteAutoForgeSchema } }, async (request, reply) => {
    validar(criarLoteAutoForgeSchema, request.body ?? {});
    const { lote } = await autoforge.gerarLote();
    reply.code(202);
    return lote;
  });

  app.post('/autoforge/lotes/:loteId/propostas/:propostaId/aprovar', {
    config: { schemaSaida: acaoPropostaLoteAutoForgeSchema },
  }, async (request) => {
    validar(acaoLoteAutoForgeSchema, request.body ?? {});
    const { loteId, propostaId } = validar(parametrosPropostaLoteAutoForgeSchema, request.params);
    return { proposta: autoforge.aprovarProposta(loteId, propostaId) };
  });

  app.post('/autoforge/lotes/:loteId/propostas/:propostaId/descartar', {
    config: { schemaSaida: acaoPropostaLoteAutoForgeSchema },
  }, async (request) => {
    validar(acaoLoteAutoForgeSchema, request.body ?? {});
    const { loteId, propostaId } = validar(parametrosPropostaLoteAutoForgeSchema, request.params);
    return { proposta: autoforge.descartarProposta(loteId, propostaId) };
  });

  app.post('/autoforge/lotes/:loteId/propostas/:propostaId/desaprovar', {
    config: { schemaSaida: acaoPropostaLoteAutoForgeSchema },
  }, async (request) => {
    validar(acaoLoteAutoForgeSchema, request.body ?? {});
    const { loteId, propostaId } = validar(parametrosPropostaLoteAutoForgeSchema, request.params);
    return { proposta: autoforge.desaprovarProposta(loteId, propostaId) };
  });

  app.post('/autoforge/lotes/:loteId/executar-selecionadas', {
    config: { schemaSaida: loteAutoForgeSchema },
  }, async (request, reply) => {
    validar(acaoLoteAutoForgeSchema, request.body ?? {});
    const { lote } = autoforge.executarSelecionadas(request.params.loteId);
    reply.code(202);
    return lote;
  });

  app.post('/autoforge/lotes/:loteId/propostas/:propostaId/executar', {
    config: { schemaSaida: executarPropostaLoteAutoForgeSchema },
  }, async (request, reply) => {
    validar(acaoLoteAutoForgeSchema, request.body ?? {});
    const { loteId, propostaId } = validar(parametrosPropostaLoteAutoForgeSchema, request.params);
    const { proposta, rodada } = await autoforge.executarProposta(loteId, propostaId);
    reply.code(202);
    return { proposta, rodada };
  });

  app.post('/autoforge/rodadas', { config: { schemaSaida: rodadaAutoForgeSchema } }, async (request, reply) => {
    const entrada = validar(criarRodadaAutoForgeSchema, request.body ?? {});
    const { rodada } = await autoforge.criar(entrada);
    reply.code(201);
    return rodada;
  });

  app.get('/autoforge/rodadas/:id/log', { config: { schemaSaida: logAutoForgeSchema } }, async (request) => autoforge.log(request.params.id));

  app.post('/autoforge/rodadas/:id/aprovar', { config: { schemaSaida: aprovacaoAutoForgeSchema } }, async (request) => autoforge.aprovar(request.params.id));

  app.post('/autoforge/rodadas/:id/descartar', { config: { schemaSaida: rodadaAutoForgeSchema } }, async (request) => autoforge.descartar(request.params.id));

  app.post('/autoforge/atualizar', { config: { schemaSaida: atualizacaoAutoForgeSchema } }, async (request, reply) => {
    validar(solicitarAtualizacaoAutoForgeSchema, request.body ?? {});
    const resultado = autoforge.solicitarAtualizacao();
    reply.code(202);
    reply.raw.once('finish', () => setImmediate(solicitarEncerramento));
    return resultado;
  });
}
