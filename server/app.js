import fs from 'node:fs';
import path from 'node:path';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import fastifyWebsocket from '@fastify/websocket';
import { ErroForge } from './lib/erro.js';
import { envelopar, envelopeDeErro, ehEnvelope } from './lib/envelope.js';
import { formatarIssues } from './lib/validar.js';
import { criarGuarda } from './lib/guarda.js';
import { criarRegistradorDeEventos } from './modules/eventos/servico.js';
import { criarServicoSettings } from './modules/settings/servico.js';
import { criarServicoPresets } from './modules/presets/servico.js';
import { criarServicoProjetos } from './modules/projetos/servico.js';
import { criarServicoRegras } from './modules/regras/servico.js';
import { criarServicoCatalogo } from './modules/catalogo/servico.js';
import { criarServicoDesign } from './modules/design/servico.js';
import { criarServicoGerador } from './modules/gerador/servico.js';
import { criarServicoRunner } from './modules/runner/servico.js';
import { criarServicoIdeias } from './modules/ideias/servico.js';
import { criarTransmissor } from './lib/transmissor.js';
import { criarServicoEficiencia } from './modules/eficiencia/servico.js';
import rotasHealth from './modules/health/rotas.js';
import rotasSettings from './modules/settings/rotas.js';
import rotasPresets from './modules/presets/rotas.js';
import rotasProjetos from './modules/projetos/rotas.js';
import rotasRegras from './modules/regras/rotas.js';
import rotasCatalogo from './modules/catalogo/rotas.js';
import rotasDesign from './modules/design/rotas.js';
import rotasGerador from './modules/gerador/rotas.js';
import rotasRunner from './modules/runner/rotas.js';
import rotasIdeias from './modules/ideias/rotas.js';
import rotasEficiencia from './modules/eficiencia/rotas.js';
import { criarServicoCofre } from './modules/cofre/servico.js';
import rotasCofre from './modules/cofre/rotas.js';
import { criarServicoMotorIa } from './modules/motorIa/servico.js';
import { garantirTemplatesIa } from './modules/motorIa/conexoes.js';
import { criarServicoChavesIa } from './modules/motorIa/chaves.js';
import { caminhosRuntime } from './modules/motorIa/runtime.js';
import rotasIa from './modules/motorIa/rotas.js';
import { criarServicoRelatorioIa } from './modules/motorIa/relatorio.js';
import { criarServicoChat } from './modules/chat/servico.js';
import rotasChat from './modules/chat/rotas.js';
import { criarServicoCopiloto } from './modules/copiloto/servico.js';
import rotasCopiloto from './modules/copiloto/rotas.js';
import { criarServicoAgenteCodigo } from './modules/agenteCodigo/servico.js';
import rotasAgenteCodigo from './modules/agenteCodigo/rotas.js';
import { criarServicoAutoForge } from './modules/autoforge/servico.js';
import rotasAutoForge from './modules/autoforge/rotas.js';
import { criarServicoMemoriaObsidiana } from './modules/memoriaObsidiana/servico.js';
import { criarServicoBackups } from './modules/backup/servico.js';
import rotasBackups from './modules/backup/rotas.js';

// Nunca logar segredo (C6): o token e headers de autorização saem redigidos.
const CAMINHOS_REDIGIDOS = ['req.headers["x-forge-token"]', 'req.headers.authorization', 'req.headers.cookie'];

function opcoesDeLog(logger) {
  if (logger === true) return { level: 'info', redact: { paths: CAMINHOS_REDIGIDOS, censor: '***' } };
  return logger;
}

function mensagemSegura(erro) {
  if (erro?.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
    return 'Corpo da requisição excede o limite permitido. Reduza o tamanho e tente novamente.';
  }
  if (erro instanceof SyntaxError || String(erro?.code ?? '').startsWith('FST_ERR_CTP')) {
    return 'Corpo da requisição não é JSON válido.';
  }
  return typeof erro?.message === 'string' && erro.message ? erro.message : 'Requisição inválida.';
}

// Todo erro vira ErroForge antes de virar resposta. Erro desconhecido é logado e vira
// FORGE_INTERNAL sem detalhe no corpo (nada de stack nem mensagem interna para o cliente).
export function traduzirErro(erro, log = null) {
  if (erro instanceof ErroForge) return erro;
  const status = Number(erro?.statusCode);
  if (status === 401) return new ErroForge('FORGE_UNAUTHORIZED');
  if (status === 404) return new ErroForge('FORGE_NOT_FOUND');
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    const mensagem = mensagemSegura(erro);
    // Corpo grande demais tem causa única e acionável: a mensagem do limite é a principal, para a
    // tela que mostra só `message` (o Chat, por exemplo) dizer o que fazer em vez de algo genérico.
    const principal = erro?.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? mensagem : 'Requisição inválida.';
    return new ErroForge('FORGE_VALIDATION', principal, {
      issues: [{ caminho: '', mensagem }],
    });
  }
  log?.error({ err: erro }, 'erro inesperado');
  return new ErroForge('FORGE_INTERNAL');
}

