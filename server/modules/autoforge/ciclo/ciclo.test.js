import { describe, it, expect, vi } from 'vitest';
import { abrirBanco } from '../../../db/conexao.js';
import { migrar } from '../../../db/migrar.js';
import { ErroForge } from '../../../lib/erro.js';
import { CONTROLES_OBRIGATORIOS, controlesPendentes } from './controles.js';
import { validarSaidaIsolada } from './importacao.js';
import { criarMotorCiclo } from './motor.js';
import { PROVEDORES_IA } from '../../motorIa/conexoes.js';
import { conexoesDoPerfilGratuito, modeloGratuitoPermitido, MODELOS_GRATUITOS, provedoresGratuitos } from './perfilGratuito.js';
import { criarRepositorioCiclo } from './repositorio.js';
import { normalizarTitulo, sanearCodigo, sanearEtapa, sanearLogRef, sanearResumo } from './texto.js';

const COMMIT = 'a'.repeat(40);
const ENTRADAS = [{ caminho: 'src/a.js', modo: '100644', bytes: 10 }];

function criar({ executarTentativa, ideias = [], proveGratis = true, comprovados = CONTROLES_OBRIGATORIOS.map((c) => c.id), extra = {} } = {}) {
  const db = abrirBanco(':memory:');
  migrar(db);
  const repo = criarRepositorioCiclo(db);
  const fila = [...ideias];
  const ambiente = {
    controlesComprovados: () => comprovados,
    executarTentativa: executarTentativa ?? (async () => ({ commit: COMMIT, entradas: ENTRADAS })),
    ...extra,
  };
  const motor = criarMotorCiclo({
    repo,
    ambiente,
    selecionarIdeia: async () => fila.shift() ?? null,
    temProvedorGratuito: () => proveGratis,
  });
  return { db, repo, motor, ambiente };
}

const tentativas = (db) => db.prepare('SELECT numero, estado, etapa, codigo, resumo, log_ref AS logRef FROM autoforge_ciclo_tentativas ORDER BY rowid').all();
const ciclo = (db) => db.prepare('SELECT status, motivo_codigo AS motivo FROM autoforge_ciclos ORDER BY rowid LIMIT 1').get();
const limpezaDe = (db) => db.prepare('SELECT limpeza_codigo AS limpeza FROM autoforge_ciclos ORDER BY rowid LIMIT 1').get().limpeza;

