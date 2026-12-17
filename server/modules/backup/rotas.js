import { validar } from '../../lib/validar.js';
import { ErroForge } from '../../lib/erro.js';
import { Readable } from 'node:stream';
import { z } from 'zod';
import {
  backupSchema, confirmacaoSchema, confirmarRestauracaoSchema, exportacaoSchema,
  listaBackupsSchema, nomeExportacaoSchema, planoRestauracaoSchema, prepararSchema, restauracaoPendenteSchema,
} from './contratos.js';

// Registrar sob /api, depois da guarda e do envelope da aplicação.
export default async function rotasBackups(app, { backups, solicitarEncerramento }) {
  app.get('/backups', { config: { schemaSaida: listaBackupsSchema } }, async () => backups.listar());
  app.post('/backups', { config: { schemaSaida: backupSchema } }, async (request, reply) => {
    validar(confirmacaoSchema, request.body);
    const resultado = await backups.criarManual();
    reply.code(201);
    return resultado;
  });
  app.post('/backups/restauracao/preparar', { config: { schemaSaida: planoRestauracaoSchema } }, async (request) => {
    const { nome } = validar(prepararSchema, request.body);
    return backups.preparar(nome);
  });
  app.post('/backups/restauracao/confirmar', { config: { schemaSaida: restauracaoPendenteSchema } }, async (request, reply) => {
    const { id } = validar(confirmarRestauracaoSchema, request.body);
    if (typeof solicitarEncerramento !== 'function') throw new ErroForge('FORGE_CONFIG', 'A restauração não está integrada ao encerramento seguro.');
    const resultado = await backups.confirmar(id);
    reply.code(202);
    if (resultado.reinicioAutomatico && typeof solicitarEncerramento === 'function') {
      reply.raw.once('finish', () => setImmediate(solicitarEncerramento));
    }
    return resultado;
  });
  app.post('/backups/eventos/exportar', { config: { schemaSaida: exportacaoSchema } }, async (request, reply) => {
    validar(confirmacaoSchema, request.body);
    const resultado = await backups.exportarEventos();
    reply.code(201);
    return resultado;
  });
  app.get('/backups/eventos/:nome', { config: { schemaSaida: z.instanceof(Readable) } }, async (request, reply) => {
    const { nome } = validar(z.strictObject({ nome: nomeExportacaoSchema }), request.params);
    const fluxo = backups.abrirExportacao(nome);
    return reply
      .type('application/x-ndjson; charset=utf-8')
      .header('Cache-Control', 'no-store')
      .header('Content-Disposition', `attachment; filename="${nome}"`)
      .send(fluxo);
  });
}