export function construirApp({ db, tokenSessao, config, versao, logger = false, pastaDist = null, pluginsApi = [], solicitarEncerramento = () => {} }) {
  const app = Fastify({ logger: opcoesDeLog(logger) });

  app.decorateRequest('forgeInicio', 0);
  app.decorateRequest('forgeErroCodigo', null);
  app.decorateRequest('forgeAutorizado', false);
  app.addHook('onRequest', async (request) => {
    request.forgeInicio = performance.now();
  });

  const registrarEvento = criarRegistradorDeEventos({ db, log: app.log });
  const caminhosIa = caminhosRuntime(config.home);
  const memoriaObsidiana = criarServicoMemoriaObsidiana({
    db,
    vault: config.iaVault,
    vaultLegado: config.iaVaultLegado ?? null,
    iaHome: caminhosIa.iaHome,
    log: app.log,
    registrarEvento,
  });
  app.addHook('onResponse', async (request, reply) => {
    if (!request.forgeAutorizado || !request.url.startsWith('/api/') || !['POST', 'PATCH', 'PUT', 'DELETE'].includes(request.method)) return;
    const rota = request.routeOptions?.url ?? '/nao-encontrada';
    registrarEvento('forge.acao', {
      method: request.method,
      route: rota,
      statusCode: reply.statusCode,
      duracaoMs: Math.max(0, Math.round(performance.now() - request.forgeInicio)),
      erroCodigo: request.forgeErroCodigo,
    }, request.params?.projectId ?? null);
  });
  const settings = criarServicoSettings({
    db,
    padrao: {
      workspace: config.workspacePadrao ?? null,
      tema: 'escuro',
      copilotoTetoUsd: config.copilotoTetoUsdPadrao ?? 5,
    },
    registrarEvento,
  });
  const presets = criarServicoPresets({ db });
  const regras = criarServicoRegras({ db, registrarEvento });
  const projetos = criarServicoProjetos({ db, presets, registrarEvento });
  const catalogo = criarServicoCatalogo();
  const design = criarServicoDesign({ db, projetos, catalogo, registrarEvento });
  const gerador = criarServicoGerador({ regras, catalogo });
  const transmissor = criarTransmissor();
  const runner = criarServicoRunner({ db, transmissor, registrarEvento, log: app.log });
  const ideias = criarServicoIdeias({ db, registrarEvento });
  const eficiencia = criarServicoEficiencia({ db, settings, registrarEvento });
  const cofre = criarServicoCofre({ db, home: config.home, registrarEvento });
  garantirTemplatesIa(db);
  const motorIa = criarServicoMotorIa({ db, home: config.home, cofre, registrarEvento, ...(config.motorIa ?? {}) });
  const chat = criarServicoChat({ db, acessoIa: config.chat?.acessoIa ?? (() => motorIa.acessoInterno()), fetchFn: config.chat?.fetchFn ?? fetch, registrarEvento, memoriaObsidiana });
  const copiloto = criarServicoCopiloto({ db, acessoIa: config.copiloto?.acessoIa ?? (() => motorIa.acessoInterno()), fetchFn: config.copiloto?.fetchFn ?? fetch, registrarEvento });
  const agenteCodigo = criarServicoAgenteCodigo({ home: config.home, acessoIa: config.agenteCodigo?.acessoIa ?? (() => motorIa.acessoInterno()), vault: config.iaVault ?? null, memoriaObsidiana, registrarEvento, ...(config.agenteCodigo?.plataforma ? { plataforma: config.agenteCodigo.plataforma } : {}), ...(config.agenteCodigo?.spawnImpl ? { spawnImpl: config.agenteCodigo.spawnImpl } : {}) });
  const relatorioIa = criarServicoRelatorioIa({ caminhos: caminhosRuntime(config.home), acessoIa: () => motorIa.acessoInterno(), vault: config.iaVault ?? null, ...(config.relatorioIa ?? {}) });
  const chavesIa = criarServicoChavesIa({ db, cofre, motorIa, iaHome: caminhosRuntime(config.home).iaHome, fetchFn: config.fetchIa ?? fetch, registrarEvento });
  const autoforge = criarServicoAutoForge({
    db,
    home: config.home,
    vault: config.iaVault ?? null,
    acessoIa: config.autoforge?.acessoIa ?? (() => motorIa.acessoInterno()),
    ...(config.autoforge?.executarCmd ? { executarCmd: config.autoforge.executarCmd } : {}),
    ...(config.autoforge?.iniciarAgente ? { iniciarAgente: config.autoforge.iniciarAgente } : {}),
    ...(config.autoforge?.prepararAmbiente ? { prepararAmbiente: config.autoforge.prepararAmbiente } : {}),
    supervisor: config.supervisor === true,
    registrarEvento,
    memoriaObsidiana,
  });
  const backups = criarServicoBackups({ db, home: config.home, supervisor: config.supervisor === true });
  app.decorate('servicos', { settings, presets, projetos, regras, catalogo, design, gerador, runner, transmissor, registrarEvento, ideias, eficiencia, cofre, motorIa, chavesIa, chat, copiloto, agenteCodigo, relatorioIa, autoforge, memoriaObsidiana, backups });
  app.addHook('onClose', async () => {
    runner.encerrarTudo();
    motorIa.parar({ silencioso: true });
    await memoriaObsidiana.encerrar();
  });

  app.register(fastifyWebsocket);

  app.register(async function api(instancia) {
    instancia.addHook('onRequest', criarGuarda({ tokenSessao, porta: config.porta, portaDev: config.portaDev }));

    // Zod na saída: toda rota declara schemaSaida. Saída fora do contrato nunca chega ao cliente.
    instancia.addHook('preSerialization', async (request, reply, payload) => {
      if (ehEnvelope(payload)) return payload;
      const schemaSaida = request.routeOptions?.config?.schemaSaida;
      if (!schemaSaida) {
        request.log.error({ rota: request.url }, 'rota sem schemaSaida');
        throw new ErroForge('FORGE_INTERNAL');
      }
      const resultado = schemaSaida.safeParse(payload);
      if (!resultado.success) {
        request.log.error({ rota: request.url, issues: formatarIssues(resultado.error) }, 'saída fora do contrato');
        throw new ErroForge('FORGE_INTERNAL');
      }
      return envelopar(request, resultado.data);
    });

    instancia.setErrorHandler((erro, request, reply) => {
      const tratado = traduzirErro(erro, request.log);
      request.forgeErroCodigo = tratado.codigo;
      reply.code(tratado.status);
      return envelopeDeErro(request, tratado);
    });

    instancia.setNotFoundHandler((request, reply) => {
      const erro = new ErroForge('FORGE_NOT_FOUND');
      reply.code(erro.status);
      return envelopeDeErro(request, erro);
    });

    instancia.register(rotasHealth, { versao, settings, cofre, copiloto });
    instancia.register(rotasCofre, { cofre });
    instancia.register(rotasIa, { motorIa, chavesIa, relatorioIa, memoriaObsidiana });
    instancia.register(rotasChat, { chat });
    instancia.register(rotasCopiloto, { copiloto });
    instancia.register(rotasAgenteCodigo, { agenteCodigo, projetos, settings });
    instancia.register(rotasAutoForge, { autoforge, solicitarEncerramento });
    instancia.register(rotasBackups, { backups, solicitarEncerramento });
    instancia.register(rotasSettings, { settings });
    instancia.register(rotasPresets, { presets });
    instancia.register(rotasProjetos, { projetos, presets, regras, settings });
    instancia.register(rotasRegras, { regras, projetos, presets });
    instancia.register(rotasCatalogo, { catalogo });
    instancia.register(rotasDesign, { design });
    instancia.register(rotasGerador, { gerador, projetos, presets, design, settings });
    instancia.register(rotasRunner, { runner, gerador, projetos, presets, design, settings, transmissor });
    instancia.register(rotasIdeias, { ideias });
    instancia.register(rotasEficiencia, { eficiencia, relatorioIa });
    for (const plugin of pluginsApi) instancia.register(plugin);
  }, { prefix: '/api' });

  // Com dist/ presente, o Fastify serve o front na própria origem. Sem wildcard, para /api/*
  // nunca cair no estático. Rota do front que não é arquivo volta para o index.html (SPA).
  if (pastaDist && fs.existsSync(path.join(pastaDist, 'index.html'))) {
    app.register(fastifyStatic, { root: pastaDist, prefix: '/', wildcard: false });
    app.setNotFoundHandler((request, reply) => {
      const caminho = request.url.split('?')[0];
      const pareceArquivo = /\.[a-z0-9]+$/i.test(caminho);
      if (request.method === 'GET' && !caminho.startsWith('/api') && !pareceArquivo) return reply.sendFile('index.html');
      reply.code(404);
      return { statusCode: 404, mensagem: 'Não encontrado.' };
    });
  }

  memoriaObsidiana.iniciar();
  return app;
}
