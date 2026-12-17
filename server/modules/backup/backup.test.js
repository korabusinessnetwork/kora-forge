import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Database from 'better-sqlite3';
import { abrirBanco } from '../../db/conexao.js';
import { listarMigrations, migrar, PASTA_MIGRATIONS } from '../../db/migrar.js';
import { criarAppDeTeste } from '../../testes/apoio.js';
import { criarServicoCofre } from '../cofre/servico.js';
import { PARAMETROS_SCRYPT_TESTE } from '../cofre/cripto.js';
import {
  AVISO_BACKUP_PERIODICO, aplicarRestauracaoPendente, backupRecente, criarBackupAutomatico, criarBackupInicial,
  criarServicoBackups, executarBackupDeBoot,
} from './servico.js';

let home;
let db;
let ctx;
const segredo = 'segredo-arbitrario-sem-formato-conhecido';
const agora = '2026-12-14T00:00:00.000Z';

beforeEach(() => {
  home = fs.mkdtempSync(path.join(process.cwd(), 'backup-teste-'));
  db = abrirBanco(path.join(home, 'forge.db'));
  migrar(db);
});
afterEach(async () => {
  vi.restoreAllMocks();
  if (ctx) await ctx.fechar();
  ctx = null;
  if (db?.open) db.close();
  fs.rmSync(home, { recursive: true, force: true });
});

const HORA = 60 * 60 * 1000;

// Garante instantes distintos entre backups para a ordem de criação ser inequívoca.
async function esperarRelogio() {
  const inicio = Date.now();
  while (Date.now() - inicio < 3) await new Promise((resolve) => setTimeout(resolve, 1));
}

function abrirBancoAntigo() {
  db.close();
  const pastaMigrations = path.join(home, 'migrations-antigas');
  fs.mkdirSync(pastaMigrations);
  for (const nome of listarMigrations().slice(0, -1)) {
    fs.copyFileSync(path.join(PASTA_MIGRATIONS, nome), path.join(pastaMigrations, nome));
  }
  db = abrirBanco(path.join(home, 'antigo.db'));
  migrar(db, pastaMigrations);
}

function preencher() {
  db.prepare("INSERT INTO settings VALUES ('exemplo', 'valor', ?)").run(agora);
  db.prepare("INSERT INTO presets (id,nome,categoria,origem,payload_json,criado_em,atualizado_em) VALUES ('p','Preset','teste','custom','{}',?,?)").run(agora, agora);
  db.prepare("INSERT INTO projects (id,nome,slug,preset_id,preset_versao,criado_em,atualizado_em) VALUES ('p1','Projeto','projeto','p',1,?,?)").run(agora, agora);
  db.prepare("INSERT INTO blueprints (id,project_id,versao,payload_json,criado_em) VALUES ('b1','p1',1,'{}',?)").run(agora);
  db.prepare("INSERT INTO events (nome,project_id,payload_json,ts) VALUES ('projeto.criado','p1',?,?)").run(JSON.stringify({ resumo: segredo, total: 3, atualizarPrograma: true }), agora);
  db.prepare("INSERT INTO api_templates (id,provider,nome,payload_json,criado_em) VALUES ('t','teste','Teste','{}',?)").run(agora);
  db.prepare("INSERT INTO api_connections (id,template_id,alias,criado_em,atualizado_em) VALUES ('c','t','alias',?,?)").run(agora, agora);
  const cofre = criarServicoCofre({ db, home, parametros: PARAMETROS_SCRYPT_TESTE });
  cofre.criar('senha-mestre-forte');
  cofre.guardar('c', 'CHAVE', segredo);
}

