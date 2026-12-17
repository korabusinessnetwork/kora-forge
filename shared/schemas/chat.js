import { z } from 'zod';

// Contrato do chat (ADR-013). O streaming de resposta não passa por envelope: é text/event-stream
// com eventos { delta } | { raciocinio } | { fim, mensagemId, modelo } | { erro }.
const MAX_IMAGENS = 6;
export const MAX_CHAT_BODY_BYTES = 7 * 1024 * 1024;
export const MAX_IMAGEM_DATA_URL_CHARS = 1_000_000;
const imagemSchema = z.string()
  .regex(/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/, { error: 'A imagem precisa ser PNG, JPEG, WebP ou GIF.' })
  .max(MAX_IMAGEM_DATA_URL_CHARS, { error: `A imagem excede o limite de ${MAX_IMAGEM_DATA_URL_CHARS} caracteres.` });

export const MODELOS_CHAT = Object.freeze([
  { id: 'auto', nome: 'Automático (escolhe pelo assunto)' },
  { id: 'inteligente', nome: 'Inteligente' },
  { id: 'rapido', nome: 'Rápido' },
  { id: 'codigo', nome: 'Código' },
  { id: 'visao', nome: 'Visão (imagens)' },
  { id: 'frontend', nome: 'Front-end' },
  { id: 'design', nome: 'Design/UX' },
  { id: 'backend', nome: 'Back-end' },
  { id: 'dados', nome: 'Dados/SQL' },
  { id: 'revisao', nome: 'Revisão/Debug' },
  { id: 'docs', nome: 'Documentação' },
]);
const idsModelos = MODELOS_CHAT.map((m) => m.id);

export const modelosChatSchema = z.array(z.strictObject({ id: z.string(), nome: z.string() }));

export const conversaSchema = z.strictObject({
  id: z.string(),
  titulo: z.string(),
  projetoId: z.string().nullable(),
  modelo: z.string(),
  criadoEm: z.string(),
  atualizadoEm: z.string(),
});
export const conversasSchema = z.array(conversaSchema);
export const paginaConversasSchema = z.strictObject({
  conversas: conversasSchema,
  proximoCursor: z.string().nullable(),
});

export const mensagemSchema = z.strictObject({
  id: z.string(),
  papel: z.enum(['user', 'assistant']),
  conteudo: z.string(),
  imagens: z.array(z.string()),
  raciocinio: z.string().nullable(),
  modelo: z.string().nullable(),
  erro: z.string().nullable(),
  criadoEm: z.string(),
});
export const conversaComMensagensSchema = conversaSchema.extend({
  mensagens: z.array(mensagemSchema),
  proximoCursor: z.string().nullable().optional(),
  historicoForaDoContexto: z.boolean().optional(),
});

export const paginacaoChatSchema = z.object({
  limite: z.coerce.number().int().min(1).max(100).default(30),
  antes: z.string().min(1).max(200).optional(),
});

export const buscaConversasSchema = z.string().trim().max(120).transform((busca) => busca || undefined).optional();

export const novaConversaSchema = z.strictObject({
  titulo: z.string().trim().min(1).max(120),
  modelo: z.enum(idsModelos),
  projetoId: z.string().min(1).nullable().optional(),
});

export const novaMensagemSchema = z.strictObject({
  conteudo: z.string().max(100_000, { error: 'A mensagem passou de 100.000 caracteres. Divida em partes.' }),
  modelo: z.enum(idsModelos),
  imagens: z.array(imagemSchema).max(MAX_IMAGENS, { error: `Anexe no máximo ${MAX_IMAGENS} imagens por mensagem.` }).optional(),
  mensagemId: z.string().uuid().optional(),
}).refine((m) => m.conteudo.trim() || (m.imagens?.length ?? 0) > 0, { message: 'Mande um texto ou uma imagem.', path: ['conteudo'] });

// Um evento do streaming de resposta. Validado no front antes de chegar na tela, como todo dado
// que vem da API local: evento fora da forma vira erro de contrato, nunca some em silêncio.
export const eventoChatSchema = z.union([
  z.object({ delta: z.string() }),
  z.object({ raciocinio: z.string() }),
  z.object({ fim: z.literal(true), mensagemId: z.string().optional(), modelo: z.string().nullable().optional() }).loose(),
  z.object({ erro: z.string(), mensagemId: z.string().optional() }).loose(),
]);
