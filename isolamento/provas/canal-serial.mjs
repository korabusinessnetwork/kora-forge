// Prova do canal autenticado sobre a porta serial de uma VM real. Roda ELEVADO (a porta serial do
// Hyper-V exige administrador) e só é chamada por canal-serial.ps1. Uso:
//   node canal-serial.mjs <plano.json> <resultado.json> [<console.log>]
import fs from 'node:fs';
import net from 'node:net';
import { z } from 'zod';
import { criarCanal } from '../../server/modules/autoforge/ciclo/canal.js';

const [, , arquivoPlano, saida, consoleLog] = process.argv;
// A chave vem do plano em disco, não da linha de comando, que outros processos da conta enxergam.
const { chaveHex, sessao, pipeCanal } = JSON.parse(fs.readFileSync(arquivoPlano, 'utf8'));
const pipe = `\\\\.\\pipe\\${pipeCanal}`;
const PRONTO = Buffer.from('FORGE-READY\n');
const VIOLACAO = /FORGE-VIOLACAO (\w+)\n/;
const resultado = { conectou: false, pronto: false, pongs: 0, naoAutenticadoIgnorado: null, violacaoAdulteracao: null, erro: null };

function esperar(ms) {
  return new Promise((resolver) => setTimeout(resolver, ms));
}

async function conectar(limiteMs) {
  const fim = Date.now() + limiteMs;
  for (;;) {
    try {
      return await new Promise((resolver, rejeitar) => {
        const socket = net.connect(pipe);
        socket.once('connect', () => resolver(socket));
        socket.once('error', rejeitar);
      });
    } catch (erro) {
      if (Date.now() > fim) throw erro;
      await esperar(500);
    }
  }
}

const canal = criarCanal({
  chave: Buffer.from(chaveHex, 'hex'),
  sessao,
  papel: 'host',
  operacoes: { pong: z.strictObject({ nonce: z.string().min(1).max(64) }) },
});

let pendente = Buffer.alloc(0);
let textoLivre = '';
const mensagens = [];
let falhaCanal = null;
let prontoVisto = false;
let alimentado = false;
let modoTexto = false;

function aoReceber(bytes) {
  resultado.bytesRecebidos = (resultado.bytesRecebidos ?? 0) + bytes.length;
  resultado.primeirosBytes ??= bytes.subarray(0, 32).toString('latin1');
  if (modoTexto) {
    // Depois dos pongs o convidado só pode emitir o aviso de violação, em texto.
    textoLivre += bytes.toString('latin1');
    return;
  }
  pendente = Buffer.concat([pendente, bytes]);
  // Até o primeiro quadro o convidado repete uma linha de prontidão; as que já estavam a caminho
  // quando enviamos o primeiro pedido chegam antes da resposta. Quadros nunca começam por 'F'.
  while (!alimentado) {
    if (pendente.subarray(0, PRONTO.length).equals(PRONTO)) {
      prontoVisto = true;
      pendente = pendente.subarray(PRONTO.length);
    } else if (pendente.length < PRONTO.length && PRONTO.subarray(0, pendente.length).equals(pendente)) {
      return;
    } else {
      break;
    }
  }
  if (pendente.length === 0) return;
  alimentado = true;
  try {
    mensagens.push(...canal.receber(pendente));
  } catch (erro) {
    falhaCanal = erro.detalhe?.motivo ?? erro.message;
  }
  pendente = Buffer.alloc(0);
}


async function aguardar(condicao, limiteMs, rotulo) {
  const fim = Date.now() + limiteMs;
  while (!condicao()) {
    if (Date.now() > fim) throw new Error(`Prazo excedido: ${rotulo}`);
    await esperar(50);
  }
}

let socket;
try {
  socket = await conectar(60_000);
  resultado.conectou = true;
  socket.on('data', aoReceber);
  socket.on('error', () => {});
  await aguardar(() => prontoVisto, 180_000, 'prontidão do convidado');
  resultado.pronto = true;

  for (const nonce of ['primeiro', 'segundo']) {
    const antes = mensagens.length;
    socket.write(canal.codificar('ping', { nonce }));
    await aguardar(() => mensagens.length > antes || falhaCanal, 30_000, `pong de ${nonce}`);
    if (falhaCanal) throw new Error(`Canal violado: ${falhaCanal}`);
    const ultima = mensagens.at(-1);
    if (ultima.op !== 'pong' || ultima.dados.nonce !== nonce) throw new Error('Resposta inesperada do convidado.');
    resultado.pongs += 1;
  }

  // Ataque 1: bytes que parecem uma resposta mas não têm MAC válido não podem virar mensagem.
  // (A verificação é do lado do host; o convidado nunca recebe esses bytes.)
  const impostor = criarCanal({ chave: Buffer.alloc(32, 7), sessao, papel: 'guest', operacoes: {} });
  const hostIsolado = criarCanal({ chave: Buffer.from(chaveHex, 'hex'), sessao, papel: 'host', operacoes: { pong: z.any() } });
  try {
    hostIsolado.receber(impostor.codificar('pong', { nonce: 'x' }));
    resultado.naoAutenticadoIgnorado = false;
  } catch (erro) {
    resultado.naoAutenticadoIgnorado = erro.detalhe?.motivo === 'mac_invalido';
  }

  // Ataque 2: quadro adulterado enviado ao convidado real. Ele deve recusar e avisar.
  const forjado = Buffer.from(canal.codificar('ping', { nonce: 'forjado' }));
  forjado[forjado.length - 1] ^= 0x01;
  modoTexto = true;
  socket.write(forjado);
  await aguardar(() => VIOLACAO.test(textoLivre), 30_000, 'aviso de violação do convidado');
  resultado.violacaoAdulteracao = VIOLACAO.exec(textoLivre)[1];
} catch (erro) {
  resultado.erro = erro.message;
} finally {
  socket?.destroy();
  if (consoleLog && fs.existsSync(consoleLog)) resultado.consoleBytes = fs.statSync(consoleLog).size;
  fs.writeFileSync(saida, JSON.stringify(resultado));
}
