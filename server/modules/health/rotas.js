import { healthSchema } from '../../../shared/schemas/health.js';

export default async function rotasHealth(app, { versao, settings, cofre: servicoCofre, copiloto }) {
  app.get('/health', { config: { schemaSaida: healthSchema } }, async () => {
    const atual = settings.obter();
    const cofre = servicoCofre.estado();
    return {
      versao,
      workspace: { configurado: atual.workspace !== null, caminho: atual.workspace },
      cofre,
      // Copiloto com IA Grátis (ADR-013): desligado por padrão, ligado em /copilot/config.
      copiloto: { ligado: copiloto?.ligado() ?? false },
    };
  });
}
