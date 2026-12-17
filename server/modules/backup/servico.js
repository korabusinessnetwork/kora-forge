import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import Database from 'better-sqlite3';
import { ErroForge } from '../../lib/erro.js';
import { haMigrationsPendentes, listarMigrations, PASTA_MIGRATIONS } from '../../db/migrar.js';
import { interpretarJson, sanitizarPayload } from '../memoriaObsidiana/sanitizar.js';
import { nomeBackupSchema, nomeExportacaoSchema } from './contratos.js';

const ID = /^[a-f0-9]{32}$/;
const PENDENTE = 'restauracao-pendente.json';
const TABELAS = ['settings', 'projects', 'blueprints', 'events', 'vault_entries', 'schema_migrations'];
const INTERVALO_BACKUP = 24 * 60 * 60 * 1000;
// Relógio pode ser ajustado para trás (NTP, fuso, troca de máquina). Até 10 minutos no futuro
// ainda conta como recente; além disso a data é implausível e não pode suspender o backup diário.
const TOLERANCIA_RELOGIO = 10 * 60 * 1000;
export const AVISO_BACKUP_PERIODICO = 'FORGE_BACKUP_PERIODICO_FALHOU';

function falha(mensagem, codigo = 'FORGE_INTERNAL') {
  return new ErroForge(codigo, mensagem);
}

function pastaSegura(home, nome) {
  const raiz = path.resolve(home);
  const stat = fs.lstatSync(raiz);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw falha('Pasta de dados inválida.', 'FORGE_PATH_FORBIDDEN');
  const pasta = path.join(raiz, nome);
  try { fs.mkdirSync(pasta, { mode: 0o700 }); } catch (erro) { if (erro.code !== 'EEXIST') throw erro; }
  const destino = fs.lstatSync(pasta);
  if (!destino.isDirectory() || destino.isSymbolicLink()) throw falha('Pasta de dados inválida.', 'FORGE_PATH_FORBIDDEN');
  return pasta;
}

function arquivoRegular(arquivo) {
  const stat = fs.lstatSync(arquivo);
  if (!stat.isFile() || stat.isSymbolicLink()) throw falha('Arquivo de backup inválido.', 'FORGE_PATH_FORBIDDEN');
  return stat;
}

