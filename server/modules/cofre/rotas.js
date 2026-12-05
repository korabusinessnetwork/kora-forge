import { cofreEstadoSchema, cofreSenhaSchema } from '../../../shared/schemas/cofre.js';
import { validar } from '../../lib/validar.js';

// Rotas do cofre (ADR-006). Respondem só o estado: nunca senha, chave ou segredo.
export default async function rotasCofre(app, { cofre }) {
  const config = { schemaSaida: cofreEstadoSchema };

  app.post('/vault/criar', { config }, async (request) => {
    const { senha } = validar(cofreSenhaSchema, request.body ?? {});
    cofre.criar(senha);
    return { estado: cofre.estado() };
  });

  app.post('/vault/destrancar', { config }, async (request) => {
    const { senha } = validar(cofreSenhaSchema, request.body ?? {});
    cofre.destrancar(senha);
    return { estado: cofre.estado() };
  });

  app.post('/vault/trancar', { config }, async () => {
    cofre.trancar();
    return { estado: cofre.estado() };
  });
}
