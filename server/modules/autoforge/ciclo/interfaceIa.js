import { z } from 'zod';
import { ErroForge } from '../../../lib/erro.js';
import { PROVEDORES_IA } from '../../motorIa/conexoes.js';
import { MODELOS_GRATUITOS, modeloGratuitoPermitido, provedoresGratuitos } from './perfilGratuito.js';

// Interface de IA do ciclo (critério 13). O ambiente isolado só envia mensagens; modelo, rota,
// limite de tokens, chave e provedor são decididos aqui, no host. Não há fallback: uma lista de
// modelos poderia cair em modelo pago (documentação do OpenRouter), então o pedido ao provedor
// carrega exatamente um modelo fixo. A chave nunca sai desta função.
export const LIMITES_IA = Object.freeze({
  mensagens: 40,
  bytesPorMensagem: 32 * 1024,
  bytesTotais: 128 * 1024,
  respostaBytes: 256 * 1024,
  maxTokens: 4096,
  timeoutMs: 120_000,
});

export const pedidoIaSchema = z.strictObject({
  messages: z.array(z.strictObject({
    role: z.enum(['system', 'user', 'assistant']),
    content: z.string().min(1),
  })).min(1).max(LIMITES_IA.mensagens),
}).superRefine((pedido, ctx) => {
  let total = 0;
  for (const mensagem of pedido.messages) {
    const bytes = Buffer.byteLength(mensagem.content, 'utf8');
    total += bytes;
    if (bytes > LIMITES_IA.bytesPorMensagem || total > LIMITES_IA.bytesTotais) {
      ctx.addIssue({ code: 'custom', message: 'Pedido de IA acima do limite.' });
      return;
    }
  }
});

const respostaSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
}).transform((resposta) => ({ texto: resposta.choices[0].message.content }));

async function lerLimitado(resposta, limite) {
  const leitor = resposta.body?.getReader();
  if (!leitor) return '';
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > limite) {
      await leitor.cancel();
      throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL');
    }
    partes.push(value);
  }
  return Buffer.concat(partes).toString('utf8');
}

export function criarInterfaceIa({
  provedor,
  endpoint,
  modelo,
  obterChave,
  fetchFn = fetch,
  catalogo = PROVEDORES_IA,
  allowlist = MODELOS_GRATUITOS,
  limites = LIMITES_IA,
}) {
  if (!provedoresGratuitos(catalogo).includes(provedor)) {
    throw new ErroForge('FORGE_CICLO_SEM_PROVEDOR_GRATUITO');
  }
  if (!/^https:\/\//.test(endpoint) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(endpoint)) {
    throw new TypeError('O endpoint do perfil gratuito precisa ser HTTPS.');
  }
  let esgotada = false;

  return {
    // `signal` (opcional) é o do ciclo: parar cancela o pedido em voo, combinado ao timeout fixo.
    async pedir(entrada, { signal } = {}) {
      // A cota esgotada vale até o fim do ciclo: repetir só gastaria o que sobrou.
      if (esgotada) throw new ErroForge('FORGE_CICLO_COTA_GRATUITA');
      // O modelo é decidido no host, mas ainda assim passa pela allowlist versionada: um perfil
      // mal configurado não pode cair num modelo pago do mesmo provedor.
      if (!modeloGratuitoPermitido(provedor, modelo, { catalogo, allowlist })) {
        throw new ErroForge('FORGE_CICLO_IA_RECUSADA', 'O modelo configurado não está na lista de modelos gratuitos do ciclo.', { motivo: 'modelo_fora_do_perfil' });
      }
      const pedido = pedidoIaSchema.safeParse(entrada);
      if (!pedido.success) throw new ErroForge('FORGE_CICLO_IA_RECUSADA');
      if (signal?.aborted) throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL', undefined, { motivo: 'cancelado' });
      // A chave é lida fora do try da rede: cofre trancado é erro do cofre (FORGE_VAULT_LOCKED),
      // não indisponibilidade do provedor. Erro que não é do Forge não vaza mensagem.
      let chave;
      try {
        chave = await obterChave();
      } catch (erro) {
        if (erro instanceof ErroForge) throw erro;
        throw new ErroForge('FORGE_INTERNAL', 'Não foi possível ler a chave do provedor gratuito.');
      }
      if (typeof chave !== 'string' || !chave) throw new ErroForge('FORGE_CICLO_SEM_PROVEDOR_GRATUITO');
      const sinais = [AbortSignal.timeout(limites.timeoutMs)];
      if (signal) sinais.push(signal);
      let resposta;
      try {
        resposta = await fetchFn(endpoint, {
          method: 'POST',
          headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json' },
          body: JSON.stringify({ model: modelo, messages: pedido.data.messages, max_tokens: limites.maxTokens }),
          signal: AbortSignal.any(sinais),
          redirect: 'error',
        });
      } catch {
        throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL');
      }
      if (resposta.status === 429 || resposta.status === 402) {
        esgotada = true;
        await resposta.body?.cancel();
        throw new ErroForge('FORGE_CICLO_COTA_GRATUITA');
      }
      if (!resposta.ok) {
        await resposta.body?.cancel();
        throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL');
      }
      let json;
      try {
        json = JSON.parse(await lerLimitado(resposta, limites.respostaBytes));
      } catch (erro) {
        if (erro instanceof ErroForge) throw erro;
        throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL');
      }
      const lida = respostaSchema.safeParse(json);
      if (!lida.success) throw new ErroForge('FORGE_CICLO_IA_INDISPONIVEL');
      return lida.data;
    },
  };
}
