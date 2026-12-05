import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ErroForge } from '../../lib/erro.js';
import { PARAMETROS_SCRYPT, abrirCabecalho, cifrarSegredo, criarCabecalho, decifrarSegredo, lerCabecalho } from './cripto.js';

export const TAMANHO_MINIMO_SENHA = 8;

// Cofre local (ADR-006). A chave derivada mora só em memória enquanto o cofre está destrancado,
// e é zerada ao trancar. O Forge reiniciado sempre encontra o cofre trancado.
// Segredo nunca entra em evento, log ou resposta: este módulo é o único que lê vault_entries.
export function criarServicoCofre({ db, home, registrarEvento = () => true, parametros = PARAMETROS_SCRYPT }) {
  const arquivo = path.join(home, 'vault.bin');
  let chave = null;

  const inserir = db.prepare(`
    INSERT INTO vault_entries (id, connection_id, chave, nonce, ciphertext, tag, criado_em)
    VALUES (@id, @connectionId, @chave, @nonce, @ciphertext, @tag, @agora)
    ON CONFLICT(connection_id, chave) DO UPDATE SET
      nonce = excluded.nonce, ciphertext = excluded.ciphertext, tag = excluded.tag, criado_em = excluded.criado_em
  `);
  const buscar = db.prepare('SELECT nonce, ciphertext, tag FROM vault_entries WHERE connection_id = ? AND chave = ?');
  const nomes = db.prepare('SELECT chave FROM vault_entries WHERE connection_id = ? ORDER BY chave');
  const apagar = db.prepare('DELETE FROM vault_entries WHERE connection_id = ? AND chave = ?');

  const aad = (connectionId, nomeChave) => `${connectionId}:${nomeChave}`;

  function exigirDestrancado() {
    if (!chave) throw new ErroForge('FORGE_VAULT_LOCKED');
  }

  function estado() {
    if (!fs.existsSync(arquivo)) return 'ausente';
    return chave ? 'destrancado' : 'trancado';
  }

  function criar(senha) {
    if (typeof senha !== 'string' || senha.length < TAMANHO_MINIMO_SENHA) {
      const mensagem = `A senha mestre precisa ter pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`;
      throw new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho: 'senha', mensagem }] });
    }
    if (fs.existsSync(arquivo)) throw new ErroForge('FORGE_VAULT_EXISTE');
    const { cabecalho, chave: nova } = criarCabecalho(senha, parametros);
    fs.mkdirSync(home, { recursive: true });
    try {
      // "wx": falha se o arquivo aparecer entre o existsSync e a escrita. Nunca sobrescreve.
      fs.writeFileSync(arquivo, JSON.stringify(cabecalho), { flag: 'wx', mode: 0o600 });
    } catch (erro) {
      if (erro.code === 'EEXIST') throw new ErroForge('FORGE_VAULT_EXISTE');
      throw erro;
    }
    chave = nova;
    registrarEvento('cofre.criado');
  }

  function destrancar(senha) {
    if (!fs.existsSync(arquivo)) throw new ErroForge('FORGE_VAULT_LOCKED', 'O cofre ainda não foi criado.');
    const cabecalho = lerCabecalho(fs.readFileSync(arquivo, 'utf8'));
    if (!cabecalho) throw new ErroForge('FORGE_VAULT_SENHA');
    const aberta = abrirCabecalho(cabecalho, senha);
    if (chave) chave.fill(0);
    chave = aberta;
    registrarEvento('cofre.destrancado');
  }

  function trancar() {
    if (chave) chave.fill(0);
    chave = null;
    registrarEvento('cofre.trancado');
  }

  function guardar(connectionId, nomeChave, valor) {
    exigirDestrancado();
    const { nonce, ciphertext, tag } = cifrarSegredo(chave, valor, aad(connectionId, nomeChave));
    inserir.run({ id: crypto.randomUUID(), connectionId, chave: nomeChave, nonce, ciphertext, tag, agora: new Date().toISOString() });
  }

  function ler(connectionId, nomeChave) {
    exigirDestrancado();
    const linha = buscar.get(connectionId, nomeChave);
    if (!linha) return null;
    return decifrarSegredo(chave, linha, aad(connectionId, nomeChave));
  }

  function remover(connectionId, nomeChave) {
    exigirDestrancado();
    apagar.run(connectionId, nomeChave);
  }

  function listarChaves(connectionId) {
    return nomes.all(connectionId).map((l) => l.chave);
  }

  return { estado, criar, destrancar, trancar, guardar, ler, remover, listarChaves };
}
