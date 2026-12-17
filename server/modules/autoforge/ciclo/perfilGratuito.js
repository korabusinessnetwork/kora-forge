import { PROVEDORES_IA } from '../../motorIa/conexoes.js';

// Critério 7: o ciclo só enxerga provedores que o catálogo declara gratuitos. A classificação
// do catálogo não prova o custo de uma conta; ela só impede que as categorias pagas entrem.
export function provedoresGratuitos(catalogo = PROVEDORES_IA) {
  return Object.entries(catalogo)
    .filter(([, meta]) => meta.tipo === 'grátis')
    .map(([id]) => id)
    .sort();
}

// Só conta conexão testada com sucesso: chave pendente ou inválida não sustenta um ciclo.
export function conexoesDoPerfilGratuito(conexoes, catalogo = PROVEDORES_IA) {
  const permitidos = new Set(provedoresGratuitos(catalogo));
  return conexoes.filter((conexao) => conexao.status === 'ativa' && permitidos.has(conexao.provedor));
}

// Allowlist versionada dos modelos que o ciclo pode pedir, por provedor. Ser "grátis" no catálogo
// vale para a conta, não para todo modelo: o mesmo provedor pode servir modelos pagos. A regra é
// deliberadamente conservadora e congelada aqui (não lida do catálogo em tempo de execução), para
// que uma edição do catálogo nunca amplie o perfil em silêncio. Provedor sem regra é recusado.
//   - openrouter: só o roteador gratuito ou ids com sufixo ':free' (variantes gratuitas).
//   - zai: só os modelos GLM '-flash', que o catálogo declara gratuitos.
//   - demais: exatamente os `candidatos` de texto do catálogo v2 em que o próprio catálogo diz que
//     o plano gratuito cobre o modelo. Groq, Gemini, Cerebras, Mistral e GitHub não listam modelos
//     no catálogo, então ficam sem regra até alguém registrar quais modelos são gratuitos.
const ID_OPENROUTER_FREE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*:free$/;

export const MODELOS_GRATUITOS = Object.freeze({
  versao: 1,
  catalogoVersao: 2,
  regras: Object.freeze({
    openrouter: Object.freeze({ exatos: Object.freeze(['openrouter/free']), padrao: ID_OPENROUTER_FREE }),
    zai: Object.freeze({ exatos: Object.freeze(['glm-4.7-flash', 'glm-4.6-flash', 'glm-4.5-flash', 'glm-4-flash']) }),
    nvidia: Object.freeze({ exatos: Object.freeze(['openai/gpt-oss-120b', 'qwen/qwen3-coder-480b-a35b-instruct', 'deepseek-ai/deepseek-v3.1', 'meta/llama-3.3-70b-instruct']) }),
    sambanova: Object.freeze({ exatos: Object.freeze(['gpt-oss-120b', 'DeepSeek-V3.1', 'Meta-Llama-3.3-70B-Instruct']) }),
    cohere: Object.freeze({ exatos: Object.freeze(['command-a-03-2025']) }),
    ollama: Object.freeze({ exatos: Object.freeze(['kimi-k2.7-code', 'glm-5.3', 'gpt-oss:120b', 'deepseek-v4.1-flash', 'glm-5.3-flash']) }),
    ovh: Object.freeze({ exatos: Object.freeze(['gpt-oss-120b', 'Qwen3.8-27B', 'DeepSeek-V4.1-Flash-1017', 'Qwen3.5-397B-A17B', 'Meta-Llama-3_3-70B-Instruct']) }),
    siliconflow: Object.freeze({ exatos: Object.freeze(['Qwen/Qwen3-8B', 'THUDM/GLM-4-9B-0414', 'deepseek-ai/DeepSeek-R1-0528-Qwen3-8B', 'Qwen/Qwen2.5-Coder-7B-Instruct', 'Qwen/Qwen2.5-7B-Instruct']) }),
    cloudflare: Object.freeze({ exatos: Object.freeze(['@cf/openai/gpt-oss-120b', '@cf/qwen/qwen2.5-coder-32b-instruct', '@cf/meta/llama-3.3-70b-instruct-fp8-fast']) }),
  }),
});

// O provedor precisa ser grátis no catálogo E o modelo precisa estar na regra daquele provedor.
export function modeloGratuitoPermitido(provedor, modelo, { catalogo = PROVEDORES_IA, allowlist = MODELOS_GRATUITOS } = {}) {
  if (typeof provedor !== 'string' || typeof modelo !== 'string' || !modelo) return false;
  if (!provedoresGratuitos(catalogo).includes(provedor)) return false;
  if (!Object.hasOwn(allowlist.regras, provedor)) return false;
  const regra = allowlist.regras[provedor];
  return regra.exatos.includes(modelo) || Boolean(regra.padrao?.test(modelo));
}
