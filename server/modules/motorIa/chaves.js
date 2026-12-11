import fs from 'node:fs';
import path from 'node:path';
import { extrairChaves } from '../../../shared/ia/detectar.js';
import { calcularRanking } from '../../../shared/ia/ranking.js';
import { ErroForge } from '../../lib/erro.js';
import { PROVEDORES_IA, criarConexaoIa, lerChaveIa, listarConexoesIa, marcarTeste, removerConexaoIa } from './conexoes.js';

// Como testar uma chave em cada provedor: uma chamada barata que exige autenticação.
const TESTES = {
  anthropic: {
    url: 'https://api.anthropic.com/v1/models?limit=1',
    cabecalho: 'x-api-key',
    cabecalhos: { 'anthropic-version': '2023-06-01' },
  },
  groq: { url: 'https://api.groq.com/openai/v1/models' },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', cabecalho: 'x-goog-api-key' },
  openrouter: { url: 'https://openrouter.ai/api/v1/key' },
  cerebras: { url: 'https://api.cerebras.ai/v1/models' },
  mistral: { url: 'https://api.mistral.ai/v1/models' },
  github: { url: 'https://models.github.ai/catalog/models' },
  sambanova: { url: 'https://api.sambanova.ai/v1/models' },
  cohere: { url: 'https://api.cohere.com/v1/models' },
  huggingface: { url: 'https://huggingface.co/api/whoami-v2' },
  cloudflare: { url: 'https://api.cloudflare.com/client/v4/user/tokens/verify' },
  nvidia: {
    url: 'https://integrate.api.nvidia.com/v1/chat/completions',
    method: 'POST',
    corpo: { model: 'meta/llama-3.1-8b-instruct', messages: [{ role: 'user', content: 'ok' }], max_tokens: 1 },
  },
};

function testeDoProvedor(provedor) {
  if (TESTES[provedor]) return TESTES[provedor];
  return { url: `${PROVEDORES_IA[provedor].api_base.replace(/\/$/, '')}/models` };
}

export function criarServicoChavesIa({ db, cofre, motorIa, iaHome, fetchFn = fetch, registrarEvento = () => true }) {
  function provedores() {
    const conexoes = listarConexoesIa(db);
    return Object.entries(PROVEDORES_IA).map(([id, m]) => ({
      id,
      nome: m.nome,
      link: m.link,
      dica: m.dica ?? '',
      tipo: m.tipo ?? '',
      formato: m.formato ?? '',
      auto: Boolean(m.prefixo),
      chaves: conexoes.filter((c) => c.provedor === id).map(({ id: cid, alias, status, testadaEm }) => ({ id: cid, alias, status, testadaEm })),
    }));
  }

  function colar(texto, provedorFixo) {
    if (cofre.estado() !== 'destrancado') throw new ErroForge('FORGE_VAULT_LOCKED');
    if (provedorFixo && !PROVEDORES_IA[provedorFixo]) {
      const mensagem = `Provedor desconhecido: ${provedorFixo}.`;
      throw new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho: 'provedor', mensagem }] });
    }
    const existentes = new Set(listarConexoesIa(db).map((c) => lerChaveIa(cofre, c.id)));
    const resultado = { adicionadas: [], repetidas: 0, desconhecidas: 0 };
    for (const { valor, provedor } of extrairChaves(texto)) {
      const alvo = provedorFixo ?? provedor;
      if (existentes.has(valor)) {
        resultado.repetidas += 1;
        continue;
      }
      if (!alvo) {
        resultado.desconhecidas += 1;
        continue;
      }
      const criada = criarConexaoIa(db, cofre, alvo, valor);
      existentes.add(valor);
      resultado.adicionadas.push({ alias: criada.alias, provedor: alvo, nome: PROVEDORES_IA[alvo].nome });
    }
    if (resultado.adicionadas.length) {
      if (resultado.adicionadas.some(({ provedor: id }) => PROVEDORES_IA[id].enviar_ao_motor !== false)) {
        motorIa.marcarPendente();
      }
      registrarEvento('ia.chaves_adicionadas', { aliases: resultado.adicionadas.map((a) => a.alias) });
    }
    return resultado;
  }

  function buscarConexao(id) {
    const c = listarConexoesIa(db).find((x) => x.id === id);
    if (!c) throw new ErroForge('FORGE_NOT_FOUND', 'Chave não encontrada.');
    return c;
  }

  async function testar(id) {
    const c = buscarConexao(id);
    if (cofre.estado() !== 'destrancado') throw new ErroForge('FORGE_VAULT_LOCKED');
    const bruto = lerChaveIa(cofre, id);
    const valor = PROVEDORES_IA[c.provedor].conta_na_chave && bruto.includes(':') ? bruto.split(':').slice(1).join(':') : bruto;
    const t = testeDoProvedor(c.provedor);
    const headers = {
      ...(t.cabecalho ? { [t.cabecalho]: valor } : { Authorization: `Bearer ${valor}` }),
      ...(t.cabecalhos ?? {}),
    };
    let resultado;
    let codigo = null;
    const inicio = performance.now();
    try {
      const r = await fetchFn(t.url, {
        method: t.method ?? 'GET',
        headers: { ...headers, ...(t.corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: t.corpo ? JSON.stringify(t.corpo) : undefined,
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) resultado = { ok: true, detalhe: 'funcionando' };
      else if (r.status === 401 || r.status === 403) resultado = { ok: false, detalhe: 'chave inválida ou sem permissão' };
      else if (r.status === 429) resultado = { ok: true, detalhe: 'válida, mas sem cota agora (429)' };
      else resultado = { ok: false, detalhe: `erro ${r.status}` };
      if (!r.ok && r.status !== 429) codigo = r.status === 401 || r.status === 403
        ? 'FORGE_PROVIDER_AUTH'
        : 'FORGE_PROVIDER_HTTP_ERROR';
    } catch (erro) {
      resultado = { ok: false, detalhe: 'sem conexão com o provedor' };
      codigo = erro?.name === 'TimeoutError' ? 'FORGE_PROVIDER_TIMEOUT' : 'FORGE_PROVIDER_NETWORK';
    }
    marcarTeste(db, id, resultado.ok);
    registrarEvento('ia.chave_testada', {
      provedor: c.provedor,
      operacao: 'teste_conexao',
      estado: resultado.ok ? 'sucesso' : 'erro',
      duracaoMs: Math.max(0, Math.round(performance.now() - inicio)),
      ...(codigo ? { codigo } : {}),
    });
    return resultado;
  }

  function remover(id) {
    const conexao = buscarConexao(id);
    removerConexaoIa(db, id);
    if (PROVEDORES_IA[conexao.provedor].enviar_ao_motor !== false) motorIa.marcarPendente();
    registrarEvento('ia.chave_removida');
    return { ok: true };
  }

  function ranking() {
    const contagem = {};
    for (const c of listarConexoesIa(db)) contagem[c.provedor] = (contagem[c.provedor] ?? 0) + 1;
    const semCota = {};
    try {
      const bloqueios = JSON.parse(fs.readFileSync(path.join(iaHome, 'logs', 'bloqueios.json'), 'utf8'));
      const agora = Date.now() / 1000;
      for (const b of Object.values(bloqueios)) {
        if (b.ate > agora && b.provedor && PROVEDORES_IA[b.provedor]) {
          const hora = new Date(b.ate * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
          semCota[b.provedor] = hora;
        }
      }
    } catch {
      // sem arquivo de bloqueios: ninguém está sem cota
    }
    return calcularRanking({ contagem, semCota });
  }

  return { provedores, colar, testar, remover, ranking };
}
