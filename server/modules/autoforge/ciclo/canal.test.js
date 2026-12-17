import { createHmac } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { criarCanal, gerarChaveCanal, LIMITES_CANAL } from './canal.js';

const chave = gerarChaveCanal();
const SESSAO = 'ciclo-1';
const doGuest = { 'ia.pedir': z.strictObject({ texto: z.string().max(100) }), log: z.strictObject({ linha: z.string().max(50) }) };
const doHost = { 'ia.resposta': z.strictObject({ texto: z.string() }), cancelar: z.strictObject({}) };

function par(extra = {}) {
  const config = { chave, sessao: SESSAO };
  return {
    host: criarCanal({ ...config, papel: 'host', operacoes: doGuest, ...extra }),
    guest: criarCanal({ ...config, papel: 'guest', operacoes: doHost, ...extra }),
  };
}

// Forja um quadro do convidado com MAC válido sobre um corpo arbitrário, seguindo o formato
// documentado em canal.js de forma independente da implementação: prova que as checagens depois do
// MAC (JSON e forma) recusam conteúdo autenticado, e não só quadro adulterado.
function quadroForjado(corpoTexto, sequencia = 1, sessao = SESSAO) {
  const corpo = Buffer.from(corpoTexto, 'utf8');
  const subchave = createHmac('sha256', chave).update('kora-forge/canal/v1/g2h').digest();
  const seq = Buffer.alloc(8);
  seq.writeBigUInt64BE(BigInt(sequencia));
  const mac = createHmac('sha256', subchave).update(sessao, 'utf8').update('\0').update(seq).update('\0').update(corpo).digest();
  const cabecalho = Buffer.alloc(4);
  cabecalho.writeUInt32BE(corpo.length);
  return Buffer.concat([cabecalho, corpo, mac]);
}

const viola = (fn, motivo) => expect(fn).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_CANAL_VIOLACAO', detalhe: expect.objectContaining({ motivo }) }));

