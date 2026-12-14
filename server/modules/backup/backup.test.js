import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirBanco } from '../../db/conexao.js';
import { migrar } from '../../db/migrar.js';
import { criarAppDeTeste } from '../../testes/apoio.js';
import { criarServicoCofre } from '../cofre/servico.js';
import { PARAMETROS_SCRYPT_TESTE } from '../cofre/cripto.js';
import { aplicarRestauracaoPendente, criarBackupAutomatico, criarServicoBackups } from './servico.js';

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
  if (ctx) await ctx.fechar();
  ctx = null;
  if (db?.open) db.close();
  fs.rmSync(home, { recursive: true, force: true });
});

function preencher() {
  db.prepare("INSERT INTO settings VALUES ('exemplo', 'valor', ?)").run(agora);
  db.prepare("INSERT INTO presets (id,nome,categoria,origem,payload_json,criado_em,atualizado_em) VALUES ('p','Preset','teste','custom','{}',?,?)").run(agora, agora);
  db.prepare("INSERT INTO projects (id,nome,slug,preset_id,preset_versao,criado_em,atualizado_em) VALUES ('p1','Projeto','projeto','p',1,?,?)").run(agora, agora);
  db.prepare("INSERT INTO blueprints (id,project_id,versao,payload_json,criado_em) VALUES ('b1','p1',1,'{}',?)").run(agora);
  db.prepare("INSERT INTO events (nome,project_id,payload_json,ts) VALUES ('projeto.criado','p1',?,?)").run(JSON.stringify({ resumo: segredo, total: 3 }), agora);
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
    const plano = servico.preparar(backup.nome);
    expect(JSON.stringify(plano)).not.toContain(segredo);
    expect(servico.confirmar(plano.id)).toEqual({ pendente: true, reinicioAutomatico: false });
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

  it('retém cinco automáticos sem apagar manuais', async () => {
    const servico = criarServicoBackups({ db, home });
    const manual = await servico.criarManual();
    for (let i = 0; i < 6; i += 1) await criarBackupAutomatico({ db, home });
    const lista = servico.listar().backups;
    expect(lista.filter((item) => item.tipo === 'automatico')).toHaveLength(5);
    expect(lista.some((item) => item.nome === manual.nome)).toBe(true);
  });

  it('recusa arquivo corrompido, traversal e backup adulterado sem mudar o banco', async () => {
    preencher();
    const servico = criarServicoBackups({ db, home });
    const backup = await servico.criarManual();
    expect(() => servico.preparar('../forge.db')).toThrow(expect.objectContaining({ codigo: 'FORGE_VALIDATION' }));
    const plano = servico.preparar(backup.nome);
    fs.writeFileSync(path.join(home, 'backups', `restauracao-${plano.id}.sqlite`), 'corrompido');
    expect(() => servico.confirmar(plano.id)).toThrow();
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
    servico.confirmar(servico.preparar(backup.nome).id);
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
    expect(linhas[0]).toMatchObject({ versao: 1, payload: { total: 3 } });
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
    const resposta = await post('/api/backups/restauracao/confirmar', { id: plano.json().data.id, confirmado: true });
    expect(resposta.statusCode).toBe(202);
    await new Promise((resolve) => setImmediate(resolve));
    expect(encerrar).toHaveBeenCalledOnce();
    expect(fs.existsSync(path.join(ctx.home, 'autoforge', 'reiniciar'))).toBe(true);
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