describe('backup e restauração', () => {
  it('copia WAL e restaura projetos, blueprints, settings, eventos e cofre sem expor segredo', async () => {
    preencher();
    const servico = criarServicoBackups({ db, home });
    const backup = await servico.criarManual();
    expect(JSON.stringify(backup)).not.toContain(segredo);
    db.prepare("DELETE FROM blueprints").run();
    db.prepare("DELETE FROM settings").run();
    db.prepare("INSERT INTO settings VALUES ('antes-restauracao', 'preservado', ?)").run(agora);
    const plano = servico.preparar(backup.nome);
    expect(JSON.stringify(plano)).not.toContain(segredo);
    expect(await servico.confirmar(plano.id)).toEqual({ pendente: true, reinicioAutomatico: false });
    const automatico = servico.listar().backups.find((item) => item.tipo === 'automatico');
    const ponto = new Database(path.join(home, 'backups', automatico.nome), { readonly: true });
    expect(ponto.prepare("SELECT valor FROM settings WHERE chave = 'antes-restauracao'").get().valor).toBe('preservado');
    ponto.close();
    db.close();
    expect(aplicarRestauracaoPendente({ home, caminhoBanco: path.join(home, 'forge.db') })).toEqual({ aplicada: true });
    db = abrirBanco(path.join(home, 'forge.db'));
    for (const tabela of ['projects', 'blueprints', 'settings', 'events', 'vault_entries']) {
      expect(db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get().n).toBeGreaterThan(0);
    }
    const cofre = criarServicoCofre({ db, home, parametros: PARAMETROS_SCRYPT_TESTE });
    cofre.destrancar('senha-mestre-forte');
    expect(cofre.ler('c', 'CHAVE')).toBe(segredo);
  });

  it('retém exatamente os cinco automáticos mais recentes sem apagar manuais', async () => {
    const servico = criarServicoBackups({ db, home });
    const manual = await servico.criarManual();
    const criados = [];
    for (let i = 0; i < 6; i += 1) {
      await esperarRelogio();
      criados.push((await criarBackupAutomatico({ db, home })).nome);
    }
    const lista = servico.listar().backups;
    const automaticos = lista.filter((item) => item.tipo === 'automatico').map((item) => item.nome);
    expect([...automaticos].sort()).toEqual(criados.slice(1).sort());
    expect(fs.existsSync(path.join(home, 'backups', criados[0]))).toBe(false);
    expect(lista.some((item) => item.nome === manual.nome)).toBe(true);
    await esperarRelogio();
    await servico.confirmar(servico.preparar(manual.nome).id);
    const aposRestauracao = servico.listar().backups;
    const automaticosApos = aposRestauracao.filter((item) => item.tipo === 'automatico').map((item) => item.nome);
    expect(automaticosApos).toHaveLength(5);
    expect(automaticosApos).not.toContain(criados[1]);
    expect(fs.existsSync(path.join(home, 'backups', criados[1]))).toBe(false);
    expect(aposRestauracao.some((item) => item.nome === manual.nome)).toBe(true);
  });

  it('considera recente só o backup entre 10 minutos no futuro e 24 horas no passado', () => {
    const instante = Date.parse(agora);
    expect(backupRecente(instante, instante)).toBe(true);
    expect(backupRecente(instante - 24 * HORA, instante)).toBe(true);
    expect(backupRecente(instante - 24 * HORA - 1, instante)).toBe(false);
    expect(backupRecente(instante + 10 * 60 * 1000, instante)).toBe(true);
    expect(backupRecente(instante + 10 * 60 * 1000 + 1, instante)).toBe(false);
    expect(backupRecente(instante + 24 * HORA, instante)).toBe(false);
    expect(backupRecente(NaN, instante)).toBe(false);
  });

  it('faz backup inicial somente para banco existente sem backup recente e ignora data futura implausível', async () => {
    const servico = criarServicoBackups({ db, home });
    const inicial = () => criarBackupInicial({ db, home, bancoExistia: true });
    const automaticos = () => servico.listar().backups.filter((item) => item.tipo === 'automatico');
    expect(await criarBackupInicial({ db, home, bancoExistia: false })).toBeNull();
    expect(servico.listar().backups).toHaveLength(0);
    await servico.criarManual();
    const backup = await inicial();
    expect(backup.tipo).toBe('automatico');
    expect(await inicial()).toBeNull();
    const pasta = path.join(home, 'backups');
    const agoraMs = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(agoraMs);
    const renomear = (nome, instante) => {
      const timestamp = new Date(instante).toISOString().replace(/[-:.]/g, '');
      const novo = nome.replace(/\d{8}T\d{9}Z/, timestamp);
      fs.renameSync(path.join(pasta, nome), path.join(pasta, novo));
      return novo;
    };
    // Dentro da tolerância de relógio ainda conta como recente.
    const proximo = renomear(backup.nome, agoraMs + 10 * 60 * 1000);
    expect(await inicial()).toBeNull();
    // Um dia no futuro é implausível: não suspende o backup diário.
    const futuro = renomear(proximo, agoraMs + 24 * HORA);
    const novo = await inicial();
    expect(novo.tipo).toBe('automatico');
    // O backup recém-criado passa a valer: sem duplicação a cada boot.
    expect(await inicial()).toBeNull();
    expect(await inicial()).toBeNull();
    expect(automaticos()).toHaveLength(2);
    fs.unlinkSync(path.join(pasta, novo.nome));
    const limite = renomear(futuro, agoraMs - 24 * HORA);
    expect(await inicial()).toBeNull();
    renomear(limite, agoraMs - 24 * HORA - 1);
    expect((await inicial()).tipo).toBe('automatico');
    expect(automaticos()).toHaveLength(2);
  });

  it('não faz backup de banco sem nenhuma migration aplicada (primeiro boot interrompido)', async () => {
    db.close();
    db = abrirBanco(path.join(home, 'vazio.db'));
    expect(await criarBackupInicial({ db, home, bancoExistia: true })).toBeNull();
    expect(await executarBackupDeBoot({ db, home, bancoExistia: true })).toEqual({ backup: null, aviso: null });
    db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (versao TEXT PRIMARY KEY, aplicada_em TEXT NOT NULL)');
    expect(await criarBackupInicial({ db, home, bancoExistia: true })).toBeNull();
    expect(await executarBackupDeBoot({ db, home, bancoExistia: true })).toEqual({ backup: null, aviso: null });
    expect(fs.existsSync(path.join(home, 'backups')) ? fs.readdirSync(path.join(home, 'backups')) : []).toHaveLength(0);
    migrar(db);
    expect(db.prepare('SELECT COUNT(*) n FROM schema_migrations').get().n).toBe(listarMigrations().length);
  });

  it('falha do backup periódico no boot vira aviso sem caminho e não derruba o boot', async () => {
    vi.spyOn(db, 'backup').mockRejectedValue(new Error(`falha em ${home}`));
    const resultado = await executarBackupDeBoot({ db, home, bancoExistia: true });
    expect(resultado.backup).toBeNull();
    expect(resultado.aviso).toEqual({
      codigo: AVISO_BACKUP_PERIODICO,
      causa: 'FORGE_INTERNAL',
      mensagem: expect.any(String),
    });
    expect(JSON.stringify(resultado)).not.toContain(home);
    expect(fs.readdirSync(path.join(home, 'backups'))).toHaveLength(0);
  });

  it('boot sem falha devolve o backup periódico sem aviso', async () => {
    const resultado = await executarBackupDeBoot({ db, home, bancoExistia: true });
    expect(resultado.aviso).toBeNull();
    expect(resultado.backup.tipo).toBe('automatico');
  });

  it('falha do backup pré-migração obrigatório derruba o boot', async () => {
    abrirBancoAntigo();
    vi.spyOn(db, 'backup').mockRejectedValue(new Error('falha simulada'));
    await expect(executarBackupDeBoot({ db, home, bancoExistia: true })).rejects.toMatchObject({ codigo: 'FORGE_INTERNAL' });
  });

  it('mantém backup pré-migração obrigatório mesmo com backup recente', async () => {
    abrirBancoAntigo();
    await criarBackupAutomatico({ db, home });
    const antes = criarServicoBackups({ db, home }).listar().backups;
    const backup = await criarBackupInicial({ db, home, bancoExistia: true });
    expect(backup.tipo).toBe('automatico');
    expect(criarServicoBackups({ db, home }).listar().backups).toHaveLength(antes.length + 1);
  });

  it('recusa arquivo corrompido, traversal e backup adulterado sem mudar o banco', async () => {
    preencher();
    const servico = criarServicoBackups({ db, home });
    const backup = await servico.criarManual();
    expect(() => servico.preparar('../forge.db')).toThrow(expect.objectContaining({ codigo: 'FORGE_VALIDATION' }));
    const plano = servico.preparar(backup.nome);
    fs.writeFileSync(path.join(home, 'backups', `restauracao-${plano.id}.sqlite`), 'corrompido');
    await expect(servico.confirmar(plano.id)).rejects.toThrow();
    expect(db.prepare('SELECT count(*) n FROM projects').get().n).toBe(1);
    expect(servico.listar().pendente).toBe(false);
    fs.writeFileSync(path.join(home, 'backups', backup.nome), 'corrompido');
    expect(() => servico.preparar(backup.nome)).toThrow(expect.objectContaining({ codigo: 'FORGE_VALIDATION' }));
  });

  it('recusa schema incompatível mesmo quando a integridade SQLite está correta', async () => {
    const servico = criarServicoBackups({ db, home });
    const backup = await servico.criarManual();
    const copia = abrirBanco(path.join(home, 'backups', backup.nome));
    copia.exec('DROP TABLE blueprints');
    copia.close();
    expect(() => servico.preparar(backup.nome)).toThrow(expect.objectContaining({ codigo: 'FORGE_VALIDATION' }));
    expect(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name = 'blueprints'").get().n).toBe(1);
  });

  it('não restaura com WAL ou SHM remanescente e permite nova tentativa', async () => {
    const servico = criarServicoBackups({ db, home });
    const backup = await servico.criarManual();
    await servico.confirmar(servico.preparar(backup.nome).id);
    db.close();
    const caminho = path.join(home, 'forge.db');
    const antes = fs.readFileSync(caminho);
    fs.writeFileSync(`${caminho}-wal`, 'ocupado');
    expect(() => aplicarRestauracaoPendente({ home, caminhoBanco: caminho })).toThrow(expect.objectContaining({ codigo: 'FORGE_CONFLICT' }));
    expect(fs.readFileSync(caminho)).toEqual(antes);
    fs.unlinkSync(`${caminho}-wal`);
    expect(aplicarRestauracaoPendente({ home, caminhoBanco: caminho }).aplicada).toBe(true);
  });

  it('exporta JSONL ordenado e saneado, sem alterar eventos nem divulgar payload sensível', async () => {
    preencher();
    db.prepare("INSERT INTO events (nome,payload_json,ts) VALUES ('teste.criado',NULL,?)").run(agora);
    const antes = db.prepare('SELECT * FROM events ORDER BY id').all();
    const resultado = await criarServicoBackups({ db, home }).exportarEventos();
    const conteudo = fs.readFileSync(path.join(home, 'backups', resultado.arquivo), 'utf8');
    const linhas = conteudo.trim().split('\n').map(JSON.parse);
    expect(conteudo).not.toContain(segredo);
    expect(linhas.map((l) => l.id)).toEqual(antes.map((l) => l.id));
    expect(linhas[0]).toMatchObject({ versao: 1, payload: { total: 3, atualizarPrograma: true } });
    expect(linhas[0].payload).toEqual({ total: 3, atualizarPrograma: true });
    expect(linhas[1].payload).toBeNull();
    expect(db.prepare('SELECT * FROM events ORDER BY id').all()).toEqual(antes);
  });

  it('falha de exportação informa erro e preserva eventos', async () => {
    preencher();
    const servico = criarServicoBackups({ db, home });
    const antes = db.prepare('SELECT COUNT(*) n FROM events').get().n;
    db.close();
    await expect(servico.exportarEventos()).rejects.toMatchObject({ codigo: 'FORGE_INTERNAL' });
    db = abrirBanco(path.join(home, 'forge.db'));
    expect(db.prepare('SELECT COUNT(*) n FROM events').get().n).toBe(antes);
    expect(fs.readdirSync(path.join(home, 'backups')).filter((nome) => nome.endsWith('.jsonl'))).toHaveLength(0);
  });
});

describe('plugin de rotas', () => {
  it('exige guarda, confirmação e só solicita encerramento após resposta confirmada', async () => {
    const encerrar = vi.fn();
    ctx = criarAppDeTeste({ config: { supervisor: true }, solicitarEncerramento: encerrar });
    const post = (url, payload, headers = ctx.cabecalhos) => ctx.app.inject({ method: 'POST', url, payload, headers });
    expect((await post('/api/backups', { confirmado: true }, { host: '127.0.0.1:7337' })).statusCode).toBe(401);
    expect((await post('/api/backups', {})).statusCode).toBe(400);
    const criado = await post('/api/backups', { confirmado: true });
    expect(criado.statusCode).toBe(201);
    const plano = await post('/api/backups/restauracao/preparar', { nome: criado.json().data.nome });
    expect((await post('/api/backups/restauracao/confirmar', { id: plano.json().data.id, confirmado: false })).statusCode).toBe(400);
    expect(fs.readdirSync(path.join(ctx.home, 'backups')).filter((nome) => nome.startsWith('automatico-'))).toHaveLength(0);
    const resposta = await post('/api/backups/restauracao/confirmar', { id: plano.json().data.id, confirmado: true });
    expect(resposta.statusCode).toBe(202);
    await new Promise((resolve) => setImmediate(resolve));
    expect(encerrar).toHaveBeenCalledOnce();
    expect(fs.existsSync(path.join(ctx.home, 'autoforge', 'reiniciar'))).toBe(true);
  });

  it('não agenda restauração nem reinício quando o snapshot falha e permite repetir', async () => {
    const encerrar = vi.fn();
    ctx = criarAppDeTeste({ config: { supervisor: true }, solicitarEncerramento: encerrar });
    const post = (url, payload) => ctx.app.inject({ method: 'POST', url, payload, headers: ctx.cabecalhos });
    const criado = await post('/api/backups', { confirmado: true });
    const plano = await post('/api/backups/restauracao/preparar', { nome: criado.json().data.nome });
    const falhaBackup = vi.spyOn(ctx.db, 'backup').mockRejectedValue(new Error('falha simulada'));
    const payload = { id: plano.json().data.id, confirmado: true };
    const resposta = await post('/api/backups/restauracao/confirmar', payload);
    expect(resposta.statusCode).toBe(500);
    expect(fs.existsSync(path.join(ctx.home, 'backups', 'restauracao-pendente.json'))).toBe(false);
    expect(fs.existsSync(path.join(ctx.home, 'autoforge', 'reiniciar'))).toBe(false);
    expect(encerrar).not.toHaveBeenCalled();
    falhaBackup.mockRestore();
    expect((await post('/api/backups/restauracao/confirmar', payload)).statusCode).toBe(202);
  });

  it('baixa somente exportações JSONL existentes e validadas', async () => {
    ctx = criarAppDeTeste();
    ctx.db.prepare("INSERT INTO events (nome,payload_json,ts) VALUES ('projeto.criado','{}',?)").run(agora);
    const exportado = await ctx.app.inject({
      method: 'POST',
      url: '/api/backups/eventos/exportar',
      payload: { confirmado: true },
      headers: ctx.cabecalhos,
    });
    expect(exportado.statusCode).toBe(201);
    const nome = exportado.json().data.arquivo;
    const download = await ctx.app.inject({
      method: 'GET',
      url: `/api/backups/eventos/${nome}`,
      headers: ctx.cabecalhos,
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toContain('application/x-ndjson');
    expect(download.body.split('\n').filter(Boolean).map(JSON.parse).some((evento) => evento.nome === 'projeto.criado')).toBe(true);
    const ausente = await ctx.app.inject({
      method: 'GET',
      url: `/api/backups/eventos/${'eventos-20261214T000000000Z-' + 'a'.repeat(32)}.jsonl`,
      headers: ctx.cabecalhos,
    });
    expect(ausente.statusCode).toBe(404);
  });
});
