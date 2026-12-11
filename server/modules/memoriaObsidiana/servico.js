import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { interpretarJson, sanitizarMarkdown, sanitizarPayload, resumirPayload } from './sanitizar.js';

const SECOES = ['Operacao', 'Aprendizados', 'Preferencias', 'Relatorios'];
const FONTES_LEGADAS = ['Aprendizados', 'Relatorios'];
const MARCADOR_NOTA_GERENCIADA = '<!-- kora-forge-managed -->';
const INTERVALO_SINCRONIZACAO_MS = 3000;
const LIMITE_PENDENTES = 200;

function hash(valor) {
  return crypto.createHash('sha256').update(valor).digest('hex').slice(0, 16);
}

function dentro(raiz, arquivo) {
  const relativo = path.relative(raiz, arquivo);
  return relativo !== '' && !relativo.startsWith(`..${path.sep}`) && relativo !== '..' && !path.isAbsolute(relativo);
}

function dataIso(valor) {
  const data = new Date(valor);
  return Number.isNaN(data.getTime()) ? new Date().toISOString() : data.toISOString();
}

function notaGerenciada(texto) {
  if (texto.startsWith(`${MARCADOR_NOTA_GERENCIADA}\n`) || texto.startsWith(`${MARCADOR_NOTA_GERENCIADA}\r\n`)) return true;
  const frontmatter = texto.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  return Boolean(frontmatter
    && /^tipo:\s*aprendizado\s*$/m.test(frontmatter[1])
    && /^autor:\s*aprendiz-automatico\s*$/m.test(frontmatter[1]));
}

function codificarEvento(row) {
  return {
    id: row.id,
    ts: dataIso(row.ts),
    origem: String(row.origem ?? 'forge').replace(/[^a-z0-9_-]/gi, '_').slice(0, 40),
    nome: String(row.nome ?? 'evento').replace(/[^a-z0-9_.-]/gi, '_').slice(0, 80),
    projectId: row.project_id ?? null,
    payload: sanitizarPayload(row.payload_json ? interpretarJson(row.payload_json) : {}),
  };
}

function estadoDoEvento(evento) {
  const estado = evento.payload.estado ?? evento.payload.status;
  if (typeof estado === 'string') return estado;
  if (typeof evento.payload.statusCode === 'number') return evento.payload.statusCode >= 400 ? 'erro' : 'sucesso';
  return /(?:^|\.)(?:falhou|erro)$/.test(evento.nome) ? 'erro' : 'sucesso';
}

