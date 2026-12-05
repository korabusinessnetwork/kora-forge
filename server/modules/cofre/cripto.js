import crypto from 'node:crypto';
import { ErroForge } from '../../lib/erro.js';

// Cripto do cofre (ADR-006). Só node:crypto, sem dependência nova (T-03).
//
// - Chave de 32 bytes derivada da senha mestre por scrypt, com sal aleatório por cofre.
// - Cada segredo: AES-256-GCM, nonce aleatório de 12 bytes, tag de 16 bytes, e dado adicional
//   autenticado "connection_id:chave", que impede mover um segredo cifrado para outra linha.
// - O cabeçalho (vault.bin) guarda versão, sal, parâmetros do scrypt e um verificador: um texto fixo
//   cifrado com a chave. Abrir o verificador é como se sabe que a senha está certa.

export const VERSAO_COFRE = 1;
// Parâmetros de produção, versionados no cabeçalho: mudar aqui não quebra cofre antigo.
export const PARAMETROS_SCRYPT = Object.freeze({ N: 2 ** 15, r: 8, p: 1 });
export const PARAMETROS_SCRYPT_TESTE = Object.freeze({ N: 2 ** 10, r: 8, p: 1 });

const TAMANHO_CHAVE = 32;
const TAMANHO_SAL = 16;
const TAMANHO_NONCE = 12;
const VERIFICADOR = 'kora-forge-cofre-v1';
const AAD_VERIFICADOR = 'cofre:verificador';

function erroSenha() {
  return new ErroForge('FORGE_VAULT_SENHA');
}

function derivarChave(senha, sal, { N, r, p }) {
  // maxmem acompanha N: o scrypt precisa de 128 * N * r bytes.
  return crypto.scryptSync(String(senha), sal, TAMANHO_CHAVE, { N, r, p, maxmem: 256 * N * r });
}

export function cifrarSegredo(chave, valor, aad) {
  const nonce = crypto.randomBytes(TAMANHO_NONCE);
  const cifra = crypto.createCipheriv('aes-256-gcm', chave, nonce);
  cifra.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cifra.update(String(valor), 'utf8'), cifra.final()]);
  return { nonce, ciphertext, tag: cifra.getAuthTag() };
}

export function decifrarSegredo(chave, { nonce, ciphertext, tag }, aad) {
  try {
    const decifra = crypto.createDecipheriv('aes-256-gcm', chave, Buffer.from(nonce));
    decifra.setAAD(Buffer.from(aad, 'utf8'));
    decifra.setAuthTag(Buffer.from(tag));
    return Buffer.concat([decifra.update(Buffer.from(ciphertext)), decifra.final()]).toString('utf8');
  } catch {
    // Tag inválida: senha errada, linha trocada ou dado adulterado. Nunca diz qual.
    throw erroSenha();
  }
}

const b64 = (buffer) => Buffer.from(buffer).toString('base64');
const deB64 = (texto) => Buffer.from(texto, 'base64');

export function criarCabecalho(senha, parametros = PARAMETROS_SCRYPT) {
  const sal = crypto.randomBytes(TAMANHO_SAL);
  const chave = derivarChave(senha, sal, parametros);
  const v = cifrarSegredo(chave, VERIFICADOR, AAD_VERIFICADOR);
  const cabecalho = {
    versao: VERSAO_COFRE,
    sal: b64(sal),
    scrypt: { N: parametros.N, r: parametros.r, p: parametros.p },
    verificador: { nonce: b64(v.nonce), ciphertext: b64(v.ciphertext), tag: b64(v.tag) },
  };
  return { cabecalho, chave };
}

export function abrirCabecalho(cabecalho, senha) {
  let chave;
  try {
    chave = derivarChave(senha, deB64(cabecalho.sal), cabecalho.scrypt);
  } catch {
    throw erroSenha();
  }
  const v = cabecalho.verificador;
  const texto = decifrarSegredo(chave, { nonce: deB64(v.nonce), ciphertext: deB64(v.ciphertext), tag: deB64(v.tag) }, AAD_VERIFICADOR);
  if (texto !== VERIFICADOR) throw erroSenha();
  return chave;
}

// Lê o vault.bin. Qualquer coisa fora do formato vira null: quem chama trata como cofre ilegível.
export function lerCabecalho(texto) {
  let dado;
  try {
    dado = JSON.parse(texto);
  } catch {
    return null;
  }
  const ok =
    dado && dado.versao === VERSAO_COFRE && typeof dado.sal === 'string' &&
    dado.scrypt && Number.isInteger(dado.scrypt.N) && Number.isInteger(dado.scrypt.r) && Number.isInteger(dado.scrypt.p) &&
    dado.verificador && ['nonce', 'ciphertext', 'tag'].every((k) => typeof dado.verificador[k] === 'string');
  return ok ? dado : null;
}