function idNovo() { return randomBytes(16).toString('hex'); }
function nomeNovo(tipo, extensao) {
  return `${tipo}-${new Date().toISOString().replace(/[-:.]/g, '')}-${idNovo()}.${extensao}`;
}
function instanteBackup(nome) {
  const partes = /^automatico-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z-/.exec(nome);
  if (!partes) return NaN;
  const iso = `${partes[1]}-${partes[2]}-${partes[3]}T${partes[4]}:${partes[5]}:${partes[6]}.${partes[7]}Z`;
  const instante = Date.parse(iso);
  return Number.isFinite(instante) && new Date(instante).toISOString() === iso ? instante : NaN;
}
function hashArquivo(arquivo) {
  const hash = createHash('sha256');
  const fd = fs.openSync(arquivo, 'r');
  const buffer = Buffer.allocUnsafe(64 * 1024);
  try {
    let bytes;
    while ((bytes = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, bytes));
  } finally { fs.closeSync(fd); }
  return hash.digest('hex');
}
function existe(arquivo) {
  try { fs.lstatSync(arquivo); return true; } catch (erro) { if (erro.code === 'ENOENT') return false; throw erro; }
}
function somenteMetadados(valor) {
  if (valor === null || typeof valor === 'boolean' || (typeof valor === 'number' && Number.isFinite(valor))) return valor;
  if (Array.isArray(valor)) return valor.map(somenteMetadados).filter((item) => item !== undefined);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).flatMap(([chave, item]) => {
      const seguro = somenteMetadados(item);
      return seguro === undefined ? [] : [[chave, seguro]];
    }));
  }
  return undefined;
}
function salvarExclusivo(arquivo, conteudo) {
  fs.writeFileSync(arquivo, conteudo, { flag: 'wx', mode: 0o600 });
}
function arquivoBackup(pasta, nome) {
  if (!nomeBackupSchema.safeParse(nome).success) throw falha('Nome de backup inválido.', 'FORGE_VALIDATION');
  const arquivo = path.join(pasta, nome);
  arquivoRegular(arquivo);
  return arquivo;
}
function validarBanco(arquivo) {
  arquivoRegular(arquivo);
  let banco;
  let referencia;
  try {
    banco = new Database(arquivo, { readonly: true, fileMustExist: true });
    const integridade = banco.pragma('integrity_check', { simple: true });
    if (integridade !== 'ok' || banco.pragma('foreign_key_check').length) throw new Error('integridade');
    const tabelas = new Set(banco.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    if (TABELAS.some((tabela) => !tabelas.has(tabela))) throw new Error('schema');
    const disponiveis = listarMigrations().map((nome) => nome.replace(/\.sql$/, ''));
    const aplicadas = banco.prepare('SELECT versao FROM schema_migrations ORDER BY versao').all().map((r) => r.versao);
    if (!aplicadas.length || aplicadas.some((versao, i) => versao !== disponiveis[i])) throw new Error('versao');
    referencia = new Database(':memory:');
    referencia.exec('CREATE TABLE IF NOT EXISTS schema_migrations (versao TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL)');
    for (const versao of aplicadas) referencia.exec(fs.readFileSync(path.join(PASTA_MIGRATIONS, `${versao}.sql`), 'utf8'));
    const objetos = referencia.prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'").all();
    const obterObjeto = banco.prepare('SELECT sql FROM sqlite_master WHERE type = ? AND name = ?');
    const normalizar = (sql) => sql?.replace(/\s+/g, ' ').trim();
    if (objetos.some((objeto) => normalizar(obterObjeto.get(objeto.type, objeto.name)?.sql) !== normalizar(objeto.sql))) throw new Error('schema');
  } catch {
    throw falha('O backup está inválido, incompleto ou é incompatível com esta versão.', 'FORGE_VALIDATION');
  } finally { referencia?.close(); banco?.close(); }
}

async function criarBackup({ db, home, tipo }) {
  let temporario;
  try {
    const pasta = pastaSegura(home, 'backups');
    const nome = nomeNovo(tipo, 'sqlite');
    const destino = path.join(pasta, nome);
    const candidato = path.join(pasta, `.backup-${idNovo()}.sqlite`);
    // O nome aleatório é reservado antes de ser entregue à API online do SQLite.
    salvarExclusivo(candidato, '');
    temporario = candidato;
    await db.backup(temporario);
    validarBanco(temporario);
    fs.renameSync(temporario, destino);
    temporario = null;
    if (tipo === 'automatico') {
      const antigos = fs.readdirSync(pasta)
        .filter((n) => n !== nome && n.startsWith('automatico-') && nomeBackupSchema.safeParse(n).success)
        .map((n) => ({ nome: n, criado: arquivoRegular(path.join(pasta, n)).birthtimeMs }))
        .sort((a, b) => b.criado - a.criado || b.nome.localeCompare(a.nome));
      for (const { nome: antigo } of antigos.slice(4)) {
        const arquivo = path.join(pasta, antigo);
        arquivoRegular(arquivo);
        fs.unlinkSync(arquivo);
      }
    }
    return { nome, tipo, tamanho: arquivoRegular(destino).size };
  } catch (erro) {
    if (erro instanceof ErroForge) throw erro;
    throw falha('Não foi possível criar o backup. O banco original não foi alterado.');
  } finally {
    if (temporario && existe(temporario)) fs.unlinkSync(temporario);
  }
}

export async function criarBackupAutomatico({ db, home }) {
  return criarBackup({ db, home, tipo: 'automatico' });
}

// Pura: decide se o instante de um backup automático ainda vale como recente em relação a "agora".
export function backupRecente(instante, agora) {
  if (!Number.isFinite(instante) || !Number.isFinite(agora)) return false;
  const delta = agora - instante;
  return delta >= -TOLERANCIA_RELOGIO && delta <= INTERVALO_BACKUP;
}

// Banco sem nenhuma migration aplicada (primeiro boot interrompido antes da primeira) não tem
// dados a preservar, e um snapshot dele nunca passaria na validação.
function semMigrationsAplicadas(db) {
  const temRegistro = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get();
  return !temRegistro || !db.prepare('SELECT 1 FROM schema_migrations LIMIT 1').get();
}

export async function criarBackupInicial({ db, home, bancoExistia }) {
  if (!bancoExistia) return null;
  if (semMigrationsAplicadas(db)) return null;
  if (haMigrationsPendentes(db)) return criarBackupAutomatico({ db, home });
  let recentes;
  try {
    const pasta = pastaSegura(home, 'backups');
    const agora = Date.now();
    recentes = fs.readdirSync(pasta)
      .filter((nome) => nome.startsWith('automatico-') && nomeBackupSchema.safeParse(nome).success)
      .some((nome) => {
        arquivoRegular(path.join(pasta, nome));
        return backupRecente(instanteBackup(nome), agora);
      });
  } catch (erro) {
    if (erro instanceof ErroForge) throw erro;
    throw falha('Não foi possível verificar os backups automáticos.');
  }
  return recentes ? null : criarBackupAutomatico({ db, home });
}

// Backup do boot. Com migration pendente o snapshot pré-migração é obrigatório: falha derruba o
// boot (fail-closed). Sem migration pendente é só o backup periódico: falha vira aviso com código
// estável e mensagem sem caminho, e o Forge segue subindo.
export async function executarBackupDeBoot({ db, home, bancoExistia }) {
  const obrigatorio = bancoExistia && !semMigrationsAplicadas(db) && haMigrationsPendentes(db);
  try {
    return { backup: await criarBackupInicial({ db, home, bancoExistia }), aviso: null };
  } catch (erro) {
    if (obrigatorio) throw erro;
    const forge = erro instanceof ErroForge;
    return {
      backup: null,
      aviso: {
        codigo: AVISO_BACKUP_PERIODICO,
        causa: forge ? erro.codigo : 'FORGE_INTERNAL',
        mensagem: forge ? erro.message : 'Não foi possível criar o backup automático.',
      },
    };
  }
}

// Deve ser chamado antes de abrir qualquer conexão; jamais remove WAL/SHM existentes.
export function aplicarRestauracaoPendente({ home, caminhoBanco }) {
  let pasta;
  try {
    pasta = pastaSegura(home, 'backups');
    const registro = path.join(pasta, PENDENTE);
    if (!existe(registro)) return { aplicada: false };
    arquivoRegular(registro);
    const dados = JSON.parse(fs.readFileSync(registro, 'utf8'));
    if (!ID.test(dados.id) || !/^[a-f0-9]{64}$/.test(dados.hash)) throw new Error('registro');
    const destino = path.resolve(caminhoBanco);
    if (destino !== path.join(path.resolve(home), 'forge.db')) throw falha('Caminho do banco inválido.', 'FORGE_PATH_FORBIDDEN');
    if (existe(destino)) arquivoRegular(destino);
    if (existe(`${destino}-wal`) || existe(`${destino}-shm`) || existe(`${destino}-journal`)) {
      throw falha('Feche todas as conexões do banco antes de restaurar.', 'FORGE_CONFLICT');
    }
    const staged = path.join(pasta, `restauracao-${dados.id}.sqlite`);
    if (!existe(staged) && existe(destino) && hashArquivo(destino) === dados.hash) {
      fs.unlinkSync(registro);
      return { aplicada: true };
    }
    arquivoRegular(staged);
    if (hashArquivo(staged) !== dados.hash) throw new Error('hash');
    validarBanco(staged);
    // Rename no mesmo volume troca o arquivo em uma única operação; em erro o original permanece.
    fs.renameSync(staged, destino);
    try {
      fs.unlinkSync(registro);
      return { aplicada: true };
    } catch {
      return { aplicada: true, limpezaPendente: true };
    }
  } catch (erro) {
    if (erro instanceof ErroForge) throw erro;
    throw falha('Não foi possível aplicar a restauração. Verifique o backup e reinicie o Forge.');
  }
}

export function criarServicoBackups({ db, home, supervisor = false }) {
  function listar() {
    try {
      const pasta = pastaSegura(home, 'backups');
      const backups = fs.readdirSync(pasta).filter((nome) => nomeBackupSchema.safeParse(nome).success).sort().reverse().map((nome) => ({
        nome, tipo: nome.startsWith('manual-') ? 'manual' : 'automatico', tamanho: arquivoRegular(path.join(pasta, nome)).size,
      }));
      return { backups, pendente: existe(path.join(pasta, PENDENTE)) };
    } catch (erro) {
      if (erro instanceof ErroForge) throw erro;
      throw falha('Não foi possível listar os backups.');
    }
  }
  function preparar(nome) {
    let staged;
    let criado = false;
    try {
      const pasta = pastaSegura(home, 'backups');
      if (existe(path.join(pasta, PENDENTE))) throw falha('Já existe uma restauração pendente.', 'FORGE_CONFLICT');
      const origem = arquivoBackup(pasta, nome);
      const id = idNovo();
      staged = path.join(pasta, `restauracao-${id}.sqlite`);
      fs.copyFileSync(origem, staged, fs.constants.COPYFILE_EXCL);
      criado = true;
      validarBanco(staged);
      salvarExclusivo(path.join(pasta, `plano-${id}.json`), JSON.stringify({ nome, hash: hashArquivo(staged) }));
      return { id, nome };
    } catch (erro) {
      if (criado && existe(staged)) fs.unlinkSync(staged);
      if (erro instanceof ErroForge) throw erro;
      throw falha('Não foi possível preparar a restauração.');
    }
  }
  async function confirmar(id) {
    let registroCriado = null;
    try {
      if (!ID.test(id)) throw falha('Plano inválido.', 'FORGE_VALIDATION');
      const pasta = pastaSegura(home, 'backups');
      const plano = path.join(pasta, `plano-${id}.json`);
      const staged = path.join(pasta, `restauracao-${id}.sqlite`);
      arquivoRegular(plano);
      arquivoRegular(staged);
      const dados = JSON.parse(fs.readFileSync(plano, 'utf8'));
      if (!/^[a-f0-9]{64}$/.test(dados.hash) || hashArquivo(staged) !== dados.hash) throw new Error('hash');
      validarBanco(staged);
      const registro = path.join(pasta, PENDENTE);
      if (existe(registro)) throw falha('Já existe uma restauração pendente.', 'FORGE_CONFLICT');
      await criarBackupAutomatico({ db, home });
      if (hashArquivo(staged) !== dados.hash) throw new Error('hash');
      validarBanco(staged);
      salvarExclusivo(registro, JSON.stringify({ id, hash: dados.hash }));
      registroCriado = registro;
      if (supervisor) {
        const pastaSupervisor = pastaSegura(home, 'autoforge');
        const marcador = path.join(pastaSupervisor, 'reiniciar');
        if (existe(marcador)) arquivoRegular(marcador);
        else salvarExclusivo(marcador, new Date().toISOString());
      }
      return { pendente: true, reinicioAutomatico: supervisor };
    } catch (erro) {
      if (registroCriado) fs.unlinkSync(registroCriado);
      if (erro instanceof ErroForge) throw erro;
      if (erro.code === 'EEXIST') throw falha('Já existe uma restauração pendente.', 'FORGE_CONFLICT');
      throw falha('Não foi possível confirmar a restauração. O banco original não foi alterado.');
    }
  }
  async function exportarEventos() {
    let arquivo;
    let criado = false;
    try {
      const pasta = pastaSegura(home, 'backups');
      const nome = nomeNovo('eventos', 'jsonl');
      arquivo = path.join(pasta, nome);
      const handle = await fs.promises.open(arquivo, 'wx', 0o600);
      criado = true;
      let total = 0;
      try {
        const ultimo = db.prepare('SELECT MAX(id) AS id FROM events').get().id;
        const primeiraPagina = db.prepare('SELECT id, nome, ts, payload_json FROM events WHERE id <= ? ORDER BY id ASC LIMIT 256');
        const pagina = db.prepare('SELECT id, nome, ts, payload_json FROM events WHERE id > ? AND id <= ? ORDER BY id ASC LIMIT 256');
        let cursor = null;
        while (ultimo !== null) {
          const eventos = cursor === null ? primeiraPagina.all(ultimo) : pagina.all(cursor, ultimo);
          if (!eventos.length) break;
          const linhas = eventos.map((evento) => {
            // Strings históricas podem conter valores de cofre arbitrários não detectáveis por regex.
            const payload = evento.payload_json === null ? null : somenteMetadados(sanitizarPayload(interpretarJson(evento.payload_json)));
            return JSON.stringify({ versao: 1, id: evento.id, nome: /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(evento.nome) ? evento.nome : 'evento.redigido', ts: /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(evento.ts) ? evento.ts : null, payload });
          });
          await handle.writeFile(`${linhas.join('\n')}\n`);
          cursor = eventos[eventos.length - 1].id;
          total += eventos.length;
        }
      } finally { await handle.close(); }
      return { arquivo: nome, total };
    } catch {
      if (criado && existe(arquivo)) fs.unlinkSync(arquivo);
      throw falha('Não foi possível exportar os eventos. O histórico permanece intacto.');
    }
  }
  function abrirExportacao(nome) {
    if (!nomeExportacaoSchema.safeParse(nome).success) throw falha('Nome de exportação inválido.', 'FORGE_VALIDATION');
    const pasta = pastaSegura(home, 'backups');
    const arquivo = path.join(pasta, nome);
    if (!existe(arquivo)) throw falha('Exportação não encontrada.', 'FORGE_NOT_FOUND');
    arquivoRegular(arquivo);
    return fs.createReadStream(arquivo);
  }
  return { listar, criarManual: () => criarBackup({ db, home, tipo: 'manual' }), preparar, confirmar, exportarEventos, abrirExportacao };
}