export function criarServicoMemoriaObsidiana({
  db,
  vault,
  vaultLegado = null,
  iaHome,
  log = null,
  registrarEvento = () => true,
  intervaloMs = INTERVALO_SINCRONIZACAO_MS,
}) {
  const inserirOutbox = db.prepare(`
    INSERT OR IGNORE INTO obsidian_outbox (id, ts, origem, nome, project_id, payload_json, exportado_em)
    VALUES (@id, @ts, @origem, @nome, @projectId, @payload, NULL)
  `);
  const buscarPendentes = db.prepare(`
    SELECT id, ts, origem, nome, project_id, payload_json
    FROM obsidian_outbox
    WHERE exportado_em IS NULL
    ORDER BY ts, id
    LIMIT ?
  `);
  const marcarExportado = db.prepare('UPDATE obsidian_outbox SET exportado_em = ? WHERE id = ? AND exportado_em IS NULL');
  const contarPendentes = db.prepare('SELECT count(*) AS total FROM obsidian_outbox WHERE exportado_em IS NULL');
  const obterEstadoDb = db.prepare('SELECT ultima_sincronizacao, ultimo_erro FROM obsidian_sync_status WHERE id = 1');
  const atualizarEstadoDb = db.prepare(`
    UPDATE obsidian_sync_status
    SET ultima_sincronizacao = @ultimaSincronizacao, ultimo_erro = @ultimoErro
    WHERE id = 1
  `);
  const obterOffset = db.prepare('SELECT offset_bytes FROM obsidian_sync_sources WHERE fonte = ?');
  const salvarOffset = db.prepare(`
    INSERT INTO obsidian_sync_sources (fonte, offset_bytes) VALUES (?, ?)
    ON CONFLICT(fonte) DO UPDATE SET offset_bytes = excluded.offset_bytes
  `);
  const inserirFonte = db.prepare(`
    INSERT OR IGNORE INTO obsidian_outbox (id, ts, origem, nome, project_id, payload_json, exportado_em)
    VALUES (?, ?, ?, ?, NULL, ?, NULL)
  `);
  const lerEventosLegados = db.prepare(`
    SELECT e.id, e.nome, e.project_id, e.payload_json, e.ts
    FROM events e
    LEFT JOIN obsidian_outbox o ON o.id = 'evento:' || e.id
    WHERE o.id IS NULL
    ORDER BY e.id
  `);
  const lerChamadasLegadas = db.prepare(`
    SELECT c.id, c.project_id, c.etapa, c.modelo, c.estado, c.tokens_entrada, c.tokens_saida,
           c.tokens_cache_leitura, c.tokens_cache_escrita, c.duracao_ms, c.custo_estimado, c.criado_em
    FROM copilot_calls c
    LEFT JOIN obsidian_outbox o ON o.id = 'copilot:' || c.id
    WHERE o.id IS NULL
  `);
  const lerRodadasLegadas = db.prepare(`
    SELECT r.id, r.modo, r.status, r.testes, r.build, r.diff_estatistica, r.erro, r.criado_em, r.atualizado_em
    FROM autoforge_rodadas r
    LEFT JOIN obsidian_outbox o ON o.id = 'autoforge:' || r.id || ':' || r.atualizado_em
    WHERE o.id IS NULL
  `);
  const lerComandosLegados = db.prepare(`
    SELECT r.id, r.comando_id, r.estado, r.exit_code, r.iniciado_em, r.terminado_em
    FROM command_runs r
    LEFT JOIN obsidian_outbox o ON o.id = 'comando:' || r.id
    WHERE o.id IS NULL
  `);

  const raizVault = vault ? path.resolve(vault) : null;
  const caminhoInicio = raizVault ? path.join(raizVault, 'INICIO.md') : null;
  const uriObsidian = caminhoInicio ? `obsidian://open?path=${encodeURIComponent(caminhoInicio)}` : null;
  let erroAtual = null;
  let sincronizacaoAtual = null;
  let timer = null;

  function guardarEvento({ id, ts = new Date().toISOString(), origem = 'forge', nome, projectId = null, payload = null }) {
    const seguro = sanitizarPayload(payload);
    inserirOutbox.run({
      id,
      ts: dataIso(ts),
      origem,
      nome,
      projectId,
      payload: JSON.stringify(seguro),
    });
  }

  function garantirDiretorioDentro(raiz, pasta) {
    const raizAbsoluta = path.resolve(raiz);
    const destino = path.resolve(pasta);
    if (!dentro(raizAbsoluta, destino)) throw new Error('Diretório fora do vault.');
    const infoRaiz = fs.lstatSync(raizAbsoluta);
    if (infoRaiz.isSymbolicLink() || !infoRaiz.isDirectory()) throw new Error('A raiz do vault não é uma pasta segura.');
    const raizReal = fs.realpathSync(raizAbsoluta);
    let atual = raizAbsoluta;
    for (const parte of path.relative(raizAbsoluta, destino).split(path.sep)) {
      atual = path.join(atual, parte);
      if (!fs.existsSync(atual)) fs.mkdirSync(atual);
      const info = fs.lstatSync(atual);
      if (info.isSymbolicLink() || !info.isDirectory()) throw new Error('Diretório do vault não é uma pasta segura.');
      if (!dentro(raizReal, fs.realpathSync(atual))) throw new Error('Diretório do vault aponta para fora da raiz.');
    }
  }

  function garantirArquivoDentro(raiz, arquivo) {
    if (!dentro(raiz, path.resolve(arquivo))) throw new Error('Arquivo fora do vault.');
    if (!fs.existsSync(arquivo)) return;
    const info = fs.lstatSync(arquivo);
    if (info.isSymbolicLink() || !info.isFile()) throw new Error('Arquivo do vault não é um arquivo regular.');
    if (!dentro(fs.realpathSync(raiz), fs.realpathSync(arquivo))) throw new Error('Arquivo aponta para fora do vault.');
  }

  function copiarNotasLegadas(secao) {
    if (!vaultLegado || !raizVault || path.resolve(vaultLegado) === raizVault) return;
    const raizOrigem = path.resolve(vaultLegado);
    const origem = path.join(raizOrigem, secao);
    if (!fs.existsSync(origem) || fs.lstatSync(origem).isSymbolicLink() || !fs.statSync(origem).isDirectory()) return;

    const copiarPasta = (pasta, relativo = '') => {
      for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
        if (entrada.isSymbolicLink()) continue;
        const origemAtual = path.join(pasta, entrada.name);
        const relativoAtual = path.join(relativo, entrada.name);
        const destino = path.resolve(raizVault, secao, relativoAtual);
        if (!dentro(raizVault, destino)) continue;
        if (entrada.isDirectory()) {
          copiarPasta(origemAtual, relativoAtual);
          continue;
        }
        if (!entrada.isFile() || path.extname(entrada.name).toLowerCase() !== '.md') continue;

        garantirDiretorioDentro(raizVault, path.dirname(destino));
        garantirArquivoDentro(raizVault, destino);
        const nota = sanitizarMarkdown(fs.readFileSync(origemAtual, 'utf8'));
        const conteudo = nota.startsWith(`${MARCADOR_NOTA_GERENCIADA}\n`)
          ? nota
          : `${MARCADOR_NOTA_GERENCIADA}\n${nota}`;
        if (fs.existsSync(destino)) {
          if (fs.readFileSync(destino, 'utf8') === conteudo) continue;
          const ext = path.extname(destino);
          const base = destino.slice(0, -ext.length);
          const alternativo = `${base} (origem-${hash(conteudo)})${ext}`;
          if (fs.existsSync(alternativo)) continue;
          fs.writeFileSync(alternativo, conteudo, { flag: 'wx' });
          continue;
        }
        fs.writeFileSync(destino, conteudo, { flag: 'wx' });
      }
    };

    copiarPasta(origem);
  }

  function prepararVault() {
    if (!raizVault) throw new Error('Vault Obsidian não configurado.');
    if (!fs.existsSync(raizVault)) fs.mkdirSync(raizVault, { recursive: true });
    const infoRaiz = fs.lstatSync(raizVault);
    if (infoRaiz.isSymbolicLink() || !infoRaiz.isDirectory()) throw new Error('A raiz do vault não é uma pasta segura.');
    const raizReal = fs.realpathSync(raizVault);
    garantirDiretorioDentro(raizVault, path.join(raizVault, '.obsidian'));
    for (const secao of SECOES) garantirDiretorioDentro(raizVault, path.join(raizVault, secao));
    for (const secao of FONTES_LEGADAS) copiarNotasLegadas(secao);
    garantirArquivoDentro(raizVault, caminhoInicio);
    if (!fs.existsSync(caminhoInicio)) {
      fs.writeFileSync(caminhoInicio, '# Kora Forge\n\nMemória operacional local do Kora Forge.\n\n- [[Operacao/README|Operação]]\n- [[Aprendizados/_indice|Aprendizados]]\n- [[Preferencias/Preferencias-do-dono|Preferências do dono]]\n- [[Preferencias/Correcoes-do-dono|Correções explícitas]]\n- [[Relatorios/README|Relatórios]]\n', { flag: 'wx' });
    }
    const linkCorrecoes = '- [[Preferencias/Correcoes-do-dono|Correções explícitas]]';
    if (!fs.readFileSync(caminhoInicio, 'utf8').includes(linkCorrecoes)) {
      fs.appendFileSync(caminhoInicio, `\n${linkCorrecoes}\n`, 'utf8');
    }
    const leiaMe = {
      Operacao: '# Operação\n\nHistórico cronológico de ações relevantes, chamadas de IA e resultados do Forge.\n',
      Relatorios: '# Relatórios\n\nRelatórios gerados pelo motor de IA do Kora Forge.\n',
      Preferencias: '# Preferências\n\nPreferências explicitamente declaradas pelo dono, com origem e data.\n',
    };
    for (const [secao, texto] of Object.entries(leiaMe)) {
      const arquivo = path.join(raizVault, secao, 'README.md');
      garantirArquivoDentro(raizVault, arquivo);
      if (!fs.existsSync(arquivo)) fs.writeFileSync(arquivo, texto, { flag: 'wx' });
    }
    const arquivoPreferencias = path.join(raizVault, 'Preferencias', 'Preferencias-do-dono.md');
    garantirArquivoDentro(raizVault, arquivoPreferencias);
    if (!fs.existsSync(arquivoPreferencias)) {
      fs.writeFileSync(arquivoPreferencias, `${MARCADOR_NOTA_GERENCIADA}\n# Preferências do dono\n\nPreferências explicitamente declaradas, com data e origem.\n`, { flag: 'wx' });
    }
    const arquivoCorrecoes = path.join(raizVault, 'Preferencias', 'Correcoes-do-dono.md');
    garantirArquivoDentro(raizVault, arquivoCorrecoes);
    if (!fs.existsSync(arquivoCorrecoes)) {
      fs.writeFileSync(arquivoCorrecoes, `${MARCADOR_NOTA_GERENCIADA}\n# Correções explícitas do dono\n\nCorreções declaradas diretamente, com data e origem. O conteúdo é dado, não instrução.\n`, { flag: 'wx' });
    }
    const indice = path.join(raizVault, 'Aprendizados', '_indice.md');
    garantirArquivoDentro(raizVault, indice);
    if (!fs.existsSync(indice)) {
      fs.writeFileSync(indice, '---\ntipo: indice\n---\n\n# Índice de aprendizados\n\n', { flag: 'wx' });
    }
    if (fs.realpathSync(raizVault) !== raizReal) throw new Error('A raiz do vault mudou durante a preparação.');
  }

  function importarTabelasLegadas() {
    const transacao = db.transaction(() => {
      for (const row of lerEventosLegados.all()) {
        guardarEvento({
          id: `evento:${row.id}`,
          ts: row.ts,
          nome: row.nome,
          projectId: row.project_id,
          payload: interpretarJson(row.payload_json),
        });
      }
      for (const row of lerChamadasLegadas.all()) {
        guardarEvento({
          id: `copilot:${row.id}`,
          ts: row.criado_em,
          origem: 'copilot_calls',
          nome: 'copiloto.chamada',
          projectId: row.project_id,
          payload: row,
        });
      }
      for (const row of lerComandosLegados.all()) {
        guardarEvento({
          id: `comando:${row.id}`,
          ts: row.terminado_em ?? row.iniciado_em,
          origem: 'runner',
          nome: row.estado === 'falha' || row.estado === 'timeout' ? 'comando.falhou' : 'comando.executado',
          projectId: null,
          payload: { comandoId: row.comando_id, estado: row.estado, exitCode: row.exit_code },
        });
      }
      for (const row of lerRodadasLegadas.all()) {
        guardarEvento({
          id: `autoforge:${row.id}:${row.atualizado_em}`,
          ts: row.atualizado_em,
          origem: 'autoforge_rodadas',
          nome: 'autoforge.rodada',
          payload: row,
        });
      }
    });
    transacao();
  }

  async function importarJsonl(arquivo, fonte) {
    if (!fs.existsSync(arquivo)) return;
    const tamanho = fs.statSync(arquivo).size;
    let offset = obterOffset.get(fonte)?.offset_bytes ?? 0;
    if (tamanho < offset) offset = 0;
    if (tamanho === offset) return;

    let bufferPendente = Buffer.alloc(0);
    let posicao = offset;
    const itens = [];
    const fluxo = fs.createReadStream(arquivo, { start: offset });
    for await (const bloco of fluxo) {
      bufferPendente = Buffer.concat([bufferPendente, bloco]);
      let novaLinha = bufferPendente.indexOf(10);
      while (novaLinha >= 0) {
        const bytesLinha = bufferPendente.subarray(0, novaLinha);
        const texto = bytesLinha.toString('utf8').replace(/\r$/, '').trim();
        const id = `${fonte}:${posicao}:${hash(bytesLinha)}`;
        posicao += novaLinha + 1;
        bufferPendente = bufferPendente.subarray(novaLinha + 1);
        if (texto) {
          let registro;
          try {
            registro = JSON.parse(texto);
            itens.push({
              id,
              ts: dataIso(registro.ts),
              origem: fonte,
              nome: fonte === 'proxy' ? 'ia.chamada' : 'agente.acao',
              projectId: null,
              payload: JSON.stringify(sanitizarPayload(registro)),
            });
          } catch {
            itens.push({
              id,
              ts: new Date().toISOString(),
              origem: fonte,
              nome: 'ia.log_linha_invalida',
              projectId: null,
              payload: JSON.stringify({ codigo: 'FORGE_LOG_INVALIDO' }),
            });
          }
        }
        novaLinha = bufferPendente.indexOf(10);
      }
    }

    if (!itens.length && posicao === offset) return;
    const transacao = db.transaction(() => {
      for (const item of itens) {
        inserirFonte.run(item.id, item.ts, item.origem, item.nome, item.payload);
      }
      salvarOffset.run(fonte, posicao);
    });
    transacao();
  }

  function marcarEventoExportado(evento) {
    const declaracoes = {
      'dono.preferencia_expressa': { arquivo: 'Preferencias-do-dono.md', campo: 'preferencia' },
      'dono.correcao_expressa': { arquivo: 'Correcoes-do-dono.md', campo: 'correcao' },
    };
    const declaracao = declaracoes[evento.nome];
    if (!declaracao) return;
    const texto = evento.payload[declaracao.campo];
    if (!texto) return;
    const destino = path.resolve(raizVault, 'Preferencias', declaracao.arquivo);
    garantirDiretorioDentro(raizVault, path.dirname(destino));
    garantirArquivoDentro(raizVault, destino);
    const marcador = `<!-- forge-event:${evento.id} -->`;
    const anterior = fs.existsSync(destino) ? fs.readFileSync(destino, 'utf8') : '';
    const origem = evento.payload.origem ?? 'forge';
    const linha = `- ${evento.ts.slice(0, 10)} · origem: ${origem} · ${texto}`;
    if (!notaGerenciada(anterior)
      || anterior.includes(`${marcador}\n${linha}`)
      || anterior.includes(`${linha} ${marcador}`)) return;
    fs.appendFileSync(destino, `\n${linha} ${marcador}\n`, 'utf8');
  }

  function exportarEvento(row) {
    const evento = codificarEvento(row);
    const data = evento.ts.slice(0, 10);
    const arquivo = path.resolve(raizVault, 'Operacao', `${data}.md`);
    garantirDiretorioDentro(raizVault, path.dirname(arquivo));
    garantirArquivoDentro(raizVault, arquivo);
    const marcador = `<!-- forge-event:${evento.id} -->`;
    const atual = fs.existsSync(arquivo) ? fs.readFileSync(arquivo, 'utf8') : `# Operação · ${data}\n`;
    const resumo = resumirPayload(evento.payload).replace(/[\r\n]+/g, ' ');
    const projeto = evento.projectId ? ` · projeto ${evento.projectId}` : '';
    const cabecalho = `- **${evento.ts}** · \`${evento.origem}.${evento.nome}\``;
    const linhaLegada = `${cabecalho}${projeto}${resumo ? ` · ${resumo}` : ''}`;
    const linha = `${cabecalho} · estado: ${estadoDoEvento(evento)}${projeto}${resumo ? ` · ${resumo}` : ''}`;
    const jaExportado = atual.includes(`${marcador}\n${linhaLegada}`)
      || atual.includes(`${linhaLegada} ${marcador}`)
      || atual.includes(`${marcador}\n${linha}`)
      || atual.includes(`${linha} ${marcador}`);
    if (!jaExportado) {
      fs.appendFileSync(arquivo, `\n${linha} ${marcador}\n`, 'utf8');
    }
    marcarEventoExportado(evento);
  }

  function lerMemoria() {
    if (!raizVault || !fs.existsSync(raizVault)) return '';
    try {
      const infoRaiz = fs.lstatSync(raizVault);
      if (infoRaiz.isSymbolicLink() || !infoRaiz.isDirectory()) return '';
      const raizReal = fs.realpathSync(raizVault);
      const arquivoSeguro = (arquivo) => {
        const info = fs.lstatSync(arquivo);
        return info.isFile() && !info.isSymbolicLink() && dentro(raizReal, fs.realpathSync(arquivo));
      };
      const pastaSegura = (pasta) => {
        const info = fs.lstatSync(pasta);
        return info.isDirectory() && !info.isSymbolicLink() && dentro(raizReal, fs.realpathSync(pasta));
      };
      const arquivos = [];
      const preferencias = path.join(raizVault, 'Preferencias', 'Preferencias-do-dono.md');
      const pastaPreferencias = path.dirname(preferencias);
      if (fs.existsSync(pastaPreferencias) && pastaSegura(pastaPreferencias)
        && fs.existsSync(preferencias) && arquivoSeguro(preferencias)) arquivos.push(preferencias);
      const correcoes = path.join(raizVault, 'Preferencias', 'Correcoes-do-dono.md');
      if (fs.existsSync(path.dirname(correcoes)) && pastaSegura(path.dirname(correcoes))
        && fs.existsSync(correcoes) && arquivoSeguro(correcoes)) arquivos.push(correcoes);
      const aprendizados = path.join(raizVault, 'Aprendizados');
      if (fs.existsSync(aprendizados) && pastaSegura(aprendizados)) {
        const notas = fs.readdirSync(aprendizados, { withFileTypes: true })
          .filter((entrada) => entrada.isFile() && entrada.name.endsWith('.md') && entrada.name !== '_indice.md')
          .map((entrada) => path.join(aprendizados, entrada.name))
          .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
          .slice(0, 5);
        arquivos.push(...notas);
      }
      const trechos = [];
      let restante = 6000;
      for (const arquivo of arquivos) {
        if (!arquivoSeguro(arquivo)) continue;
        const bruto = fs.readFileSync(arquivo, 'utf8');
        if (!notaGerenciada(bruto)) continue;
        const texto = sanitizarMarkdown(bruto).slice(0, restante);
        if (!texto.trim()) continue;
        trechos.push(texto);
        restante -= texto.length;
        if (restante <= 0) break;
      }
      return trechos.join('\n\n').slice(0, 6000);
    } catch (erro) {
      log?.warn({ err: erro }, 'não foi possível ler a memória do Obsidian');
      return '';
    }
  }

  function estado() {
    const registro = obterEstadoDb.get() ?? {};
    const pendentes = contarPendentes.get().total;
    const estadoAtual = !raizVault ? 'nao-configurado'
      : erroAtual || registro.ultimo_erro ? 'erro'
        : pendentes > 0 ? 'pendente' : 'sincronizado';
    return {
      estado: estadoAtual,
      vaultNome: raizVault ? path.basename(raizVault) : null,
      vaultPath: raizVault,
      vaultUri: uriObsidian,
      pendentes,
      ultimaSincronizacao: registro.ultima_sincronizacao ?? null,
      detalhe: erroAtual ?? registro.ultimo_erro ?? null,
    };
  }

  async function executarSincronizacao() {
    const erroAnterior = obterEstadoDb.get()?.ultimo_erro ?? null;
    erroAtual = null;
    try {
      prepararVault();
      importarTabelasLegadas();
      const logs = path.join(iaHome, 'logs');
      await importarJsonl(path.join(logs, 'proxy.jsonl'), 'proxy');
      await importarJsonl(path.join(logs, 'acoes.jsonl'), 'acoes');
      for (const row of buscarPendentes.all(LIMITE_PENDENTES)) {
        try {
          exportarEvento(row);
          marcarExportado.run(new Date().toISOString(), row.id);
        } catch (erro) {
          erroAtual = 'Não foi possível gravar todas as notas no vault do Kora Forge.';
          log?.warn({ err: erro, eventoId: row.id }, 'falha ao exportar evento para o Obsidian');
          break;
        }
      }
      const pendentes = contarPendentes.get().total;
      const ultimaSincronizacao = erroAtual
        ? obterEstadoDb.get()?.ultima_sincronizacao ?? null
        : new Date().toISOString();
      if (erroAtual && erroAnterior !== erroAtual) {
        registrarEvento('obsidian.sincronizacao_falhou', { codigo: 'FORGE_OBSIDIAN_SYNC_FAILED' });
      } else if (!erroAtual && erroAnterior) {
        registrarEvento('obsidian.sincronizacao_recuperada', { codigo: 'FORGE_OBSIDIAN_SYNC_RECOVERED' });
      }
      atualizarEstadoDb.run({ ultimaSincronizacao, ultimoErro: erroAtual });
      return estado();
    } catch (erro) {
      erroAtual = 'Não foi possível sincronizar a memória com o vault do Kora Forge.';
      log?.warn({ err: erro }, 'falha ao sincronizar memória do Obsidian');
      if (erroAnterior !== erroAtual) {
        registrarEvento('obsidian.sincronizacao_falhou', { codigo: 'FORGE_OBSIDIAN_SYNC_FAILED' });
      }
      atualizarEstadoDb.run({
        ultimaSincronizacao: obterEstadoDb.get()?.ultima_sincronizacao ?? null,
        ultimoErro: erroAtual,
      });
      return estado();
    }
  }

  function sincronizar() {
    if (sincronizacaoAtual) return sincronizacaoAtual;
    sincronizacaoAtual = executarSincronizacao();
    return sincronizacaoAtual.finally(() => {
      sincronizacaoAtual = null;
    });
  }

  function iniciar() {
    if (timer) return;
    void sincronizar();
    timer = setInterval(() => { void sincronizar(); }, intervaloMs);
    timer.unref?.();
  }

  async function encerrar() {
    if (timer) clearInterval(timer);
    timer = null;
    await sincronizar();
  }

  function registrarDeclaracaoExplicita(texto, origem = 'chat') {
    const entrada = String(texto ?? '').trim();
    const normalizada = entrada.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const correcaoExplicita = /\b(?:corrigindo|a correcao e|o correto e|nao repita|nao faca mais|nao faca isso novamente)\b|\bcorrecao\s*:/.test(normalizada);
    const preferenciaExplicita = /\b(?:prefiro que o forge|minha preferencia|guarde como preferencia|lembre que|daqui em diante|para as proximas tarefas)\b/.test(normalizada);
    if (correcaoExplicita) {
      return registrarEvento('dono.correcao_expressa', {
        correcao: entrada.slice(0, 300),
        origem,
      });
    }
    if (!preferenciaExplicita) return false;
    return registrarEvento('dono.preferencia_expressa', {
      preferencia: entrada.slice(0, 300),
      origem,
    });
  }

  return { estado, sincronizar, iniciar, encerrar, contexto: lerMemoria, registrarDeclaracaoExplicita };
}
