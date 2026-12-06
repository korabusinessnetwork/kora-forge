import { z } from 'zod';
import {
  MODELOS_CHAT,
  conversaComMensagensSchema,
  conversaSchema,
  conversasSchema,
  modelosChatSchema,
  novaConversaSchema,
  novaMensagemSchema,
} from '../../../shared/schemas/chat.js';
import { okSchema } from '../../../shared/schemas/ia.js';
import { validar } from '../../lib/validar.js';

export default async function rotasChat(app, { chat }) {
  app.get('/chat/modelos', { config: { schemaSaida: modelosChatSchema } }, async () => MODELOS_CHAT);

  app.get('/chat/conversas', { config: { schemaSaida: conversasSchema } }, async (request) => {
    const { projeto } = validar(z.object({ projeto: z.string().min(1).optional() }), request.query ?? {});
    return chat.listar(projeto);
  });
  app.post('/chat/conversas', { config: { schemaSaida: conversaSchema } }, async (request) => chat.criar(validar(novaConversaSchema, request.body ?? {})));
  app.get('/chat/conversas/:id', { config: { schemaSaida: conversaComMensagensSchema } }, async (request) => chat.obter(request.params.id));
  app.delete('/chat/conversas/:id', { config: { schemaSaida: okSchema } }, async (request) => chat.remover(request.params.id));

  // Resposta em streaming (text/event-stream). Toda validação acontece antes do hijack, então erro de
  // entrada ou motor desligado ainda volta no envelope padrão.
  app.post('/chat/conversas/:id/mensagens', async (request, reply) => {
    const entrada = validar(novaMensagemSchema, request.body ?? {});
    const preparado = chat.preparar(request.params.id, entrada);
    reply.hijack();
    reply.raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    for await (const evento of chat.responder(preparado)) {
      reply.raw.write(`data: ${JSON.stringify(evento)}\n\n`);
    }
    reply.raw.end();
  });
}
