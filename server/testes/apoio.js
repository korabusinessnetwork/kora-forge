import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { abrirBanco } from '../db/conexao.js';
import { migrar } from '../db/migrar.js';
import { construirApp } from '../app.js';
import { carregarPresetsBuiltin, sincronizarPresets } from '../modules/presets/servico.js';
import { carregarRegrasBuiltin, sincronizarRegras } from '../modules/regras/servico.js';

export const TOKEN_TESTE = 'a'.repeat(64);

export function criarPastaTemporaria(prefixo = 'kora-forge-teste-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefixo));
}

export function criarAppDeTeste({ pluginsApi = [], config: extra = {}, pastaDist = null, solicitarEncerramento = () => {} } = {}) {
  const home = criarPastaTemporaria();
  const db = abrirBanco(':memory:');
  migrar(db);
  sincronizarPresets(db, carregarPresetsBuiltin());
  sincronizarRegras(db, carregarRegrasBuiltin());
  const config = {
    host: '127.0.0.1',
    porta: 7337,
    portaDev: 5173,
    home,
    workspacePadrao: null,
    copilotoLigado: false,
    copilotoTetoUsdPadrao: 5,
    ...extra,
  };
  const app = construirApp({ db, tokenSessao: TOKEN_TESTE, config, versao: '0.0.0-teste', logger: false, pluginsApi, pastaDist, solicitarEncerramento });
  const cabecalhos = {
    host: '127.0.0.1:7337',
    'x-forge-token': TOKEN_TESTE,
    origin: 'http://127.0.0.1:5173',
  };
  const fechar = async () => {
    await app.close();
    db.close();
    fs.rmSync(home, { recursive: true, force: true });
  };
  return { app, db, home, config, cabecalhos, fechar };
}

// Apagar pasta que um processo ainda segura dá EPERM no Windows, e o processo do runner morre
// alguns milissegundos depois do pedido, porque matar árvore é assíncrono (R-12). As retentativas
// síncronas do `fs.rmSync` não cedem tempo ao sistema; esperar de verdade entre as tentativas cede.
export async function apagarQuandoLiberar(caminho, tentativas = 30, esperaMs = 100) {
  for (let i = 0; i < tentativas; i += 1) {
    try {
      fs.rmSync(caminho, { recursive: true, force: true });
      return true;
    } catch (erro) {
      if (i === tentativas - 1) throw erro;
      await new Promise((resolver) => setTimeout(resolver, esperaMs));
    }
  }
  return false;
}
