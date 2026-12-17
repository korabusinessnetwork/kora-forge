import { z } from 'zod';
import {
  MODELOS_CHAT,
  buscaConversasSchema,
  MAX_CHAT_BODY_BYTES,
  conversaComMensagensSchema,
  conversaSchema,
  conversasSchema,
  modelosChatSchema,
  novaConversaSchema,
  novaMensagemSchema,
  paginaConversasSchema,
  paginacaoChatSchema,
} from '../../../shared/schemas/chat.js';
import { okSchema } from '../../../shared/schemas/ia.js';
import { validar } from '../../lib/validar.js';

export default async function rotasChat(app, { chat }) {
  app.get('/chat/modelos', { config: { schemaSaida: modelosChatSchema } }, async () => MODELOS_CHAT);

  app.get('/chat/conversas', { config: { schemaSaida: conversasSchema } }, async (request) => {
    const { projeto } = validar(z.object({ projeto: z.string().min(1).optional() }), request.query ?? {});
    return chat.listar(projeto);
  });
  app.get('/chat/conversas/pagina', { config: { schemaSaida: paginaConversasSchema } }, async (request) => {
    const query = validar(paginacaoChatSchema.extend({
      projeto: z.string().min(1).optional(),
      busca: buscaConversasSchema,
      antes: z.string().regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z~[0-9a-f-]{36}$/i).optional(),
    }), request.query ?? {});
    return chat.listarPagina(query);
  });
  app.post('/chat/conversas', { config: { schemaSaida: conversaSchema } }, async (request) => chat.criar(validar(novaConversaSchema, request.body ?? {})));
  app.get('/chat/conversas/:id', { config: { schemaSaida: conversaComMensagensSchema } }, async (request) => {
    const query = validar(paginacaoChatSchema.extend({ antes: z.string().uuid().optional() }), request.query ?? {});
    return chat.obter(request.params.id, query);
  });
  app.delete('/chat/conversas/:id', { config: { schemaSaida: okSchema } }, async (request) => chat.remover(request.params.id));

  // Resposta em streaming (text/event-stream). Toda validação acontece antes do hijack, então erro de
  // entrada ou motor desligado ainda volta no envelope padrão.
  app.post('/chat/conversas/:id/mensagens', { bodyLimit: MAX_CHAT_BODY_BYTES }, async (request, reply) => {
    const entrada = validar(novaMensagemSchema, request.body ?? {});
    const preparado = chat.preparar(request.params.id, entrada);
    const controle = new AbortController();
    const fechar = () => { if (!reply.raw.writableFinished) controle.abort(); };
    reply.raw.on('close', fechar);
    if (reply.raw.destroyed) controle.abort();
    reply.hijack();
    try {
      if (!controle.signal.aborted) {
        try {
          reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        } catch {
          controle.abort();
        }
      }
      for await (const evento of chat.responder(preparado, { sinal: controle.signal })) {
        if (!controle.signal.aborted && !reply.raw.destroyed) {
          try {
            reply.raw.write(`data: ${JSON.stringify(evento)}\n\n`);
          } catch {
            controle.abort();
          }
        }
      }
      if (!controle.signal.aborted && !reply.raw.destroyed) reply.raw.end();
    } finally {
      reply.raw.off('close', fechar);
    }
  });
}