describe('texto', () => {
  it('normaliza títulos sem acento, caixa ou pontuação', () => {
    expect(normalizarTitulo('  Melhorar: ACESSIBILIDADE, do Menu! ')).toBe('melhorar acessibilidade do menu');
  });

  it('remove segredos, caminhos pessoais e sequências longas do resumo', () => {
    const resumo = sanearResumo('falhou com Bearer abc123 em C:\\Users\\dono\\x e token sk-abcdefghijklmnop e AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    expect(resumo).not.toMatch(/abc123|dono|abcdefghijklmnop|AAAAAAAA/);
    expect(resumo.length).toBeLessThanOrEqual(240);
  });

  it('aceita só código estável FORGE_* e cai para FORGE_INTERNAL', () => {
    expect(sanearCodigo('FORGE_TESTES_FALHARAM')).toBe('FORGE_TESTES_FALHARAM');
    for (const codigo of ['forge_x', 'FORGE_', 'FORGE_a', 'ENOENT', `FORGE_${'A'.repeat(61)}`, 'FORGE_X\nFORGE_Y', 'FORGE_X; DROP', 42, null, undefined]) {
      expect(sanearCodigo(codigo)).toBe('FORGE_INTERNAL');
    }
    expect(sanearCodigo(`FORGE_${'A'.repeat(60)}`)).toHaveLength(66);
  });

  it('restringe a etapa ao enum fechado', () => {
    expect(sanearEtapa('testes')).toBe('testes');
    for (const etapa of ['Testes', '<script>', 'x'.repeat(40), '', null, undefined, 3]) expect(sanearEtapa(etapa)).toBe('desconhecida');
  });

  it('aceita só referência de log relativa, curta e sem travessia', () => {
    expect(sanearLogRef('ciclos/abc/tentativa-1.log')).toBe('ciclos/abc/tentativa-1.log');
    for (const ref of ['../fora.log', 'a/../b', 'a//b', 'a/./b', '/abs.log', 'C:\\x.log', 'C:/x.log', 'a b.log', `a${'b'.repeat(200)}`, '', 7, null]) {
      expect(sanearLogRef(ref)).toBeNull();
    }
  });
});

describe('perfil gratuito', () => {
  it('só inclui provedores marcados como grátis no catálogo', () => {
    const catalogo = { a: { tipo: 'grátis' }, b: { tipo: 'créditos' }, c: { tipo: 'pago por uso' } };
    expect(provedoresGratuitos(catalogo)).toEqual(['a']);
    expect(conexoesDoPerfilGratuito([{ provedor: 'a', status: 'ativa' }, { provedor: 'b', status: 'ativa' }, { provedor: 'c', status: 'ativa' }], catalogo))
      .toEqual([{ provedor: 'a', status: 'ativa' }]);
  });

  it('ignora conexões gratuitas que não estão ativas', () => {
    const catalogo = { a: { tipo: 'grátis' } };
    const conexoes = ['pendente', 'invalida', undefined, 'ATIVA'].map((status) => ({ provedor: 'a', status }));
    expect(conexoesDoPerfilGratuito(conexoes, catalogo)).toEqual([]);
  });

  it('a allowlist de modelos só cobre provedores grátis do catálogo e nomeia só candidatos dele', () => {
    expect(MODELOS_GRATUITOS.versao).toBeGreaterThanOrEqual(1);
    const gratis = provedoresGratuitos();
    for (const [provedor, regra] of Object.entries(MODELOS_GRATUITOS.regras)) {
      expect(gratis).toContain(provedor);
      if (provedor === 'openrouter') continue;
      for (const modelo of regra.exatos) expect(PROVEDORES_IA[provedor].candidatos).toContain(modelo);
    }
  });

  it('recusa modelo fora da allowlist, provedor sem regra e provedor pago', () => {
    expect(modeloGratuitoPermitido('openrouter', 'openrouter/free')).toBe(true);
    expect(modeloGratuitoPermitido('openrouter', 'qwen/qwen3-coder:free')).toBe(true);
    // O sufixo gratuito do OpenRouter é sempre minúsculo; variação de caixa não entra no perfil.
    expect(modeloGratuitoPermitido('openrouter', 'qwen/qwen3-coder:FREE')).toBe(false);
    expect(modeloGratuitoPermitido('openrouter', 'qwen/qwen3-coder:Free')).toBe(false);
    expect(modeloGratuitoPermitido('zai', 'glm-4.7-flash')).toBe(true);
    for (const [provedor, modelo] of [
      ['openrouter', 'openai/gpt-5'], ['openrouter', 'openrouter/auto'], ['openrouter', 'x:free'], ['openrouter', 'a/b:FREE '],
      ['zai', 'glm-5'], ['nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b'], ['groq', 'llama-3.3-70b-versatile'],
      ['anthropic', 'claude-opus-4'], ['huggingface', 'openai/gpt-oss-120b'], ['inexistente', 'x'], ['openrouter', ''],
      ['toString', 'x'], ['__proto__', 'x'],
    ]) {
      expect(modeloGratuitoPermitido(provedor, modelo), `${provedor} ${modelo}`).toBe(false);
    }
  });
});

describe('importação segura', () => {
  const invalidos = [
    '../fora', 'C:/fora', '.git/config', 'GIT~1/x', 'a:stream', 'CON.txt', 'a.', 'a ', 'dir /x', 'á.txt', '/abs', 'a//b', `${'a'.repeat(256)}`,
  ];
  it.each(invalidos)('recusa o caminho %s', (caminho) => {
    expect(() => validarSaidaIsolada([{ caminho, modo: '100644', bytes: 1 }])).toThrow(/ambiente isolado/);
  });

  it('recusa links, modos executáveis, tamanhos e colisões de caixa', () => {
    expect(() => validarSaidaIsolada([{ caminho: 'l', modo: '120000', bytes: 1 }])).toThrow();
    expect(() => validarSaidaIsolada([{ caminho: 'x', modo: '100755', bytes: 1 }])).toThrow();
    expect(() => validarSaidaIsolada([{ caminho: 'x', modo: '100644', bytes: 6 * 1024 * 1024 }])).toThrow();
    expect(() => validarSaidaIsolada([{ caminho: 'a', modo: '100644', bytes: 1 }, { caminho: 'A/b', modo: '100644', bytes: 1 }])).toThrow();
    expect(() => validarSaidaIsolada([{ caminho: 'A/x', modo: '100644', bytes: 1 }, { caminho: 'a/y', modo: '100644', bytes: 1 }])).toThrow();
    expect(() => validarSaidaIsolada('texto')).toThrow();
  });

  it('aceita espaços internos e totaliza bytes', () => {
    expect(validarSaidaIsolada([{ caminho: 'pasta x/arquivo y', modo: '100644', bytes: 5 }, { caminho: 'b', modo: '100644', bytes: 0 }])).toEqual({ entradas: 2, bytes: 5 });
  });
});

describe('controles obrigatórios', () => {
  it('sem ambiente todos estão pendentes', () => {
    expect(controlesPendentes(null)).toHaveLength(CONTROLES_OBRIGATORIOS.length);
  });

  it('o início é recusado enquanto qualquer controle faltar, sem criar ciclo', () => {
    const { db, motor } = criar({ comprovados: CONTROLES_OBRIGATORIOS.slice(1).map((c) => c.id), ideias: [{ titulo: 'x' }] });
    expect(() => motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_INDISPONIVEL' }));
    expect(db.prepare('SELECT COUNT(*) AS n FROM autoforge_ciclos').get().n).toBe(0);
  });
});

describe('motor do ciclo', () => {
  it('recusa início sem provedor gratuito e com outra tarefa ativa', () => {
    const semProvedor = criar({ proveGratis: false });
    expect(() => semProvedor.motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_SEM_PROVEDOR_GRATUITO' }));
    const db = abrirBanco(':memory:');
    migrar(db);
    const motor = criarMotorCiclo({
      repo: criarRepositorioCiclo(db),
      ambiente: { controlesComprovados: () => CONTROLES_OBRIGATORIOS.map((c) => c.id) },
      selecionarIdeia: async () => null,
      temProvedorGratuito: () => true,
      outraTarefaAtiva: () => true,
    });
    expect(() => motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_ATIVO' }));
  });

  it('processa ideias em sequência, acumula sucessos e fica aguardando merge', async () => {
    const { db, motor } = criar({ ideias: [{ titulo: 'Ideia A' }, { titulo: 'Ideia B' }] });
    motor.iniciar();
    await motor.aguardar();
    expect(tentativas(db).map((t) => t.estado)).toEqual(['sucesso', 'sucesso']);
    expect(ciclo(db)).toEqual({ status: 'aguardando_merge', motivo: 'FORGE_CICLO_SEM_IDEIAS' });
  });

  it('não permite um segundo ciclo enquanto há um ativo ou aguardando merge', async () => {
    const { motor } = criar({ ideias: [{ titulo: 'A' }] });
    motor.iniciar();
    expect(() => motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_ATIVO' }));
    await motor.aguardar();
    expect(() => motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_ATIVO' }));
  });

  it('esgota a ideia na terceira falha, grava erro saneado e segue para a próxima', async () => {
    let chamadas = 0;
    const { db, motor } = criar({
      ideias: [{ titulo: 'Ruim' }, { titulo: 'Boa' }],
      executarTentativa: async ({ ideia }) => {
        chamadas += 1;
        if (ideia.titulo === 'Ruim') throw Object.assign(new Error('teste falhou, Bearer segredo123'), { etapa: 'testes', codigo: 'FORGE_TESTES_FALHARAM' });
        return { commit: COMMIT, entradas: ENTRADAS };
      },
    });
    motor.iniciar();
    await motor.aguardar();
    expect(chamadas).toBe(4);
    const linhas = tentativas(db);
    expect(linhas.filter((l) => l.estado === 'falha').map((l) => l.numero)).toEqual([1, 2, 3]);
    expect(linhas[0]).toMatchObject({ etapa: 'testes', codigo: 'FORGE_TESTES_FALHARAM' });
    expect(linhas[0].resumo).not.toContain('segredo123');
    expect(db.prepare("SELECT status FROM autoforge_ciclo_ideias WHERE titulo = 'Ruim'").get().status).toBe('esgotada');
    expect(db.prepare("SELECT status FROM autoforge_ciclo_ideias WHERE titulo = 'Boa'").get().status).toBe('concluida');
  });

  it('não repete título já concluído ou esgotado e para após repetições seguidas', async () => {
    const { db, motor } = criar({ ideias: [{ titulo: 'Mesma ideia' }, ...Array.from({ length: 6 }, () => ({ titulo: 'mesma  IDEIA!' }))] });
    motor.iniciar();
    await motor.aguardar();
    expect(db.prepare('SELECT COUNT(*) AS n FROM autoforge_ciclo_ideias').get().n).toBe(1);
    expect(ciclo(db).motivo).toBe('FORGE_CICLO_IDEIAS_REPETIDAS');
  });

  it('trata saída inválida do ambiente como falha de importação', async () => {
    const { db, motor } = criar({
      ideias: [{ titulo: 'Maliciosa' }],
      executarTentativa: async () => ({ commit: COMMIT, entradas: [{ caminho: '../fora', modo: '100644', bytes: 1 }] }),
    });
    motor.iniciar();
    await motor.aguardar();
    const falhas = tentativas(db).filter((t) => t.estado === 'falha');
    expect(falhas).toHaveLength(3);
    expect(falhas[0]).toMatchObject({ etapa: 'importacao', codigo: 'FORGE_CICLO_SAIDA_INVALIDA' });
    expect(db.prepare("SELECT COUNT(*) AS n FROM autoforge_ciclo_tentativas WHERE estado = 'sucesso'").get().n).toBe(0);
  });

  it('cota gratuita esgotada para o ciclo sem gastar tentativa', async () => {
    const { db, motor } = criar({
      ideias: [{ titulo: 'A' }],
      executarTentativa: async () => { throw Object.assign(new Error('429'), { codigo: 'FORGE_CICLO_COTA_GRATUITA' }); },
    });
    motor.iniciar();
    await motor.aguardar();
    expect(tentativas(db).map((t) => t.estado)).toEqual(['interrompida']);
    expect(ciclo(db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_COTA_GRATUITA' });
  });

  it('parar cancela a tentativa em andamento como interrompida, sem contar falha, e preserva sucessos', async () => {
    let cancelado = 0;
    const { db, motor } = criar({
      ideias: [{ titulo: 'A' }, { titulo: 'B' }],
      executarTentativa: ({ ideia, signal }) => (ideia.titulo === 'A'
        ? Promise.resolve({ commit: COMMIT, entradas: ENTRADAS })
        : new Promise((_, rejeitar) => signal.addEventListener('abort', () => rejeitar(new Error('abortada'))))),
      extra: { cancelar: async () => { cancelado += 1; } },
    });
    motor.iniciar();
    await new Promise((resolver) => setTimeout(resolver, 20));
    expect(await motor.parar()).toBe(true);
    expect(cancelado).toBe(1);
    expect(tentativas(db).map((t) => t.estado)).toEqual(['sucesso', 'interrompida']);
    expect(ciclo(db)).toEqual({ status: 'aguardando_merge', motivo: 'FORGE_CICLO_PARADO_PELO_DONO' });
    expect(await motor.parar()).toBe(false);
  });

  it('sem sucessos, parar remove o trabalho temporário e informa falha de limpeza', async () => {
    let limpou = 0;
    const falhaNaLimpeza = criar({
      ideias: [{ titulo: 'A' }],
      executarTentativa: ({ signal }) => new Promise((_, rejeitar) => signal.addEventListener('abort', () => rejeitar(new Error('x')))),
      extra: { limparSemSucesso: async () => { limpou += 1; throw new Error('disco'); } },
    });
    falhaNaLimpeza.motor.iniciar();
    await new Promise((resolver) => setTimeout(resolver, 20));
    await falhaNaLimpeza.motor.parar();
    expect(limpou).toBe(1);
    // O motivo da parada continua visível; a falha de limpeza fica na coluna própria.
    expect(ciclo(falhaNaLimpeza.db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_PARADO_PELO_DONO' });
    expect(limpezaDe(falhaNaLimpeza.db)).toBe('FORGE_CICLO_LIMPEZA');
  });

  it('falha de limpeza preserva o motivo original e barra novo início até a limpeza dar certo', async () => {
    let limpezaFalha = true;
    const tentativasDeLimpeza = [];
    const { db, repo, motor } = criar({
      ideias: [],
      extra: {
        limparSemSucesso: async ({ cicloId }) => {
          tentativasDeLimpeza.push(cicloId);
          if (limpezaFalha) throw new Error('arquivo em uso');
        },
      },
    });
    motor.iniciar();
    await motor.aguardar();
    expect(ciclo(db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_SEM_IDEIAS' });
    expect(limpezaDe(db)).toBe('FORGE_CICLO_LIMPEZA');

    // O trabalho temporário ainda existe: nem o motor nem o repositório aceitam outro ciclo.
    expect(() => motor.iniciar()).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_LIMPEZA_PENDENTE' }));
    expect(() => repo.criarCiclo((id) => `autoforge/ciclo-${id.slice(0, 8)}`))
      .toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_LIMPEZA_PENDENTE' }));
    expect(() => db.prepare("INSERT INTO autoforge_ciclos (id, status, branch, criado_em, atualizado_em) VALUES ('x', 'ativo', 'b', 't', 't')").run())
      .toThrow(/UNIQUE/);

    await expect(motor.repetirLimpeza()).rejects.toMatchObject({ codigo: 'FORGE_CICLO_LIMPEZA_PENDENTE' });
    expect(limpezaDe(db)).toBe('FORGE_CICLO_LIMPEZA');

    limpezaFalha = false;
    expect(await motor.repetirLimpeza()).toBe(true);
    expect(limpezaDe(db)).toBeNull();
    expect(ciclo(db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_SEM_IDEIAS' });
    expect(tentativasDeLimpeza).toHaveLength(3);
    expect(new Set(tentativasDeLimpeza).size).toBe(1);
    expect(await motor.repetirLimpeza()).toBe(false);

    const novo = motor.iniciar();
    expect(novo.cicloId).not.toBe(tentativasDeLimpeza[0]);
    await motor.aguardar();
  });

  it('para sem avançar quando não consegue gravar a falha', async () => {
    const { db, repo, motor } = criar({
      ideias: [{ titulo: 'A' }, { titulo: 'B' }],
      executarTentativa: async () => { throw Object.assign(new Error('x'), { etapa: 'build', codigo: 'FORGE_BUILD' }); },
    });
    const original = repo.encerrarTentativa;
    repo.encerrarTentativa = () => { throw new ErroForge('FORGE_CICLO_PERSISTENCIA'); };
    motor.iniciar();
    await motor.aguardar();
    repo.encerrarTentativa = original;
    expect(db.prepare('SELECT COUNT(*) AS n FROM autoforge_ciclo_ideias').get().n).toBe(1);
    expect(ciclo(db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_PERSISTENCIA' });
    expect(tentativas(db).map((t) => t.estado)).toEqual(['interrompida']);
  });

  it('reinício marca ciclo, tentativa e ideia ativos como interrompidos sem retomar', () => {
    const { db, repo } = criar();
    const cicloId = repo.criarCiclo((id) => `b-${id}`);
    const ideiaId = repo.registrarIdeia(cicloId, 'A', 'a');
    repo.iniciarTentativa(cicloId, ideiaId, 1);
    repo.recuperarNoInicio();
    expect(ciclo(db)).toEqual({ status: 'interrompido', motivo: 'FORGE_CICLO_REINICIO' });
    expect(tentativas(db)[0]).toMatchObject({ estado: 'interrompida', codigo: 'FORGE_CICLO_REINICIO' });
    expect(db.prepare('SELECT status FROM autoforge_ciclo_ideias').get().status).toBe('interrompida');
    expect(repo.historicoDeFalhas()).toHaveLength(1);
    // Caiu sem sucessos: a limpeza nunca rodou, então fica pendente e barra o próximo ciclo.
    expect(limpezaDe(db)).toBe('FORGE_CICLO_LIMPEZA');
    expect(() => repo.criarCiclo((id) => id)).toThrow(expect.objectContaining({ codigo: 'FORGE_CICLO_LIMPEZA_PENDENTE' }));
  });

  it('reinício com sucessos deixa o ciclo aguardando merge, sem limpeza pendente', () => {
    const { db, repo } = criar();
    const cicloId = repo.criarCiclo((id) => `b-${id}`);
    const ideiaId = repo.registrarIdeia(cicloId, 'A', 'a');
    const tentativaId = repo.iniciarTentativa(cicloId, ideiaId, 1);
    repo.encerrarTentativa(tentativaId, { estado: 'sucesso', commitRef: COMMIT });
    repo.recuperarNoInicio();
    expect(ciclo(db)).toEqual({ status: 'aguardando_merge', motivo: 'FORGE_CICLO_REINICIO' });
    expect(limpezaDe(db)).toBeNull();
  });

  it('o banco recusa um segundo ciclo ocupando o sistema', () => {
    const { repo, db } = criar();
    repo.criarCiclo((id) => id);
    expect(() => db.prepare("INSERT INTO autoforge_ciclos (id, status, branch, criado_em, atualizado_em) VALUES ('x','ativo','b','t','t')").run()).toThrow();
  });

  it('saneia código, etapa e logRef vindos do ambiente antes de gravar', async () => {
    let chamada = 0;
    const { db, motor } = criar({
      ideias: [{ titulo: 'A' }, { titulo: 'B' }],
      executarTentativa: async ({ ideia }) => {
        chamada += 1;
        if (ideia.titulo === 'B') return { commit: COMMIT, entradas: ENTRADAS, logRef: '../../segredo.log' };
        if (chamada === 1) throw Object.assign(new Error('x'), { etapa: '<img src=x>'.repeat(10), codigo: 'FORGE_X\n<script>', logRef: 'C:\\Users\\dono\\log' });
        if (chamada === 2) throw Object.assign(new Error('x'), { etapa: 'build', codigo: 'FORGE_BUILD_FALHOU', logRef: 'ciclos/a/2.log' });
        throw Object.assign(new Error('x'), { etapa: { toString: () => 'testes' }, code: 'ENOENT' });
      },
    });
    motor.iniciar();
    await motor.aguardar();
    const linhas = tentativas(db);
    expect(linhas.slice(0, 3)).toEqual([
      expect.objectContaining({ estado: 'falha', etapa: 'desconhecida', codigo: 'FORGE_INTERNAL', logRef: null }),
      expect.objectContaining({ estado: 'falha', etapa: 'build', codigo: 'FORGE_BUILD_FALHOU', logRef: 'ciclos/a/2.log' }),
      expect.objectContaining({ estado: 'falha', etapa: 'desconhecida', codigo: 'FORGE_INTERNAL', logRef: null }),
    ]);
    expect(linhas[3]).toMatchObject({ estado: 'sucesso', etapa: 'concluida', logRef: null });
  });

  it('cota esgotada também grava etapa saneada', async () => {
    const { db, motor } = criar({
      ideias: [{ titulo: 'A' }],
      executarTentativa: async () => { throw Object.assign(new Error('429'), { codigo: 'FORGE_CICLO_COTA_GRATUITA', etapa: 'rede-externa' }); },
    });
    motor.iniciar();
    await motor.aguardar();
    expect(tentativas(db)[0]).toMatchObject({ estado: 'interrompida', etapa: 'desconhecida', codigo: 'FORGE_CICLO_COTA_GRATUITA' });
  });

  it('parar durante a seleção de ideia grava parada pelo dono, não erro interno', async () => {
    const db = abrirBanco(':memory:');
    migrar(db);
    let selecionando;
    const motor = criarMotorCiclo({
      repo: criarRepositorioCiclo(db),
      ambiente: { controlesComprovados: () => CONTROLES_OBRIGATORIOS.map((c) => c.id), executarTentativa: async () => ({ commit: COMMIT, entradas: ENTRADAS }) },
      selecionarIdeia: ({ signal }) => new Promise((_, rejeitar) => {
        selecionando = true;
        signal.addEventListener('abort', () => rejeitar(Object.assign(new Error('abortada'), { name: 'AbortError', code: 'ABORT_ERR' })));
      }),
      temProvedorGratuito: () => true,
    });
    motor.iniciar();
    await vi.waitFor(() => expect(selecionando).toBe(true));
    expect(await motor.parar()).toBe(true);
    expect(ciclo(db)).toEqual({ status: 'parado', motivo: 'FORGE_CICLO_PARADO_PELO_DONO' });
  });
});
