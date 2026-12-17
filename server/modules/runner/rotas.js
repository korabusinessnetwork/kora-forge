import { pedidoMaterializacaoSchema, decisaoSchema, materializacaoSchema, materializacaoOuNadaSchema } from '../../../shared/schemas/materializacao.js';
import { validar } from '../../lib/validar.js';
import { ErroForge } from '../../lib/erro.js';
import { z } from 'zod';

const paradaSchema = z.strictObject({ runId: z.string().min(1), estado: z.string().min(1) });
const parametrosProjetoSchema = z.strictObject({ id: z.string().min(1) });
const parametrosLogsSchema = z.strictObject({ id: z.string().min(1), runId: z.string().min(1) });
const consultaLogsSchema = z.strictObject({
  limite: z.coerce.number().int().min(1).max(200).default(50),
  deslocamento: z.coerce.number().int().min(0).max(1000000).default(0),
});
const estadoRunSchema = z.enum(['rodando', 'sucesso', 'falha', 'cancelado', 'timeout', 'interrompida']);
const runHistoricoSchema = z.strictObject({
  id: z.string().min(1),
  comandoId: z.string().min(1),
  cmd: z.string().min(1),
  estado: estadoRunSchema,
  exitCode: z.number().int().nullable(),
  iniciadoEm: z.string().min(1),
  terminadoEm: z.string().nullable(),
  duracaoMs: z.number().int().nonnegative().nullable(),
});
const listaRunsSchema = z.strictObject({
  runs: z.array(runHistoricoSchema),
  total: z.number().int().nonnegative(),
});
const logPersistidoSchema = z.strictObject({
  id: z.number().int().positive(),
  stream: z.enum(['stdout', 'stderr']),
  linha: z.string(),
  ts: z.string().min(1),
});
const logsRunSchema = z.strictObject({
  runId: z.string().min(1),
  linhas: z.array(logPersistidoSchema),
  paginacao: z.strictObject({
    limite: z.number().int().min(1).max(200),
    deslocamento: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    temMais: z.boolean(),
  }),
  semLogsPersistidos: z.boolean(),
  aviso: z.string().nullable(),
});

export default async function rotasRunner(app, { runner, gerador, projetos, presets, design, settings, transmissor }) {
  app.get('/projects/:id/runs', { config: { schemaSaida: listaRunsSchema } }, async (request) => {
    const { id } = validar(parametrosProjetoSchema, request.params);
    projetos.obterOuFalhar(id);
    return runner.listarRuns(id);
  });

  app.get('/projects/:id/runs/:runId/logs', { config: { schemaSaida: logsRunSchema } }, async (request) => {
    const { id, runId } = validar(parametrosLogsSchema, request.params);
    const pagina = validar(consultaLogsSchema, request.query);
    projetos.obterOuFalhar(id);
    return runner.listarLogs(id, runId, pagina);
  });

  app.post('/projects/:id/materializar', { config: { schemaSaida: materializacaoSchema } }, async (request) => {
    const { hashBlueprint } = validar(pedidoMaterializacaoSchema, request.body ?? {});
    const { projeto, blueprint } = projetos.obterOuFalhar(request.params.id);
    const preset = presets.obterOuFalhar(projeto.presetId);
    const plano = gerador.gerarPlano({ projeto, preset, blueprint, design: design.obter(projeto.id), workspace: settings.obter().workspace });
    if (plano.hashBlueprint !== hashBlueprint) {
      throw new ErroForge('FORGE_PLAN_STALE', 'O blueprint, o design ou os arquivos do projeto mudaram depois do plano. Gere o plano de novo e confira antes de aprovar.');
    }
    return runner.materializar({
      projeto,
      preset,
      plano,
      hashAprovado: hashBlueprint,
      prepararPlanoAtual: () => {
        const atual = projetos.obterOuFalhar(projeto.id);
        const presetAtual = presets.obterOuFalhar(atual.projeto.presetId);
        if (presetAtual.id !== preset.id || presetAtual.versao !== preset.versao) {
          throw new ErroForge('FORGE_PLAN_STALE', 'O preset mudou depois do plano. Gere o plano de novo e confira antes de aprovar.');
        }
        return {
          projeto: atual.projeto,
          preset: presetAtual,
          plano: gerador.gerarPlano({
            projeto: atual.projeto,
            preset: presetAtual,
            blueprint: atual.blueprint,
            design: design.obter(atual.projeto.id),
            workspace: settings.obter().workspace,
          }),
        };
      },
    });
  });

  app.get('/projects/:id/materializar', { config: { schemaSaida: materializacaoOuNadaSchema } }, async (request) => {
    projetos.obterOuFalhar(request.params.id);
    return { materializacao: runner.obter(request.params.id) };
  });

  app.post('/projects/:id/materializar/decidir', { config: { schemaSaida: materializacaoSchema } }, async (request) => {
    const { acao } = validar(decisaoSchema, request.body ?? {});
    projetos.obterOuFalhar(request.params.id);
    return runner.decidir(request.params.id, acao);
  });

  app.post('/runs/:runId/parar', { config: { schemaSaida: paradaSchema } }, async (request) => runner.pararRun(request.params.runId));

  // Log ao vivo. A conexão passa pela mesma guarda das rotas: o hook de onRequest do escopo /api
  // roda antes do upgrade, então token, Host e Origin já foram checados aqui.
  app.get('/ws/runs/:runId', { websocket: true }, (socket, request) => {
    const enviar = (evento) => socket.send(JSON.stringify(evento));
    const cancelar = transmissor.assinar(request.params.runId, enviar);
    socket.on('close', cancelar);
    socket.on('error', cancelar);
  });
}
