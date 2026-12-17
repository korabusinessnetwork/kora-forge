import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ErroForge } from '../../../lib/erro.js';

// Protocolo do canal entre o Forge (host) e o agente no ambiente isolado. É independente do
// transporte (porta serial, Hyper-V socket): quem transporta só entrega bytes. Nenhum nome de pipe,
// SID ou PID autentica ninguém; a autenticação é a chave de 256 bits do ciclo, entregue ao
// convidado fora do canal, e o MAC de cada quadro.
//
// Quadro: [4 bytes: tamanho do corpo][corpo JSON][32 bytes: HMAC-SHA256].
// MAC = HMAC(subchave da direção, sessão \0 sequência(8 bytes) \0 corpo). Sequência estrita impede
// repetição e reordenação; a subchave por direção impede refletir um quadro de volta ao emissor.
export const LIMITES_CANAL = Object.freeze({
  corpo: 64 * 1024,
  bytesTotais: 64 * 1024 * 1024,
  quadrosPorJanela: 200,
  janelaMs: 1000,
});

const TAMANHO_MAC = 32;
const PAPEIS = Object.freeze({ host: 'h2g', guest: 'g2h' });

function violacao(motivo) {
  return new ErroForge('FORGE_CICLO_CANAL_VIOLACAO', undefined, { motivo });
}

function subchave(chave, direcao) {
  return createHmac('sha256', chave).update(`kora-forge/canal/v1/${direcao}`).digest();
}

function prefixoSequencia(sequencia) {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(sequencia));
  return buffer;
}

function calcularMac(chave, sessao, sequencia, corpo) {
  return createHmac('sha256', chave)
    .update(sessao, 'utf8').update('\0').update(prefixoSequencia(sequencia)).update('\0').update(corpo)
    .digest();
}

export function gerarChaveCanal() {
  return randomBytes(32);
}

// `operacoes` mapeia cada operação aceita nesta ponta para um schema Zod do `dados`. Operação fora
// da lista, dados fora do schema, MAC inválido, sequência errada, quadro grande ou excesso de
// quadros encerram o canal de forma definitiva: não há resincronização, o ciclo reinicia a tentativa.
export function criarCanal({ chave, sessao, papel, operacoes, limites = LIMITES_CANAL, agora = () => Date.now() }) {
  if (!Buffer.isBuffer(chave) || chave.length !== 32) throw new TypeError('A chave do canal precisa ter 32 bytes.');
  if (!sessao || typeof sessao !== 'string') throw new TypeError('A sessão do canal é obrigatória.');
  if (!PAPEIS[papel]) throw new TypeError('Papel do canal inválido.');
  const direcaoEnvio = PAPEIS[papel];
  const direcaoRecebimento = papel === 'host' ? 'g2h' : 'h2g';
  const chaveEnvio = subchave(chave, direcaoEnvio);
  const chaveRecebimento = subchave(chave, direcaoRecebimento);
  let sequenciaEnvio = 0;
  let sequenciaRecebimento = 0;
  let pendente = Buffer.alloc(0);
  let encerrado = null;
  let bytesRecebidos = 0;
  let inicioJanela = agora();
  let quadrosNaJanela = 0;

  function falhar(motivo) {
    encerrado = encerrado ?? motivo;
    pendente = Buffer.alloc(0);
    throw violacao(motivo);
  }

  function codificar(operacao, dados = {}) {
    if (encerrado) throw violacao(encerrado);
    const corpo = Buffer.from(JSON.stringify({ op: operacao, dados }), 'utf8');
    if (corpo.length > limites.corpo) throw violacao('corpo_grande');
    sequenciaEnvio += 1;
    const cabecalho = Buffer.alloc(4);
    cabecalho.writeUInt32BE(corpo.length);
    return Buffer.concat([cabecalho, corpo, calcularMac(chaveEnvio, sessao, sequenciaEnvio, corpo)]);
  }

  function lerQuadro(corpo, mac) {
    const esperado = calcularMac(chaveRecebimento, sessao, sequenciaRecebimento + 1, corpo);
    if (mac.length !== TAMANHO_MAC || !timingSafeEqual(esperado, mac)) falhar('mac_invalido');
    sequenciaRecebimento += 1;
    let mensagem;
    try {
      mensagem = JSON.parse(corpo.toString('utf8'));
    } catch {
      return falhar('json_invalido');
    }
    if (!mensagem || typeof mensagem !== 'object' || Array.isArray(mensagem) || typeof mensagem.op !== 'string') falhar('forma_invalida');
    if (!Object.hasOwn(operacoes, mensagem.op)) falhar('operacao_desconhecida');
    const resultado = operacoes[mensagem.op].safeParse(mensagem.dados);
    if (!resultado.success) falhar('dados_invalidos');
    return { op: mensagem.op, dados: resultado.data, sequencia: sequenciaRecebimento };
  }

  function receber(bytes) {
    if (encerrado) throw violacao(encerrado);
    if (!Buffer.isBuffer(bytes)) throw new TypeError('O canal recebe Buffer.');
    bytesRecebidos += bytes.length;
    if (bytesRecebidos > limites.bytesTotais) falhar('volume_excedido');
    pendente = pendente.length === 0 ? bytes : Buffer.concat([pendente, bytes]);
    const mensagens = [];
    while (pendente.length >= 4) {
      const tamanho = pendente.readUInt32BE(0);
      // Recusar pelo prefixo evita acumular memória à espera de um quadro que nunca será válido.
      if (tamanho === 0 || tamanho > limites.corpo) falhar('corpo_grande');
      const total = 4 + tamanho + TAMANHO_MAC;
      if (pendente.length < total) break;
      const agoraMs = agora();
      if (agoraMs - inicioJanela >= limites.janelaMs) {
        inicioJanela = agoraMs;
        quadrosNaJanela = 0;
      }
      quadrosNaJanela += 1;
      if (quadrosNaJanela > limites.quadrosPorJanela) falhar('frequencia_excedida');
      const corpo = pendente.subarray(4, 4 + tamanho);
      const mac = pendente.subarray(4 + tamanho, total);
      pendente = pendente.subarray(total);
      mensagens.push(lerQuadro(corpo, mac));
    }
    return mensagens;
  }

  return { codificar, receber, encerrado: () => encerrado };
}