describe('canal autenticado', () => {
  it('mantém o formato do quadro compatível com o agente do convidado (vetores fixos)', () => {
    const chaveFixa = Buffer.from(Array.from({ length: 32 }, (_, i) => i));
    const ping = '000000257b226f70223a2270696e67222c226461646f73223a7b226e6f6e6365223a22616263227d7d9cada5598b1677a189444aee06fa361c2b7bc13deeb16eb902b9e55669150539';
    const pong = '000000257b226f70223a22706f6e67222c226461646f73223a7b226e6f6e6365223a22616263227d7d90641fd037717ba44fcc0148721dfa11d2313f86bc00d82537769c0fff3ec5c1';
    const host = criarCanal({ chave: chaveFixa, sessao: 'ciclo-1', papel: 'host', operacoes: { pong: z.strictObject({ nonce: z.string() }) } });
    const guest = criarCanal({ chave: chaveFixa, sessao: 'ciclo-1', papel: 'guest', operacoes: {} });
    expect(host.codificar('ping', { nonce: 'abc' }).toString('hex')).toBe(ping);
    expect(guest.codificar('pong', { nonce: 'abc' }).toString('hex')).toBe(pong);
    expect(host.receber(Buffer.from(pong, 'hex'))[0]).toMatchObject({ op: 'pong', dados: { nonce: 'abc' } });
  });

  it('troca mensagens nos dois sentidos, inclusive quadros fragmentados e colados', () => {
    const { host, guest } = par();
    const a = guest.codificar('ia.pedir', { texto: 'olá' });
    const b = guest.codificar('log', { linha: 'x' });
    const juntos = Buffer.concat([a, b]);
    const recebidas = [];
    for (let i = 0; i < juntos.length; i += 3) recebidas.push(...host.receber(juntos.subarray(i, i + 3)));
    expect(recebidas.map((m) => [m.op, m.sequencia])).toEqual([['ia.pedir', 1], ['log', 2]]);
    expect(guest.receber(host.codificar('ia.resposta', { texto: 'ok' }))[0]).toMatchObject({ op: 'ia.resposta', dados: { texto: 'ok' } });
  });

  it('recusa quadro adulterado, MAC ausente e chave diferente, e encerra o canal', () => {
    const { host, guest } = par();
    const quadro = Buffer.from(guest.codificar('log', { linha: 'a' }));
    quadro[6] ^= 0x01;
    viola(() => host.receber(quadro), 'mac_invalido');
    expect(host.encerrado()).toBe('mac_invalido');
    viola(() => host.receber(guest.codificar('log', { linha: 'b' })), 'mac_invalido');

    const outraChave = criarCanal({ chave: gerarChaveCanal(), sessao: SESSAO, papel: 'guest', operacoes: doHost });
    viola(() => par().host.receber(outraChave.codificar('cancelar', {})), 'mac_invalido');
  });

  it('recusa repetição e reordenação por sequência estrita', () => {
    const { host, guest } = par();
    const primeiro = guest.codificar('log', { linha: 'a' });
    const segundo = guest.codificar('log', { linha: 'b' });
    expect(host.receber(primeiro)).toHaveLength(1);
    viola(() => host.receber(primeiro), 'mac_invalido');

    const outro = par();
    const a = outro.guest.codificar('log', { linha: 'a' });
    const b = outro.guest.codificar('log', { linha: 'b' });
    viola(() => outro.host.receber(b), 'mac_invalido');
    expect(a).toBeDefined();
    expect(segundo).toBeDefined();
  });

  it('recusa reflexão: quadro enviado pelo host não vale para o host nem entre ciclos diferentes', () => {
    const { host } = par();
    const proprio = host.codificar('cancelar', {});
    viola(() => host.receber(proprio), 'mac_invalido');
    const outraSessao = criarCanal({ chave, sessao: 'ciclo-2', papel: 'guest', operacoes: doHost });
    viola(() => par().host.receber(outraSessao.codificar('cancelar', {})), 'mac_invalido');
  });

  it('recusa operação desconhecida e dados fora do schema mesmo com MAC válido', () => {
    const { host } = par();
    const emissor = criarCanal({ chave, sessao: SESSAO, papel: 'guest', operacoes: { ...doHost, shell: z.any() } });
    viola(() => host.receber(emissor.codificar('shell', { cmd: 'calc' })), 'operacao_desconhecida');
    const { host: host2 } = par();
    const emissor2 = criarCanal({ chave, sessao: SESSAO, papel: 'guest', operacoes: { ...doHost, 'ia.pedir': z.any() } });
    viola(() => host2.receber(emissor2.codificar('ia.pedir', { texto: 'x'.repeat(101) })), 'dados_invalidos');
    const { host: host3 } = par();
    const emissor3 = criarCanal({ chave, sessao: SESSAO, papel: 'guest', operacoes: { ...doHost, 'ia.pedir': z.any() } });
    viola(() => host3.receber(emissor3.codificar('ia.pedir', { texto: 'x', extra: 1 })), 'dados_invalidos');
  });

  it('recusa pelo prefixo um quadro grande sem esperar o corpo', () => {
    const { host } = par();
    const cabecalho = Buffer.alloc(4);
    cabecalho.writeUInt32BE(LIMITES_CANAL.corpo + 1);
    viola(() => host.receber(cabecalho), 'corpo_grande');
    const zero = par().host;
    viola(() => zero.receber(Buffer.alloc(4)), 'corpo_grande');
  });

  it('não envia corpo acima do limite', () => {
    const { guest } = par();
    viola(() => guest.codificar('log', { linha: 'x'.repeat(LIMITES_CANAL.corpo) }), 'corpo_grande');
  });

  it('limita a frequência de quadros por janela e o volume total', () => {
    let agora = 0;
    const { host, guest } = par({ limites: { ...LIMITES_CANAL, quadrosPorJanela: 3, janelaMs: 1000, bytesTotais: 10_000 }, agora: () => agora });
    for (let i = 0; i < 3; i += 1) host.receber(guest.codificar('log', { linha: 'a' }));
    viola(() => host.receber(guest.codificar('log', { linha: 'a' })), 'frequencia_excedida');

    agora = 0;
    const livre = par({ limites: { ...LIMITES_CANAL, quadrosPorJanela: 3, janelaMs: 1000 }, agora: () => agora });
    for (let i = 0; i < 3; i += 1) livre.host.receber(livre.guest.codificar('log', { linha: 'a' }));
    agora = 1500;
    expect(livre.host.receber(livre.guest.codificar('log', { linha: 'a' }))).toHaveLength(1);

    const volume = par({ limites: { ...LIMITES_CANAL, bytesTotais: 100 } });
    viola(() => volume.host.receber(Buffer.alloc(101)), 'volume_excedido');
  });

  it('o quadro forjado no teste é aceito quando o corpo é válido (controle do forjador)', () => {
    const { host } = par();
    expect(host.receber(quadroForjado(JSON.stringify({ op: 'log', dados: { linha: 'ok' } })))[0]).toMatchObject({ op: 'log', sequencia: 1 });
  });

  it.each([
    ['texto solto', 'isto não é json'],
    ['JSON truncado', '{"op":"log","dados":'],
  ])('recusa corpo autenticado que não é JSON (%s) como json_invalido', (_nome, corpo) => {
    const { host } = par();
    viola(() => host.receber(quadroForjado(corpo)), 'json_invalido');
    expect(host.encerrado()).toBe('json_invalido');
  });

  it.each([
    ['array', '[{"op":"log","dados":{"linha":"a"}}]'],
    ['null', 'null'],
    ['número', '42'],
    ['string', '"log"'],
    ['objeto sem op', '{"dados":{"linha":"a"}}'],
    ['op não textual', '{"op":1,"dados":{}}'],
  ])('recusa corpo autenticado com forma errada (%s) como forma_invalida', (_nome, corpo) => {
    const { host } = par();
    viola(() => host.receber(quadroForjado(corpo)), 'forma_invalida');
    expect(host.encerrado()).toBe('forma_invalida');
  });

  it('recusa operação sem schema na ponta receptora mesmo autenticada', () => {
    const { host } = par();
    const emissor = criarCanal({ chave, sessao: SESSAO, papel: 'guest', operacoes: {} });
    viola(() => host.receber(emissor.codificar('qualquer', {})), 'operacao_desconhecida');
  });
});
