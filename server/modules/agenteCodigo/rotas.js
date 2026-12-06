import { z } from 'zod';

const aberturaSchema = z.strictObject({ aberto: z.literal(true) });

// POST porque tem efeito no sistema. A pasta vem do banco, nunca do corpo da requisição (CP-3).
export default async function rotasAgenteCodigo(app, { agenteCodigo, projetos, settings }) {
  app.post('/projects/:id/ia-codigo', { config: { schemaSaida: aberturaSchema } }, async (request) => {
    const { projeto } = projetos.obterOuFalhar(request.params.id);
    return agenteCodigo.abrir(settings.obter().workspace, projeto);
  });
}
