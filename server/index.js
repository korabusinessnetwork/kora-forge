import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carregarConfig } from './config.js';
import { prepararHome, gerarTokenDeSessao, lerVersao } from './boot.js';
import { abrirBanco } from './db/conexao.js';
import { migrar } from './db/migrar.js';
import { aplicarRestauracaoPendente, executarBackupDeBoot } from './modules/backup/servico.js';
import { criarRegistradorDeEventos } from './modules/eventos/servico.js';
import { carregarPresetsBuiltin, sincronizarPresets } from './modules/presets/servico.js';
import { carregarRegrasBuiltin, sincronizarRegras } from './modules/regras/servico.js';
import { carregarTemplatesBuiltin } from './modules/gerador/servico.js';
import { construirApp } from './app.js';
import { abrirNoBrowser, apagarPaginaDeAbertura, esperarPorta } from './lib/abrirNoBrowser.js';

const RAIZ = fileURLToPath(new URL('../', import.meta.url));
// --dev (npm run forge): o front vem do Vite, dist/ é ignorado mesmo que exista um build antigo.
const MODO_DEV = process.argv.includes('--dev');

async function iniciar() {
  const config = carregarConfig({ raiz: RAIZ });
  prepararHome(config.home);
  // Sobra de um boot anterior que morreu antes de limpar. O token dela já está morto, mas some.
  apagarPaginaDeAbertura(config.home);
  const caminhoBanco = path.join(config.home, 'forge.db');
  await aplicarRestauracaoPendente({ home: config.home, caminhoBanco });
  const bancoExistia = fs.existsSync(caminhoBanco);
  const db = abrirBanco(caminhoBanco);
  // Pré-migração é obrigatório (falha derruba o boot); o periódico falhando vira só aviso.
  const backupBoot = await executarBackupDeBoot({ db, home: config.home, bancoExistia });
  if (backupBoot.aviso) console.warn(`${backupBoot.aviso.codigo} (${backupBoot.aviso.causa}): ${backupBoot.aviso.mensagem}`);
  const migradas = migrar(db);
  if (backupBoot.aviso) {
    // Fire-and-forget: registrar a falha no histórico nunca pode derrubar o boot.
    const avisarRegistro = () => console.warn('Aviso: não foi possível registrar a falha do backup no histórico.');
    try {
      criarRegistradorDeEventos({ db, log: { warn: avisarRegistro } })(
        'backup.automatico_falhou',
        { codigo: backupBoot.aviso.codigo, causa: backupBoot.aviso.causa },
      );
    } catch { avisarRegistro(); }
  }
  const presets = sincronizarPresets(db, carregarPresetsBuiltin());
  const regras = sincronizarRegras(db, carregarRegrasBuiltin());
  // Template fora do contrato derruba o boot: melhor parar do que gerar projeto quebrado.
  const templates = carregarTemplatesBuiltin();
  const tokenSessao = gerarTokenDeSessao(config.home);
  const versao = lerVersao(RAIZ);
  const pastaDist = MODO_DEV ? null : path.join(RAIZ, 'dist');
  const servindoFront = pastaDist !== null && fs.existsSync(path.join(pastaDist, 'index.html'));

  let encerrando = false;
  const encerrar = async () => {
    if (encerrando) return;
    encerrando = true;
    apagarPaginaDeAbertura(config.home);
    try {
      await app.close();
      db.close();
      process.exit(0);
    } catch (erro) {
      console.error(`FORGE_SHUTDOWN_FAILED: ${erro?.message ?? erro}`);
      process.exit(1);
    }
  };

  const app = construirApp({
    db,
    tokenSessao,
    config,
    versao,
    logger: true,
    pastaDist,
    solicitarEncerramento: () => { void encerrar(); },
  });
  await app.listen({ host: config.host, port: config.porta });

  // O token vai no fragmento da URL: nunca chega ao servidor, nunca entra em log de acesso.
  const url = servindoFront
    ? `http://127.0.0.1:${config.porta}/#token=${tokenSessao}`
    : `http://127.0.0.1:${config.portaDev}/#token=${tokenSessao}`;
  console.log('');
  console.log(`KORA FORGE ${versao}`);
  console.log(`API local:  http://127.0.0.1:${config.porta}/api`);
  if (migradas.length > 0) console.log(`Migrations aplicadas agora: ${migradas.join(', ')}`);
  if (presets.inseridos.length + presets.atualizados.length > 0) console.log(`Presets sincronizados: ${[...presets.inseridos, ...presets.atualizados].join(', ')}`);
  if (regras.inseridas.length + regras.atualizadas.length > 0) console.log(`Regras sincronizadas: ${regras.inseridas.length + regras.atualizadas.length} de ${regras.inseridas.length + regras.atualizadas.length + regras.inalteradas.length}`);
  console.log(`Templates carregados: ${templates.map((t) => t.id).join(', ')}`);
  if (!MODO_DEV && !servindoFront) console.log('Sem dist/: rode npm run build para servir o front daqui, ou npm run forge para desenvolver.');
  console.log('Abra no browser (o link carrega o token de sessão):');
  console.log(`  ${url}`);
  console.log('');

  if (config.abrirBrowser) {
    // Quando o front vem do Vite, ele sobe em paralelo e quase sempre depois da API. Abrir antes
    // disso levaria o usuário a uma porta morta.
    const pronto = servindoFront ? true : await esperarPorta(config.portaDev);
    if (pronto) {
      abrirNoBrowser(url, { home: config.home });
    } else {
      console.log('O dev server não respondeu a tempo. Abra o link acima quando ele subir.');
    }
  }

  process.once('SIGINT', () => { void encerrar(); });
  process.once('SIGTERM', () => { void encerrar(); });
}

iniciar().catch((erro) => {
  if (erro?.code === 'EADDRINUSE') {
    console.error('FORGE_PORT_IN_USE: a porta da API local já está em uso. Feche o outro processo ou mude FORGE_PORT em .env.local.');
  } else if (erro?.codigo) {
    console.error(`${erro.codigo}: ${erro.message}`);
    for (const issue of erro.detalhe?.issues ?? []) console.error(`  ${issue.caminho}: ${issue.mensagem}`);
  } else {
    console.error(`FORGE_INTERNAL: ${erro?.message ?? erro}`);
  }
  process.exit(1);
});
