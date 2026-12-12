import { describe, expect, it, vi } from 'vitest';
import { criarLeitorSse, criarRastreadorSubagentes } from './subagentes.js';

function evento(type, properties) {
  return { type, properties };
}

function tarefa({ status = 'running', sessionId } = {}) {
  return evento('message.part.updated', {
    sessionID: 'raiz',
    part: {
      id: 'tool-1',
      type: 'tool',
      tool: 'task',
      state: {
        status,
        input: { subagent_type: 'dev', description: 'Atualizar tela de projetos' },
        metadata: sessionId ? { sessionId } : {},
      },
    },
  });
}

function iniciarRastreador() {
  const aoAtualizar = vi.fn();
  const rastreador = criarRastreadorSubagentes(aoAtualizar);
  rastreador.receberEvento(evento('session.created', { info: { id: 'raiz' } }));
  return { rastreador, aoAtualizar };
}

describe('telemetria de subagentes do AutoForge', () => {
  it('associa uma sessao filha a uma chamada task real e acompanha inicio, atividade e conclusao', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(tarefa());
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-1', parentID: 'raiz', agent: 'dev' },
    }));

    expect(rastreador.listar()).toEqual([{
      id: 'filha-1',
      papel: 'dev',
      tarefa: 'Atualizar tela de projetos',
      atividade: 'Iniciando tarefa',
      estado: 'trabalhando',
    }]);

    rastreador.receberEvento(evento('message.part.updated', {
      sessionID: 'filha-1',
      part: { type: 'tool', tool: 'read', state: { status: 'running' } },
    }));
    expect(rastreador.listar()[0]).toMatchObject({
      atividade: 'Lendo contexto',
      estado: 'trabalhando',
    });

    rastreador.receberEvento(tarefa({ status: 'completed' }));
    expect(rastreador.listar()[0]).toMatchObject({
      atividade: 'Tarefa concluída',
      estado: 'concluido',
    });
  });

  it('exibe no balao o arquivo em que o subagente esta mexendo', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(tarefa());
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-1', parentID: 'raiz' },
    }));

    rastreador.receberEvento(evento('message.part.updated', {
      sessionID: 'filha-1',
      part: {
        type: 'tool',
        tool: 'edit',
        state: {
          status: 'running',
          input: { filePath: 'C:\\Users\\matheus\\Kora-forge\\src\\features\\autoforge\\Escritorio.jsx' },
        },
      },
    }));

    expect(rastreador.listar()[0]).toMatchObject({
      atividade: 'Mexendo em autoforge/Escritorio.jsx',
      estado: 'trabalhando',
    });
  });

  it('acompanha o arquivo do agente principal sem cria-lo como subagente', () => {
    const aoAtualizar = vi.fn();
    const rastreador = criarRastreadorSubagentes(aoAtualizar);
    rastreador.receberEvento(evento('session.created', { info: { id: 'raiz' } }));

    rastreador.receberEvento(evento('message.part.updated', {
      sessionID: 'raiz',
      part: {
        type: 'tool',
        tool: 'write',
        state: { status: 'running', input: { filePath: 'C:/projetos/x/src/app.js' } },
      },
    }));

    expect(rastreador.listar()).toEqual([]);
    expect(aoAtualizar).toHaveBeenLastCalledWith([], 'Mexendo em src/app.js');
  });

  it('reflete espera e retomada sem ler texto ou saida das ferramentas', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(tarefa());
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-1', parentID: 'raiz' },
    }));

    rastreador.receberEvento(evento('session.status', {
      sessionID: 'filha-1',
      status: { type: 'idle' },
    }));
    expect(rastreador.listar()[0]).toMatchObject({
      atividade: 'Aguardando resultado',
      estado: 'aguardando',
    });

    rastreador.receberEvento(evento('session.status', {
      sessionID: 'filha-1',
      status: { type: 'busy' },
    }));
    expect(rastreador.listar()[0]).toMatchObject({
      atividade: 'Retomando a tarefa',
      estado: 'trabalhando',
    });
  });

  it('nao inventa agentes sem sessao real ou descricao estruturada', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(tarefa());
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'fora-da-raiz', parentID: 'outra-sessao' },
    }));
    expect(rastreador.listar()).toEqual([]);

    const semDescricao = iniciarRastreador().rastreador;
    semDescricao.receberEvento(evento('message.part.updated', {
      sessionID: 'raiz',
      part: {
        type: 'tool',
        tool: 'task',
        state: { status: 'running', input: { subagent_type: 'dev' } },
      },
    }));
    semDescricao.receberEvento(evento('session.created', {
      info: { id: 'filha-sem-descricao', parentID: 'raiz' },
    }));
    expect(semDescricao.listar()).toEqual([]);
  });

  it('redige caminhos e segredos e limita os rotulos vindos do evento', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(evento('message.part.updated', {
      sessionID: 'raiz',
      part: {
        id: 'tool-1',
        type: 'tool',
        tool: 'task',
        state: {
          status: 'running',
          input: {
            subagent_type: 'dev',
            description: 'Revisar src/features/autoforge/Escritorio.jsx e C:\\Users\\matheus\\secret.txt com api_key=sk-test-secret-value',
          },
        },
      },
    }));
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-1', parentID: 'raiz' },
    }));
    const [agente] = rastreador.listar();
    expect(agente.tarefa).not.toContain('C:\\Users');
    expect(agente.tarefa).not.toContain('src/features');
    expect(agente.tarefa).not.toContain('sk-test-secret-value');
    expect(agente.tarefa).toContain('[arquivo]');
    expect(agente.tarefa).toContain('[redigido]');
  });

  it('limpa todo o estado temporario ao encerrar a rodada', () => {
    const { rastreador } = iniciarRastreador();
    rastreador.receberEvento(tarefa());
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-1', parentID: 'raiz' },
    }));
    rastreador.limpar();
    expect(rastreador.listar()).toEqual([]);
    rastreador.receberEvento(evento('session.created', {
      info: { id: 'filha-2', parentID: 'raiz' },
    }));
    expect(rastreador.listar()).toEqual([]);
  });

  it('remonta quadros SSE que chegam divididos e entrega eventos consecutivos', () => {
    const aoEvento = vi.fn();
    const leitor = criarLeitorSse(aoEvento);
    const primeiro = Buffer.from('data: {"type":"session.');
    const segundo = Buffer.from('created","properties":{"info":{"id":"raiz"}}}\r\n\r\ndata: {"type":"session.idle","properties":{"sessionID":"raiz"}}\r\n\r\n');

    leitor.receber(primeiro);
    expect(aoEvento).not.toHaveBeenCalled();
    leitor.receber(segundo);
    expect(aoEvento).toHaveBeenCalledTimes(2);
    expect(aoEvento).toHaveBeenNthCalledWith(1, {
      type: 'session.created',
      properties: { info: { id: 'raiz' } },
    });
    expect(aoEvento).toHaveBeenNthCalledWith(2, {
      type: 'session.idle',
      properties: { sessionID: 'raiz' },
    });
  });

  it('sinaliza quadro SSE invalido em vez de ocultar a falha de telemetria', () => {
    const aoErro = vi.fn();
    const leitor = criarLeitorSse(() => {}, aoErro);
    leitor.receber(Buffer.from('data: {json invalido}\n\n'));
    expect(aoErro).toHaveBeenCalledOnce();
  });
});
