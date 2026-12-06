import crypto from 'node:crypto';
import { ETAPAS_COPILOTO, extrairJson, montarPrompt } from '../../../shared/copiloto/etapas.js';
import { ErroForge } from '../../lib/erro.js';
import { formatarIssues } from '../../lib/validar.js';

// Copiloto (ADR-004 e ADR-013). Provedor padrão: IA Grátis, pelo motor local, custo zero.
// Desligado por padrão. Ligado mas sem motor, ou com falha, devolve o fallback determinístico:
// todo fluxo do Forge segue funcionando sem IA (princípio nº 2).
const CHAVE_CONFIG = 'copilotoIa';
const TIMEOUT_MS = 60000;

export function criarServicoCopiloto({ db, acessoIa, fetchFn = fetch, registrarEvento = () => true }) {
  const ler = db.prepare('SELECT valor FROM settings WHERE chave = ?');
  const gravar = db.prepare(`
    INSERT INTO settings (chave, valor, atualizado_em) VALUES (?, ?, ?)
    ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor, atualizado_em = excluded.atualizado_em
  `);
  const registrarChamada = db.prepare(`
    INSERT INTO copilot_calls (id, project_id, etapa, modelo, tokens_entrada, tokens_saida, custo_estimado, estado, criado_em, duracao_ms)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
  `);

  function config() {
    let ligado = false;
    try {
      ligado = Boolean(JSON.parse(ler.get(CHAVE_CONFIG)?.valor ?? 'null')?.ligado);
    } catch {
      // valor corrompido: desligado
    }
    return { ligado, provedor: 'ia-gratis' };
  }

  function configurar({ ligado }) {
    gravar.run(CHAVE_CONFIG, JSON.stringify({ ligado }), new Date().toISOString());
    registrarEvento(ligado ? 'copiloto.ligado' : 'copiloto.desligado');
    return config();
  }

  async function chamar(acesso, alias, mensagens) {
    const r = await fetchFn(`${acesso.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${acesso.chave}` },
      body: JSON.stringify({ model: alias, temperature: 0.3, max_tokens: 2000, messages: mensagens }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`motor respondeu ${r.status}`);
    const j = await r.json();
    return { texto: j.choices?.[0]?.message?.content ?? '', uso: j.usage ?? {} };
  }

  async function sugerir({ etapa, entrada, projetoId = null }) {
    if (!config().ligado) throw new ErroForge('FORGE_COPILOT_DISABLED');
    const def = ETAPAS_COPILOTO[etapa];
    if (!def) {
      const mensagem = `Etapa do copiloto desconhecida: ${etapa}.`;
      throw new ErroForge('FORGE_VALIDATION', mensagem, { issues: [{ caminho: 'etapa', mensagem }] });
    }
    const validada = def.entrada.safeParse(entrada);
    if (!validada.success) throw new ErroForge('FORGE_VALIDATION', undefined, { issues: formatarIssues(validada.error) });
    const dados = validada.data;
    const base = { etapa, versao: def.versao };
    const fallback = (motivo) => ({ ...base, origem: 'fallback', motivo, saida: def.fallback(dados) });

    const acesso = acessoIa();
    if (!acesso) return fallback('O motor de IA está desligado. Usei o caminho padrão.');

    const { sistema, usuario } = montarPrompt(etapa, dados);
    const mensagens = [{ role: 'system', content: sistema }, { role: 'user', content: usuario }];
    const inicio = Date.now();
    let estado = 'erro';
    let tokens = { prompt_tokens: 0, completion_tokens: 0 };
    let resultado;
    try {
      for (let tentativa = 0; tentativa < 2 && !resultado; tentativa += 1) {
        const { texto, uso } = await chamar(acesso, def.alias, mensagens);
        tokens = { prompt_tokens: tokens.prompt_tokens + (uso.prompt_tokens ?? 0), completion_tokens: tokens.completion_tokens + (uso.completion_tokens ?? 0) };
        const saida = def.saida.safeParse(extrairJson(texto));
        if (saida.success) {
          resultado = { ...base, origem: 'copiloto', motivo: null, saida: saida.data };
          estado = 'sucesso';
        } else {
          estado = 'invalido';
          // reparo: devolve ao modelo o que ele mandou e pede só o JSON no formato
          mensagens.push({ role: 'assistant', content: String(texto).slice(0, 4000) }, { role: 'user', content: 'A resposta não estava no formato pedido. Responda só com o JSON, exatamente no formato indicado.' });
        }
      }
    } catch (erro) {
      estado = erro?.name === 'TimeoutError' ? 'timeout' : 'erro';
    }
    registrarChamada.run(crypto.randomUUID(), projetoId, etapa, `ia-gratis/${def.alias}`, tokens.prompt_tokens, tokens.completion_tokens, estado, new Date().toISOString(), Date.now() - inicio);
    return resultado ?? fallback(estado === 'invalido' ? 'A IA respondeu fora do formato. Usei o caminho padrão.' : 'A IA não respondeu. Usei o caminho padrão.');
  }

  return { config, configurar, sugerir, ligado: () => config().ligado };
}
