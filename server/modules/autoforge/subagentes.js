const ATIVIDADE_POR_FERRAMENTA = {
  bash: 'Executando uma verificação',
  edit: 'Editando arquivos',
  glob: 'Buscando arquivos',
  grep: 'Buscando informações',
  multiedit: 'Editando arquivos',
  read: 'Lendo contexto',
  task: 'Coordenando subagentes',
  webfetch: 'Consultando documentação',
  write: 'Escrevendo alterações',
};

const FERRAMENTAS_COM_ARQUIVO = new Map([
  ['edit', 'Mexendo em'],
  ['multiedit', 'Mexendo em'],
  ['write', 'Mexendo em'],
  ['read', 'Lendo'],
]);

// O balão mostra onde o agente está mexendo sem expor o caminho inteiro do disco.
function nomeDoArquivo(caminho) {
  const partes = String(caminho ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\\/g, '/')
    .split('/')
    .filter(Boolean);
  if (!partes.length) return '';
  return partes.slice(-2).join('/').slice(0, 48);
}

function atividadeDaFerramenta(parte) {
  const entrada = parte?.state?.input ?? {};
  const arquivo = nomeDoArquivo(entrada.filePath ?? entrada.path ?? entrada.file);
  const prefixo = FERRAMENTAS_COM_ARQUIVO.get(parte?.tool);
  if (arquivo && prefixo) return `${prefixo} ${arquivo}`;
  return ATIVIDADE_POR_FERRAMENTA[parte?.tool] ?? 'Trabalhando na tarefa';
}

