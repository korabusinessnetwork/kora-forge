import fs from 'node:fs';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { abrirBanco } from '../../db/conexao.js';
import { migrar } from '../../db/migrar.js';
import { criarPastaTemporaria } from '../../testes/apoio.js';
import { PARAMETROS_SCRYPT_TESTE } from '../cofre/cripto.js';
import { criarServicoCofre } from '../cofre/servico.js';
import { PROVEDORES_IA, garantirTemplatesIa, criarConexaoIa, listarConexoesIa, removerConexaoIa, ambienteDasChaves } from './conexoes.js';

let db;
let home;
let cofre;
beforeEach(() => {
  db = abrirBanco(':memory:');
  migrar(db);
  home = criarPastaTemporaria('kora-forge-ia-');
  cofre = criarServicoCofre({ db, home, parametros: PARAMETROS_SCRYPT_TESTE });
  cofre.criar('senha-mestre-forte');
  garantirTemplatesIa(db);
});
afterEach(() => {
  db.close();
  fs.rmSync(home, { recursive: true, force: true });
});

describe('conexões de IA', () => {
  it('cria um template ia-<provedor> para cada provedor do catálogo, sem duplicar', () => {
    garantirTemplatesIa(db);
    const n = db.prepare("SELECT COUNT(*) n FROM api_templates WHERE id LIKE 'ia-%'").get().n;
    expect(n).toBe(Object.keys(PROVEDORES_IA).length);
  });

  it('cria conexões com alias sequencial e guarda o valor só no cofre', () => {
    const a = criarConexaoIa(db, cofre, 'groq', 'gsk_primeira');
    const b = criarConexaoIa(db, cofre, 'groq', 'gsk_segunda');
    expect([a.alias, b.alias]).toEqual(['ia-groq-1', 'ia-groq-2']);
    const linhas = db.prepare('SELECT * FROM api_connections').all();
    expect(JSON.stringify(linhas)).not.toContain('gsk_');
    expect(listarConexoesIa(db).map((c) => c.provedor)).toEqual(['groq', 'groq']);
  });

  it('o ambiente do proxy usa os nomes VAR, VAR_2... na ordem de criação', () => {
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    criarConexaoIa(db, cofre, 'gemini', 'AIza_um');
    criarConexaoIa(db, cofre, 'groq', 'gsk_dois');
    expect(ambienteDasChaves(db, cofre)).toEqual({ GROQ_API_KEY: 'gsk_um', GROQ_API_KEY_2: 'gsk_dois', GEMINI_API_KEY: 'AIza_um' });
  });

  it('mantém a chave Anthropic no cofre e fora do ambiente do motor', () => {
    criarConexaoIa(db, cofre, 'anthropic', `sk-ant-api03-${'a'.repeat(40)}`);
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    expect(ambienteDasChaves(db, cofre)).toEqual({ GROQ_API_KEY: 'gsk_um' });
  });

  it('remover apaga a conexão e o segredo, e o ambiente se renumera', () => {
    const a = criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    criarConexaoIa(db, cofre, 'groq', 'gsk_dois');
    removerConexaoIa(db, a.id);
    expect(ambienteDasChaves(db, cofre)).toEqual({ GROQ_API_KEY: 'gsk_dois' });
    expect(db.prepare('SELECT COUNT(*) n FROM vault_entries').get().n).toBe(1);
  });

  it('com o cofre trancado, montar o ambiente devolve FORGE_VAULT_LOCKED', () => {
    criarConexaoIa(db, cofre, 'groq', 'gsk_um');
    cofre.trancar();
    expect(() => ambienteDasChaves(db, cofre)).toThrow(expect.objectContaining({ codigo: 'FORGE_VAULT_LOCKED' }));
  });

  it('provedor desconhecido é recusado com FORGE_VALIDATION', () => {
    expect(() => criarConexaoIa(db, cofre, 'inexistente', 'x')).toThrow(expect.objectContaining({ codigo: 'FORGE_VALIDATION' }));
  });
});
