import { envelopeSchema } from '@shared/schemas/envelope.js';
import { CODIGOS_ERRO } from '@shared/erros.js';
import { obterToken } from './sessao.js';

// Único ponto do front que fala com a API local. Componente nunca chama fetch.
// Toda resposta passa pelo schema do envelope antes de chegar em qualquer tela.
const BASE_PADRAO = '/api';

export class ErroApi extends Error {
  constructor(codigo, mensagem, detalhe = {}, status = 0) {
    super(mensagem ?? CODIGOS_ERRO[codigo]?.mensagem ?? codigo);
    this.name = 'ErroApi';
    this.codigo = codigo;
    this.detalhe = detalhe;
    this.status = status;
  }
}

function issuesDe(erroZod) {
  return erroZod.issues.map((issue) => ({ caminho: issue.path.map(String).join('.'), mensagem: issue.message }));
}

export function validarContrato(schema, dados) {
  const resultado = schema.safeParse(dados);
  if (resultado.success) return resultado.data;
  throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { issues: issuesDe(resultado.error) });
}

export async function requisitar(metodo, caminho, corpo, { fetchImpl = globalThis.fetch, base = BASE_PADRAO } = {}) {
  const token = obterToken();
  const cabecalhos = { Accept: 'application/json' };
  if (token) cabecalhos['X-Forge-Token'] = token;
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';

  let resposta;
  try {
    resposta = await fetchImpl(`${base}${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroApi('FORGE_OFFLINE', CODIGOS_ERRO.FORGE_OFFLINE.mensagem);
  }

  let json;
  try {
    json = await resposta.json();
  } catch {
    throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { motivo: 'resposta não é JSON' }, resposta.status);
  }

  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) {
    throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { issues: issuesDe(envelope.error) }, resposta.status);
  }
  if (envelope.data.error) {
    const { codigo, mensagem, detalhe } = envelope.data.error;
    throw new ErroApi(codigo, mensagem, detalhe, resposta.status);
  }
  return envelope.data.data;
}

export const obter = (caminho, opcoes) => requisitar('GET', caminho, undefined, opcoes);
export const enviar = (caminho, corpo, opcoes) => requisitar('POST', caminho, corpo, opcoes);
export const alterar = (caminho, corpo, opcoes) => requisitar('PATCH', caminho, corpo, opcoes);
export const criar = (caminho, corpo, opcoes) => requisitar('POST', caminho, corpo, opcoes);

export async function baixarArquivo(caminho, tipoEsperado, { fetchImpl = globalThis.fetch, base = BASE_PADRAO } = {}) {
  const token = obterToken();
  const cabecalhos = { Accept: tipoEsperado };
  if (token) cabecalhos['X-Forge-Token'] = token;

  let resposta;
  try {
    resposta = await fetchImpl(`${base}${caminho}`, { method: 'GET', headers: cabecalhos });
  } catch {
    throw new ErroApi('FORGE_OFFLINE', CODIGOS_ERRO.FORGE_OFFLINE.mensagem);
  }

  if (!resposta.ok) {
    let json;
    try {
      json = await resposta.json();
    } catch {
      throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { motivo: 'resposta não é JSON' }, resposta.status);
    }
    const envelope = envelopeSchema.safeParse(json);
    if (!envelope.success) {
      throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { issues: issuesDe(envelope.error) }, resposta.status);
    }
    if (envelope.data.error) {
      const { codigo, mensagem, detalhe } = envelope.data.error;
      throw new ErroApi(codigo, mensagem, detalhe, resposta.status);
    }
    throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, {}, resposta.status);
  }

  const tipoRecebido = (resposta.headers.get('content-type') ?? '').split(';')[0].trim();
  if (tipoRecebido !== tipoEsperado) {
    throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { motivo: 'tipo de arquivo inesperado' }, resposta.status);
  }
  return resposta.blob();
}

// Resposta em streaming (text/event-stream), usada só pelo chat. Erro antes do streaming ainda chega
// no envelope padrão e vira ErroApi; cada evento "data: {...}" vai para onEvento já parseado.
// Evento malformado (JSON quebrado ou fora de `schemaEvento`) interrompe a leitura com erro de
// contrato: a tela mostra a falha em vez de a resposta ficar pela metade sem explicação.
export async function requisitarStream(caminho, corpo, onEvento, { fetchImpl = globalThis.fetch, base = BASE_PADRAO, sinal, schemaEvento } = {}) {
  const token = obterToken();
  const cabecalhos = { Accept: 'text/event-stream', 'Content-Type': 'application/json' };
  if (token) cabecalhos['X-Forge-Token'] = token;
  let resposta;
  try {
    resposta = await fetchImpl(`${base}${caminho}`, { method: 'POST', headers: cabecalhos, body: JSON.stringify(corpo), signal: sinal });
  } catch (erro) {
    if (erro?.name === 'AbortError') throw erro;
    throw new ErroApi('FORGE_OFFLINE', CODIGOS_ERRO.FORGE_OFFLINE.mensagem);
  }
  if (!(resposta.headers.get('content-type') ?? '').includes('text/event-stream')) {
    let json = null;
    try {
      json = await resposta.json();
    } catch {
      // segue para o erro de contrato
    }
    const envelope = envelopeSchema.safeParse(json);
    if (envelope.success && envelope.data.error) {
      const { codigo, mensagem, detalhe } = envelope.data.error;
      throw new ErroApi(codigo, mensagem, detalhe, resposta.status);
    }
    throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { motivo: 'resposta não é streaming' }, resposta.status);
  }
  const leitor = resposta.body.getReader();
  const decodificador = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    buffer += decodificador.decode(value, { stream: true });
    const blocos = buffer.split('\n\n');
    buffer = blocos.pop();
    for (const bloco of blocos) {
      if (!bloco.startsWith('data: ')) continue;
      let evento;
      try {
        evento = JSON.parse(bloco.slice(6));
      } catch {
        await leitor.cancel().catch(() => {});
        throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { motivo: 'evento do streaming não é JSON' }, resposta.status);
      }
      if (schemaEvento) {
        const resultado = schemaEvento.safeParse(evento);
        if (!resultado.success) {
          await leitor.cancel().catch(() => {});
          throw new ErroApi('FORGE_CONTRACT', CODIGOS_ERRO.FORGE_CONTRACT.mensagem, { issues: issuesDe(resultado.error) }, resposta.status);
        }
        evento = resultado.data;
      }
      onEvento(evento);
    }
  }
}
