import { healthSchema } from '../../../shared/schemas/health.js';

export default async function rotasHealth(app, { versao, settings, cofre: servicoCofre }) {
  app.get('/health', { config: { schemaSaida: healthSchema } }, async () => {
    const atual = settings.obter();
    const cofre = servicoCofre.estado();
    return {
      versao,
      workspace: { configurado: atual.workspace !== null, caminho: atual.workspace },
      cofre,
      // O copiloto só pode ligar com chave no cofre, que chega na Fase 3. Até lá, sempre desligado.
      copiloto: { ligado: false },
    };
  });
}