function limitarTexto(valor, limite) {
  return String(valor ?? '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\b(?:sk-[A-Za-z0-9_-]{8,}|Bearer\s+\S+)\b/gi, '[redigido]')
    .replace(/\b(?:api[_-]?key|token|password|secret)\s*[:=]\s*\S+/gi, '[redigido]')
    .replace(/(?:[A-Za-z]:[\\/]|(?:^|\s)\.{0,2}[\\/])\S+/g, '[arquivo]')
    .replace(/(?:[A-Za-z0-9_.-]+[\\/])+[A-Za-z0-9_.-]+/g, '[arquivo]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limite);
}

function identificarSessao(evento) {
  return evento?.properties?.sessionID ?? evento?.properties?.info?.id ?? null;
}

function obterMetadadosTarefa(parte) {
  const estado = parte?.state ?? {};
  const entrada = estado.input ?? {};
  const metadados = estado.metadata ?? {};
  const idSessao = metadados.sessionId ?? metadados.sessionID ?? null;
  const papel = limitarTexto(entrada.subagent_type, 40);
  const tarefa = limitarTexto(entrada.description, 180);
  if (!papel || !tarefa) return null;
  return { idSessao, papel, tarefa, statusChamada: estado.status };
}

function criarAgente(id, tarefa) {
  return {
    id,
    papel: tarefa.papel,
    tarefa: tarefa.tarefa,
    atividade: 'Iniciando tarefa',
    estado: 'trabalhando',
  };
}

export function criarRastreadorSubagentes(aoAtualizar = () => {}, aoFerramenta = () => {}) {
  let sessaoRaiz = null;
  let atividadePrincipal = null;
  const sessoes = new Map();
  const chamadas = new Map();
  const agentes = new Map();
  const ferramentasRegistradas = new Set();

  function notificar() {
    aoAtualizar(listar(), atividadePrincipal);
  }

  function obterChamada(pai, idSessao, idParte) {
    if (idSessao) {
      const explicita = chamadas.get(idSessao);
      if (explicita) return explicita;
    }
    if (idParte) {
      const existente = chamadas.get(idParte);
      if (existente) return existente;
    }
    const pendente = [...chamadas.values()].find((chamada) => (
      chamada.pai === pai && !chamada.idSessao && chamada.statusChamada === 'running'
    ));
    return pendente ?? null;
  }

  function vincularAgente(idSessao, chamada) {
    if (!idSessao || !chamada || !sessoes.has(idSessao)) return;
    chamada.idSessao = idSessao;
    chamadas.set(idSessao, chamada);
    if (!agentes.has(idSessao)) agentes.set(idSessao, criarAgente(idSessao, chamada));
    const agente = agentes.get(idSessao);
    if (chamada.statusChamada === 'completed') {
      agente.estado = 'concluido';
      agente.atividade = 'Tarefa concluída';
    } else if (chamada.statusChamada === 'error') {
      agente.estado = 'falhou';
      agente.atividade = 'Tarefa interrompida';
    }
    notificar();
  }

  function atualizarChamada(pai, parte) {
    if (parte?.type !== 'tool' || parte.tool !== 'task') return;
    const metadados = obterMetadadosTarefa(parte);
    if (!metadados) return;
    const idParte = parte.id;
    let chamada = obterChamada(pai, metadados.idSessao, idParte);
    if (!chamada) {
      chamada = { pai, ...metadados };
    } else {
      Object.assign(chamada, {
        ...metadados,
        idSessao: metadados.idSessao ?? chamada.idSessao,
      });
    }
    if (idParte) chamadas.set(idParte, chamada);
    if (metadados.idSessao) chamadas.set(metadados.idSessao, chamada);
    if (metadados.idSessao) vincularAgente(metadados.idSessao, chamada);

    const agente = chamada.idSessao ? agentes.get(chamada.idSessao) : null;
    if (!agente) return;
    if (metadados.statusChamada === 'completed') {
      agente.estado = 'concluido';
      agente.atividade = 'Tarefa concluída';
    } else if (metadados.statusChamada === 'error') {
      agente.estado = 'falhou';
      agente.atividade = 'Tarefa interrompida';
    } else {
      agente.estado = 'trabalhando';
    }
    notificar();
  }

  function receberEvento(evento) {
    const propriedades = evento?.properties ?? {};
    const tipo = evento?.type;

    if (tipo === 'session.created') {
      const informacao = propriedades.info ?? {};
      const id = informacao.id ?? propriedades.sessionID;
      const pai = informacao.parentID ?? null;
      if (!id) return;
      if (!pai && !sessaoRaiz) {
        sessaoRaiz = id;
        sessoes.set(id, null);
        return;
      }
      if (pai !== sessaoRaiz && !sessoes.has(pai)) return;
      sessoes.set(id, pai);
      const chamada = obterChamada(pai, id, null);
      if (chamada) vincularAgente(id, chamada);
      return;
    }

    const idSessao = identificarSessao(evento);
    if (!idSessao || !sessoes.has(idSessao)) return;

    if (tipo === 'message.part.updated') {
      const parte = propriedades.part;
      if (parte?.type === 'tool' && ['running', 'completed', 'error'].includes(parte.state?.status)) {
        const chave = `${idSessao}:${parte.id ?? parte.tool}:${parte.state.status}`;
        if (!ferramentasRegistradas.has(chave)) {
          ferramentasRegistradas.add(chave);
          aoFerramenta({ ferramenta: parte.tool, status: parte.state.status });
        }
      }
      if (idSessao === sessaoRaiz && parte?.type === 'tool') {
        const status = parte.state?.status;
        if (status === 'running') {
          atividadePrincipal = atividadeDaFerramenta(parte);
          notificar();
        } else if (status === 'error') {
          atividadePrincipal = 'Investigando uma falha';
          notificar();
        }
      }
      if (idSessao !== sessaoRaiz) {
        const agente = agentes.get(idSessao);
        if (agente && parte?.type === 'tool') {
          const status = parte.state?.status;
          if (status === 'running') {
            agente.estado = 'trabalhando';
            agente.atividade = atividadeDaFerramenta(parte);
            notificar();
          } else if (status === 'error') {
            agente.atividade = 'Investigando uma falha';
            notificar();
          }
        }
      }
      atualizarChamada(idSessao, parte);
      return;
    }

    if (tipo === 'session.status' && idSessao !== sessaoRaiz) {
      const agente = agentes.get(idSessao);
      const status = propriedades.status?.type;
      if (agente && status === 'idle' && agente.estado === 'trabalhando') {
        agente.estado = 'aguardando';
        agente.atividade = 'Aguardando resultado';
        notificar();
      } else if (agente && status === 'busy' && agente.estado === 'aguardando') {
        agente.estado = 'trabalhando';
        agente.atividade = 'Retomando a tarefa';
        notificar();
      }
      return;
    }

    if (tipo === 'session.error' && idSessao !== sessaoRaiz) {
      const agente = agentes.get(idSessao);
      if (agente) {
        agente.estado = 'falhou';
        agente.atividade = 'Tarefa interrompida';
        notificar();
      }
    }
  }

  function listar() {
    return [...agentes.values()].map((agente) => ({ ...agente }));
  }

  function limpar() {
    sessaoRaiz = null;
    atividadePrincipal = null;
    sessoes.clear();
    chamadas.clear();
    agentes.clear();
    ferramentasRegistradas.clear();
  }

  return { receberEvento, listar, limpar };
}

export function criarLeitorSse(aoEvento, aoErro = () => {}) {
  const decodificador = new TextDecoder();
  let buffer = '';

  function processarQuadro(quadro) {
    const dados = quadro
      .split('\n')
      .filter((linha) => linha.startsWith('data:'))
      .map((linha) => linha.slice(5).replace(/^ /, ''));
    if (!dados.length) return;
    let evento;
    try {
      evento = JSON.parse(dados.join('\n'));
    } catch {
      aoErro();
      return;
    }
    try {
      aoEvento(evento);
    } catch {
      aoErro();
    }
  }

  function receber(bloco) {
    buffer += decodificador.decode(bloco, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');
    let separador = buffer.indexOf('\n\n');
    while (separador >= 0) {
      processarQuadro(buffer.slice(0, separador));
      buffer = buffer.slice(separador + 2);
      separador = buffer.indexOf('\n\n');
    }
  }

  function encerrar() {
    buffer += decodificador.decode();
    if (buffer.trim()) processarQuadro(buffer);
    buffer = '';
  }

  return { receber, encerrar };
}
