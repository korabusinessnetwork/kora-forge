import { z } from 'zod';
import { ETAPAS, slugSchema } from './preset.js';
import { blueprintRegistroSchema } from './blueprint.js';

// Projeto (RN-01). Status e regras de slug em docs/03_REGRAS_DE_NEGOCIO/README.md.
export const STATUS_PROJETO = Object.freeze(['rascunho', 'pronto_para_materializar', 'materializado', 'arquivado']);

const nomeSchema = z.string().trim().min(1, 'informe um nome').max(80, 'no máximo 80 caracteres');

export const projetoResumoSchema = z.strictObject({
  id: z.string().min(1),
  nome: z.string().min(1),
  slug: slugSchema,
  presetId: slugSchema,
  presetNome: z.string().min(1),
  presetVersao: z.number().int().min(1),
  status: z.enum(STATUS_PROJETO),
  etapaAtual: z.enum(ETAPAS).nullable(),
  caminhoDisco: z.string().nullable(),
  criadoEm: z.string().min(1),
  atualizadoEm: z.string().min(1),
});

export const listaProjetosSchema = z.array(projetoResumoSchema);

export const paginaProjetosSchema = z.strictObject({
  projetos: listaProjetosSchema.max(50),
  pagina: z.number().int().min(1),
  totalPaginas: z.number().int().min(1),
  total: z.number().int().min(0),
}).refine(({ pagina, totalPaginas, total }) => (
  pagina <= totalPaginas && totalPaginas === Math.max(1, Math.ceil(total / 50))
));

// Seletor do Chat: carregamento contínuo por cursor keyset sobre (criado_em, id), campos que nunca
// mudam. Editar ou arquivar um projeto entre duas cargas não desloca nem esconde os demais.
export const CURSOR_PROJETOS = /^[^~]{1,40}~[^~]{1,100}$/;
export const paginaCursorProjetosSchema = z.strictObject({
  projetos: listaProjetosSchema.max(50),
  proximoCursor: z.string().regex(CURSOR_PROJETOS).nullable(),
});
export const filtroCursorProjetosSchema = z.strictObject({
  apos: z.string().regex(CURSOR_PROJETOS, 'cursor inválido').optional(),
});

export const projetoComBlueprintSchema = z.strictObject({
  projeto: projetoResumoSchema,
  blueprint: blueprintRegistroSchema,
});

export const criarProjetoSchema = z.strictObject({
  nome: nomeSchema,
  presetId: slugSchema,
});

export const patchProjetoSchema = z.strictObject({
  nome: nomeSchema.optional(),
  arquivado: z.boolean().optional(),
});

export const filtroProjetosSchema = z.strictObject({
  status: z.enum(STATUS_PROJETO).optional(),
  busca: z.string().max(80).optional(),
});

export const filtroPaginaProjetosSchema = filtroProjetosSchema.extend({
  pagina: z.string().regex(/^[1-9]\d{0,5}$/).transform(Number).default(1),
});
