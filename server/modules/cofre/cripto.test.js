import { describe, it, expect } from 'vitest';
import {
  PARAMETROS_SCRYPT_TESTE,
  criarCabecalho,
  abrirCabecalho,
  cifrarSegredo,
  decifrarSegredo,
  lerCabecalho,
} from './cripto.js';

// Parâmetros leves só no teste: o scrypt de produção custa ~100 ms por derivação.
const P = PARAMETROS_SCRYPT_TESTE;

describe('cabeçalho do cofre', () => {
  it('cria um cabeçalho com versão, sal de 16 bytes, parâmetros e verificador, sem a senha', () => {
    const { cabecalho } = criarCabecalho('senha-mestre-forte', P);
    expect(cabecalho.versao).toBe(1);
    expect(Buffer.from(cabecalho.sal, 'base64')).toHaveLength(16);
    expect(cabecalho.scrypt).toEqual(P);
    expect(cabecalho.verificador).toMatchObject({ nonce: expect.any(String), ciphertext: expect.any(String), tag: expect.any(String) });
    expect(JSON.stringify(cabecalho)).not.toContain('senha-mestre-forte');
  });

  it('cada cofre nasce com sal próprio', () => {
    const a = criarCabecalho('senha-mestre-forte', P).cabecalho;
    const b = criarCabecalho('senha-mestre-forte', P).cabecalho;
    expect(a.sal).not.toBe(b.sal);
  });

  it('a senha certa devolve a mesma chave que a criação', () => {
    const { cabecalho, chave } = criarCabecalho('senha-mestre-forte', P);
    expect(abrirCabecalho(cabecalho, 'senha-mestre-forte').equals(chave)).toBe(true);
  });

  it('senha errada falha com FORGE_VAULT_SENHA', () => {
    const { cabecalho } = criarCabecalho('senha-mestre-forte', P);
    expect(() => abrirCabecalho(cabecalho, 'outra-senha-qualquer')).toThrow(expect.objectContaining({ codigo: 'FORGE_VAULT_SENHA' }));
  });

  it('cabeçalho adulterado falha com FORGE_VAULT_SENHA, sem estourar outro erro', () => {
    const { cabecalho } = criarCabecalho('senha-mestre-forte', P);
    const adulterado = { ...cabecalho, sal: Buffer.alloc(16, 7).toString('base64') };
    expect(() => abrirCabecalho(adulterado, 'senha-mestre-forte')).toThrow(expect.objectContaining({ codigo: 'FORGE_VAULT_SENHA' }));
  });

  it('lerCabecalho rejeita JSON inválido ou incompleto devolvendo null', () => {
    expect(lerCabecalho('isso não é json')).toBeNull();
    expect(lerCabecalho(JSON.stringify({ versao: 1 }))).toBeNull();
    const { cabecalho } = criarCabecalho('senha-mestre-forte', P);
    expect(lerCabecalho(JSON.stringify(cabecalho))).toEqual(cabecalho);
  });
});

describe('segredos', () => {
  const { chave } = criarCabecalho('senha-mestre-forte', P);

  it('cifra e decifra o valor com nonce de 12 bytes e tag de 16', () => {
    const cifrado = cifrarSegredo(chave, 'gsk_valor_secreto', 'conn-1:GROQ_API_KEY');
    expect(cifrado.nonce).toHaveLength(12);
    expect(cifrado.tag).toHaveLength(16);
    expect(cifrado.ciphertext.toString('utf8')).not.toContain('gsk_valor_secreto');
    expect(decifrarSegredo(chave, cifrado, 'conn-1:GROQ_API_KEY')).toBe('gsk_valor_secreto');
  });

  it('o mesmo valor cifrado duas vezes gera nonces diferentes', () => {
    const a = cifrarSegredo(chave, 'x', 'c:k');
    const b = cifrarSegredo(chave, 'x', 'c:k');
    expect(a.nonce.equals(b.nonce)).toBe(false);
  });

  it('segredo movido para outra linha (outro connection_id:chave) não decifra', () => {
    const cifrado = cifrarSegredo(chave, 'valor', 'conn-1:GROQ_API_KEY');
    expect(() => decifrarSegredo(chave, cifrado, 'conn-2:GROQ_API_KEY')).toThrow(expect.objectContaining({ codigo: 'FORGE_VAULT_SENHA' }));
  });

  it('ciphertext adulterado não decifra', () => {
    const cifrado = cifrarSegredo(chave, 'valor', 'c:k');
    cifrado.ciphertext[0] ^= 0xff;
    expect(() => decifrarSegredo(chave, cifrado, 'c:k')).toThrow(expect.objectContaining({ codigo: 'FORGE_VAULT_SENHA' }));
  });
});
