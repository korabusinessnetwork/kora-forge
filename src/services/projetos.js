import { z } from 'zod';
import { listaProjetosSchema, paginaProjetosSchema, paginaCursorProjetosSchema, projetoComBlueprintSchema } from '@shared/schemas/projeto.js';
import { listaVersoesBlueprintSchema } from '@shared/schemas/blueprint.js';
import { obter, enviar, alterar, validarContrato } from './api.js';

const aberturaIaSchema = z.strictObject({ aberto: z.literal(true) });
const aberturaSchema = z.strictObject({ aberto: z.boolean() });

export function montarQueryProjetos({ status, busca } = {}) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (busca) params.set('busca', busca);
  const texto = params.toString();
  return texto ? `?${texto}` : '';
}

export async function listarProjetos(filtro = {}) {
  return validarContrato(listaProjetosSchema, await obter(`/projects${montarQueryProjetos(filtro)}`));
}

export async function listarPaginaProjetos({ status, busca, pagina = 1 } = {}) {
  const params = new URLSearchParams({ pagina: String(pagina) });
  if (status) params.set('status', status);
  if (busca) params.set('busca', busca);
  return validarContrato(paginaProjetosSchema, await obter(`/projects/paginados?${params}`));
}

// Seletor do Chat: próxima leva de 50 projetos depois do cursor (ou a primeira, sem cursor).
export async function listarProjetosPorCursor(apos) {
  const params = apos ? `?${new URLSearchParams({ apos })}` : '';
  return validarContrato(paginaCursorProjetosSchema, await obter(`/projects/cursor${params}`));
}

export async function criarProjeto(dados) {
  return validarContrato(projetoComBlueprintSchema, await enviar('/projects', dados));
}

export async function obterProjeto(id) {
  return validarContrato(projetoComBlueprintSchema, await obter(`/projects/${encodeURIComponent(id)}`));
}

export async function atualizarProjeto(id, patch) {
  return validarContrato(projetoComBlueprintSchema, await alterar(`/projects/${encodeURIComponent(id)}`, patch));
}

export async function salvarBlueprint(id, payload) {
  return validarContrato(projetoComBlueprintSchema, await enviar(`/projects/${encodeURIComponent(id)}/blueprint`, payload));
}

export async function listarVersoesBlueprint(id) {
  return validarContrato(listaVersoesBlueprintSchema, await obter(`/projects/${encodeURIComponent(id)}/blueprint/versoes`));
}

// Pede ao servidor para abrir a pasta do projeto no gerenciador de arquivos. Quem sabe o caminho
// é o servidor: o front manda só o id.
export async function abrirPastaDoProjeto(id) {
  return validarContrato(aberturaSchema, await enviar(`/projects/${encodeURIComponent(id)}/abrir`, {}));
}

// IA de código (ADR-013): abre o OpenCode numa janela própria, na pasta do projeto.
export async function abrirIaDeCodigo(id) {
  return validarContrato(aberturaIaSchema, await enviar(`/projects/${encodeURIComponent(id)}/ia-codigo`, {}));
}
