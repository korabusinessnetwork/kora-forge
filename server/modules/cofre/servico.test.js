import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { abrirBanco } from '../../db/conexao.js';
import { migrar } from '../../db/migrar.js';
import { criarPastaTemporaria } from '../../testes/apoio.js';
import { criarRegistradorDeEventos } from '../eventos/servico.js';
import { PARAMETROS_SCRYPT_TESTE } from './cripto.js';
import { criarServicoCofre } from './servico.js';

let db;
let home;
let cofre;

function novaConexao(id = 'conn-1') {
  const agora = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO api_templates (id, provider, nome, payload_json, criado_em) VALUES ('tpl', 'teste', 'Teste', '{}', ?)").run(agora);
  db.prepare("INSERT INTO api_connections (id, template_id, alias, criado_em, atualizado_em) VALUES (?, 'tpl', ?, ?, ?)").run(id, `alias-${id}`, agora, agora);
  return id;
}

const codigo = (codigoEsperado) => expect.objectContaining({ codigo: codigoEsperado });

beforeEach(() => {
  db = abrirBanco(':memory:');
  migrar(db);
  home = criarPastaTemporaria('kora-forge-cofre-');
  cofre = criarServicoCofre({ db, home, registrarEvento: criarRegistradorDeEventos({ db }), parametros: PARAMETROS_SCRYPT_TESTE });
});
afterEach(() => {
  db.close();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('ciclo de vida do cofre', () => {
  it('nasce ausente, fica destrancado ao criar e grava só o cabeçalho no vault.bin', () => {
    expect(cofre.estado()).toBe('ausente');
    cofre.criar('senha-mestre-forte');
    expect(cofre.estado()).toBe('destrancado');
    const bruto = fs.readFileSync(path.join(home, 'vault.bin'), 'utf8');
    expect(bruto).not.toContain('senha-mestre-forte');
    expect(JSON.parse(bruto).versao).toBe(1);
  });

  it('recusa senha curta com FORGE_VALIDATION', () => {
    expect(() => cofre.criar('curta')).toThrow(codigo('FORGE_VALIDATION'));
    expect(cofre.estado()).toBe('ausente');
  });

  it('criar de novo devolve FORGE_VAULT_EXISTE e não sobrescreve o vault.bin', () => {
    cofre.criar('senha-mestre-forte');
    const antes = fs.readFileSync(path.join(home, 'vault.bin'), 'utf8');
    expect(() => cofre.criar('outra-senha-forte')).toThrow(codigo('FORGE_VAULT_EXISTE'));
    expect(fs.readFileSync(path.join(home, 'vault.bin'), 'utf8')).toBe(antes);
  });

  it('trancar descarta a chave e destrancar com a senha certa volta a abrir', () => {
    cofre.criar('senha-mestre-forte');
    cofre.trancar();
    expect(cofre.estado()).toBe('trancado');
    cofre.destrancar('senha-mestre-forte');
    expect(cofre.estado()).toBe('destrancado');
  });

  it('senha errada devolve FORGE_VAULT_SENHA e continua trancado', () => {
    cofre.criar('senha-mestre-forte');
    cofre.trancar();
    expect(() => cofre.destrancar('senha-errada-123')).toThrow(codigo('FORGE_VAULT_SENHA'));
    expect(cofre.estado()).toBe('trancado');
  });

  it('um novo serviço (Forge reiniciado) encontra o cofre trancado', () => {
    cofre.criar('senha-mestre-forte');
    const outro = criarServicoCofre({ db, home, parametros: PARAMETROS_SCRYPT_TESTE });
    expect(outro.estado()).toBe('trancado');
  });

  it('vault.bin corrompido fica trancado e destrancar falha com FORGE_VAULT_SENHA', () => {
    fs.writeFileSync(path.join(home, 'vault.bin'), 'lixo');
    expect(cofre.estado()).toBe('trancado');
    expect(() => cofre.destrancar('senha-mestre-forte')).toThrow(codigo('FORGE_VAULT_SENHA'));
  });

  it('destrancar sem cofre criado devolve FORGE_VAULT_LOCKED', () => {
    expect(() => cofre.destrancar('senha-mestre-forte')).toThrow(codigo('FORGE_VAULT_LOCKED'));
  });

  it('registra cofre.criado, cofre.trancado e cofre.destrancado sem payload sensível', () => {
    cofre.criar('senha-mestre-forte');
    cofre.trancar();
    cofre.destrancar('senha-mestre-forte');
    const eventos = db.prepare("SELECT nome, payload_json FROM events WHERE nome LIKE 'cofre.%' ORDER BY id").all();
    expect(eventos.map((e) => e.nome)).toEqual(['cofre.criado', 'cofre.trancado', 'cofre.destrancado']);
    expect(JSON.stringify(eventos)).not.toContain('senha-mestre-forte');
  });
});

describe('segredos', () => {
  beforeEach(() => cofre.criar('senha-mestre-forte'));

  it('guarda cifrado em vault_entries e lê de volta', () => {
    const conn = novaConexao();
    cofre.guardar(conn, 'GROQ_API_KEY', 'gsk_valor_secreto');
    const linha = db.prepare('SELECT * FROM vault_entries').get();
    expect(Buffer.from(linha.ciphertext).toString('utf8')).not.toContain('gsk_valor_secreto');
    expect(cofre.ler(conn, 'GROQ_API_KEY')).toBe('gsk_valor_secreto');
  });

  it('guardar de novo a mesma chave substitui o valor', () => {
    const conn = novaConexao();
    cofre.guardar(conn, 'K', 'v1');
    cofre.guardar(conn, 'K', 'v2');
    expect(cofre.ler(conn, 'K')).toBe('v2');
    expect(db.prepare('SELECT COUNT(*) n FROM vault_entries').get().n).toBe(1);
  });

  it('lista só os nomes das chaves, nunca valores', () => {
    const conn = novaConexao();
    cofre.guardar(conn, 'K1', 'segredo-1');
    cofre.guardar(conn, 'K2', 'segredo-2');
    expect(cofre.listarChaves(conn)).toEqual(['K1', 'K2']);
  });

  it('remove o segredo', () => {
    const conn = novaConexao();
    cofre.guardar(conn, 'K', 'v');
    cofre.remover(conn, 'K');
    expect(cofre.listarChaves(conn)).toEqual([]);
  });

  it('com o cofre trancado, guardar, ler e remover devolvem FORGE_VAULT_LOCKED', () => {
    const conn = novaConexao();
    cofre.guardar(conn, 'K', 'v');
    cofre.trancar();
    expect(() => cofre.ler(conn, 'K')).toThrow(codigo('FORGE_VAULT_LOCKED'));
    expect(() => cofre.guardar(conn, 'K', 'x')).toThrow(codigo('FORGE_VAULT_LOCKED'));
    expect(() => cofre.remover(conn, 'K')).toThrow(codigo('FORGE_VAULT_LOCKED'));
  });

  it('ler chave inexistente devolve null', () => {
    const conn = novaConexao();
    expect(cofre.ler(conn, 'NAO_EXISTE')).toBeNull();
  });
});
