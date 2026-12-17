import {
  listaProjetosSchema, paginaProjetosSchema, projetoComBlueprintSchema, criarProjetoSchema, patchProjetoSchema, filtroProjetosSchema, filtroPaginaProjetosSchema,
  paginaCursorProjetosSchema, filtroCursorProjetosSchema,
} from '../../../shared/schemas/projeto.js';
import { blueprintSchema, listaVersoesBlueprintSchema } from '../../../shared/schemas/blueprint.js';
import { validar } from '../../lib/validar.js';
import { abrirPasta } from '../../lib/abrirPasta.js';
import { z } from 'zod';

const aberturaSchema = z.strictObject({ aberto: z.boolean() });

// Query string vazia equivale a ausente: "?status=" é o padrão, não um erro.
function limparQuery(query) {
  const limpa = {};
  for (const [chave, valor] of Object.entries(query ?? {})) {
    if (valor !== '') limpa[chave] = valor;
  }
  return limpa;
}

export default async function rotasProjetos(app, { projetos, presets, regras, settings }) {
  app.get('/projects', { config: { schemaSaida: listaProjetosSchema } }, async (request) => {
    const filtro = validar(filtroProjetosSchema, limparQuery(request.query));
    return projetos.listar(filtro);
  });

  app.get('/projects/paginados', { config: { schemaSaida: paginaProjetosSchema } }, async (request) => {
    const filtro = validar(filtroPaginaProjetosSchema, limparQuery(request.query));
    return projetos.listarPaginado(filtro);
  });

  app.get('/projects/cursor', { config: { schemaSaida: paginaCursorProjetosSchema } }, async (request) => {
    const filtro = validar(filtroCursorProjetosSchema, limparQuery(request.query));
    return projetos.listarPorCursor(filtro);
  });

  app.post('/projects', { config: { schemaSaida: projetoComBlueprintSchema } }, async (request, reply) => {
    const dados = validar(criarProjetoSchema, request.body ?? {});
    reply.code(201);
    return projetos.criar(dados);
  });

  app.get('/projects/:id', { config: { schemaSaida: projetoComBlueprintSchema } }, async (request) => projetos.obterOuFalhar(request.params.id));

  app.patch('/projects/:id', { config: { schemaSaida: projetoComBlueprintSchema } }, async (request) => {
    const patch = validar(patchProjetoSchema, request.body ?? {});
    return projetos.atualizar(request.params.id, patch);
  });

  app.post('/projects/:id/blueprint', { config: { schemaSaida: projetoComBlueprintSchema } }, async (request) => {
    const payload = validar(blueprintSchema, request.body ?? {});
    const salvo = projetos.salvarBlueprint(request.params.id, payload);
    // Blueprint mudou, o motor reavalia tudo. É barato e síncrono (docs/03, ciclo de vida).
    regras.avaliar({ projeto: salvo.projeto, blueprint: salvo.blueprint, preset: presets.obterOuFalhar(salvo.projeto.presetId) });
    return salvo;
  });

  app.get('/projects/:id/blueprint/versoes', { config: { schemaSaida: listaVersoesBlueprintSchema } }, async (request) => projetos.listarVersoes(request.params.id));

  // Última ação do fluxo F-01: chegar na pasta que nasceu, sem digitar caminho. É POST porque tem
  // efeito no sistema, e o caminho aberto vem do banco, nunca do corpo da requisição.
  app.post('/projects/:id/abrir', { config: { schemaSaida: aberturaSchema } }, async (request) => {
    const { projeto } = projetos.obterOuFalhar(request.params.id);
    return abrirPasta(settings.obter().workspace, projeto.caminhoDisco);
  });
}
