import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterEach } from 'vitest';
import { executar, parar, validarComando, ambienteMinimo, limparAnsi } from './processo.js';

const temporarias = [];

const processoDoTeste = process.pid;

// Processo existe? `kill` com sinal 0 não mata, só pergunta.
function vivo(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
afterEach(() => {
  // `maxRetries` porque no Windows a pasta continua presa por um instante depois que o processo
  // morre, e apagar na hora devolve EPERM. Sem a repetição, a limpeza falha e derruba o arquivo de
  // teste inteiro por um motivo que não tem nada a ver com o que estava sendo provado.
  while (temporarias.length > 0) {
    fs.rmSync(temporarias.pop(), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

// Script auxiliar em pasta temporária. O argumento é o nome relativo, resolvido pelo `cwd`, e não
// o caminho absoluto: caminho absoluto do Windows tem barra invertida e dois-pontos de unidade, que
// a allowlist de argumento recusa de propósito. Testar com nome relativo prova o runner sem
// afrouxar a regra que o protege.
function script(corpo) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'kora-forge-proc-'));
  temporarias.push(pasta);
  const arquivo = 'script.js';
  fs.writeFileSync(path.join(pasta, arquivo), corpo);
  return { pasta, arquivo };
}

describe('validarComando', () => {
  it('recusa comando fora da whitelist', () => {
    expect(() => validarComando({ cmd: 'rm', args: ['-rf', '/'] })).toThrow(/whitelist/);
    expect(() => validarComando({ cmd: 'bash', args: [] })).toThrow(/whitelist/);
    expect(() => validarComando({ cmd: 'git', args: ['init'] })).not.toThrow();
  });

  it.each([
    ['ponto e vírgula', 'init; rm -rf /'],
    ['espaço', 'meu app'],
    ['aspas', 'x"y'],
    ['cifrão', '$(whoami)'],
    ['crase', 'a`b`'],
    ['pipe', 'a|b'],
    ['redirecionamento', 'a>b'],
    ['ampersand', 'a&b'],
  ])('recusa argumento com %s', (_rotulo, argumento) => {
    let erro;
    try { validarComando({ cmd: 'git', args: [argumento] }); } catch (e) { erro = e; }
    expect(erro?.codigo).toBe('FORGE_CMD_NOT_ALLOWED');
  });

  it('aceita os argumentos que os presets realmente usam', () => {
    for (const args of [['init'], ['install'], ['run', 'dev'], ['run', 'db:migrate'], ['--version']]) {
      expect(() => validarComando({ cmd: 'npm', args })).not.toThrow();
    }
  });
});

describe('limparAnsi', () => {
  const ESC = String.fromCharCode(27);

  it('tira a cor e deixa o texto', () => {
    expect(limparAnsi(`${ESC}[32mverde${ESC}[39m`)).toBe('verde');
  });

  // O caso que motivou a limpeza: o Vite parte o número da porta com sequência de cor no meio, e
  // sem limpar ninguém acha a URL do projeto que acabou de nascer.
  it('remonta a URL que o Vite quebra com cor no meio do número', () => {
    expect(limparAnsi(`${ESC}[36mhttp://localhost:${ESC}[1m5175${ESC}[22m/${ESC}[39m`)).toBe('http://localhost:5175/');
  });

  // Guarda contra edição que coma o caractere de escape do arquivo: sem ele a expressão passaria a
  // comer colchete de texto comum, e este teste fica vermelho na hora.
  it('não encosta em colchete de texto comum', () => {
    expect(limparAnsi('array[0] e um [aviso] normal')).toBe('array[0] e um [aviso] normal');
    expect(limparAnsi('npm WARN [deprecated] pacote@1.0.0')).toBe('npm WARN [deprecated] pacote@1.0.0');
  });

  it('texto sem sequência nenhuma passa intacto', () => {
    expect(limparAnsi('Initialized empty Git repository in C:/dev/x/.git/')).toBe('Initialized empty Git repository in C:/dev/x/.git/');
    expect(limparAnsi('')).toBe('');
  });

  // Os três casos abaixo vieram do `PainelLog`, que limpava por conta própria na renderização. Na
  // reconciliação das duas linhas de trabalho a limpeza passou a existir num lugar só, aqui, e a
  // cobertura que só existia lá veio junto para não se perder.
  it('tira sequência de título de janela, do escape até o BEL', () => {
    const BEL = String.fromCharCode(7);
    expect(limparAnsi(`${ESC}]0;npm run dev${BEL}servidor no ar`)).toBe('servidor no ar');
  });

  it('tira caractere de controle solto sem comer o resto', () => {
    expect(limparAnsi(`carregando${String.fromCharCode(13)}pronto`)).toBe('carregandopronto');
  });

  it('acento, seta e emoji passam intactos', () => {
    expect(limparAnsi('  ➜  Local: http://localhost:5173/ (Área)')).toBe('  ➜  Local: http://localhost:5173/ (Área)');
    expect(limparAnsi('✓ instalação concluída')).toBe('✓ instalação concluída');
  });
});

describe('ambienteMinimo', () => {
  it('leva só o mínimo e descarta o resto do ambiente do Forge', () => {
    const ambiente = ambienteMinimo({ PATH: '/bin', HOME: '/root', FORGE_SEGREDO: 'nao-vaza', ANTHROPIC_API_KEY: 'nao-vaza', LANG: 'pt_BR' });
    expect(ambiente).toEqual({ PATH: '/bin', HOME: '/root', LANG: 'pt_BR' });
    expect(Object.keys(ambiente)).not.toContain('FORGE_SEGREDO');
    expect(Object.keys(ambiente)).not.toContain('ANTHROPIC_API_KEY');
  });

  it('leva a configuração de rede, sem a qual npm install trava atrás de proxy', () => {
    const ambiente = ambienteMinimo({
      PATH: '/bin', HTTPS_PROXY: 'http://proxy:8080', https_proxy: 'http://proxy:8080',
      NO_PROXY: 'localhost', NODE_EXTRA_CA_CERTS: '/ca.crt', npm_config_registry: 'https://registry.npmjs.org',
      OUTRA_COISA: 'fica de fora',
    });
    expect(ambiente.HTTPS_PROXY).toBe('http://proxy:8080');
    expect(ambiente.https_proxy).toBe('http://proxy:8080');
    expect(ambiente.NO_PROXY).toBe('localhost');
    expect(ambiente.NODE_EXTRA_CA_CERTS).toBe('/ca.crt');
    expect(ambiente.npm_config_registry).toBe('https://registry.npmjs.org');
    expect(Object.keys(ambiente)).not.toContain('OUTRA_COISA');
  });

  it('variável ausente não vira chave com undefined', () => {
    expect(ambienteMinimo({ PATH: '/bin' })).toEqual({ PATH: '/bin' });
  });
});

describe('executar', () => {
  it('roda com sucesso e captura as linhas de stdout e stderr', async () => {
    const { pasta, arquivo } = script('console.log("linha 1");console.log("linha 2");console.error("erro 1");');
    const linhas = [];
    const { terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 15000, onLinha: (stream, linha) => linhas.push([stream, linha]) });
    const resultado = await terminou;
    expect(resultado).toEqual({ estado: 'sucesso', exitCode: 0, erro: null });
    // A ordem é garantida dentro de cada stream, nunca entre os dois: stdout e stderr são canos
    // separados, e quem chega primeiro depende do sistema operacional.
    const so = (stream) => linhas.filter(([nome]) => nome === stream).map(([, linha]) => linha);
    expect(so('stdout')).toEqual(['linha 1', 'linha 2']);
    expect(so('stderr')).toEqual(['erro 1']);
    expect(linhas).toHaveLength(3);
  });

  it('acrescenta só variáveis extras com nome válido e valor texto', async () => {
    const { pasta, arquivo } = script('console.log(JSON.stringify([process.env.FORGE_TESTES_REAIS, process.env["x-ruim"], process.env.NUMERO]));');
    const linhas = [];
    const { terminou } = executar({
      cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 15000,
      ambienteExtra: { FORGE_TESTES_REAIS: '0', 'x-ruim': '1', NUMERO: 5 },
      onLinha: (stream, linha) => { if (stream === 'stdout') linhas.push(linha); },
    });
    await terminou;
    expect(JSON.parse(linhas[0])).toEqual(['0', null, null]);
  });

  it('exit code diferente de zero vira falha com o código', async () => {
    const { pasta, arquivo } = script('process.exit(3);');
    const { terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 15000 });
    const resultado = await terminou;
    expect(resultado.estado).toBe('falha');
    expect(resultado.exitCode).toBe(3);
    expect(resultado.erro).toContain('3');
  });

  it('timeout mata o processo e devolve estado timeout', async () => {
    const { pasta, arquivo } = script('setTimeout(() => {}, 60000);');
    const { terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 300 });
    const resultado = await terminou;
    expect(resultado.estado).toBe('timeout');
    expect(resultado.erro).toContain('300');
  });

  it('não vaza variável do processo do Forge para o filho', async () => {
    process.env.FORGE_TESTE_SEGREDO = 'nao-deveria-vazar';
    const { pasta, arquivo } = script('console.log(String(process.env.FORGE_TESTE_SEGREDO));');
    const linhas = [];
    const { terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 15000, onLinha: (_s, linha) => linhas.push(linha) });
    await terminou;
    delete process.env.FORGE_TESTE_SEGREDO;
    expect(linhas).toEqual(['undefined']);
  });

  it('roda no cwd que recebeu', async () => {
    const { pasta, arquivo } = script('console.log(process.cwd());');
    const linhas = [];
    const { terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 15000, onLinha: (_s, linha) => linhas.push(linha) });
    await terminou;
    expect(fs.realpathSync(linhas[0])).toBe(fs.realpathSync(pasta));
  });

  it('binário inexistente vira falha com a mensagem do sistema, sem derrubar o Forge', async () => {
    const { pasta } = script('');
    // 30s, e não 5s, porque o que este teste prova é que binário ausente vira falha limpa, nunca
    // queda do Forge. Com a folga curta, a máquina sob carga devolvia `timeout`, um terceiro estado
    // que a asserção recusa de propósito: aceitar `timeout` aqui faria um travamento de verdade
    // passar despercebido. `sucesso` continua na lista porque a máquina pode ter o supabase.
    const { terminou } = executar({ cmd: 'supabase', args: ['--version'], cwd: pasta, timeoutMs: 30000 });
    const resultado = await terminou;
    expect(['falha', 'sucesso']).toContain(resultado.estado);
  });

  it('parar mata o processo e devolve estado cancelado', async () => {
    const { pasta, arquivo } = script('setInterval(() => {}, 1000);');
    const { processo, terminou } = executar({ cmd: 'node', args: [arquivo], cwd: pasta, timeoutMs: 30000 });
    await new Promise((resolver) => setTimeout(resolver, 150));
    expect(parar(processo)).toBe(true);
    const resultado = await terminou;
    expect(resultado.estado).toBe('cancelado');
    expect(parar(processo)).toBe(false);
  });

  // R-12. O teste acima usa um script folha, sem filhos, que era justamente o único caso que a
  // implementação antiga atendia. Aqui vale a forma que quebrava de verdade: `npm run dev`, com o
  // npm criando o processo que interessa. Medido antes de escrever este teste: matando só o
  // processo direto, o npm morre e o servidor sobrevive, segurando porta e arquivos. Com um pai
  // `node` simples o neto morre junto, e por isso um teste sintético não serviria de guarda.
  it('parar mata também o processo que o npm criou', async () => {
    const { pasta } = script('');
    fs.writeFileSync(path.join(pasta, 'package.json'), JSON.stringify({
      name: 'cenario-r12', version: '1.0.0', private: true, scripts: { dev: 'node servidor.js' },
    }));
    fs.writeFileSync(path.join(pasta, 'servidor.js'), 'console.log(process.pid);setInterval(() => {}, 1000);');

    let servidor = null;
    const { processo, terminou } = executar({
      cmd: 'npm', args: ['run', 'dev'], cwd: pasta, timeoutMs: 60000, longaDuracao: true,
      onLinha: (_stream, linha) => {
        const numero = Number(linha.trim());
        if (Number.isInteger(numero) && numero > 0 && numero !== processoDoTeste) servidor = numero;
      },
    });

    for (let i = 0; i < 100 && servidor === null; i += 1) await new Promise((r) => setTimeout(r, 100));
    expect(servidor).not.toBeNull();
    expect(vivo(servidor)).toBe(true);

    expect(parar(processo)).toBe(true);
    expect((await terminou).estado).toBe('cancelado');

    // O taskkill é assíncrono: a morte pode chegar um instante depois da do processo direto.
    for (let i = 0; i < 60 && vivo(servidor); i += 1) await new Promise((r) => setTimeout(r, 100));
    expect(vivo(servidor)).toBe(false);
  });

  // O timeout usa o mesmo caminho do parar. Sem isso, comando que estoura o tempo deixaria filho
  // trabalhando enquanto o Forge diz que encerrou.
  it('timeout também mata o processo que o npm criou', async () => {
    const { pasta } = script('');
    fs.writeFileSync(path.join(pasta, 'package.json'), JSON.stringify({
      name: 'cenario-timeout', version: '1.0.0', private: true, scripts: { dev: 'node servidor.js' },
    }));
    fs.writeFileSync(path.join(pasta, 'servidor.js'), 'console.log(process.pid);setInterval(() => {}, 1000);');

    let servidor = null;
    const { terminou } = executar({
      cmd: 'npm', args: ['run', 'dev'], cwd: pasta, timeoutMs: 4000,
      onLinha: (_stream, linha) => {
        const numero = Number(linha.trim());
        if (Number.isInteger(numero) && numero > 0 && numero !== processoDoTeste) servidor = numero;
      },
    });

    expect((await terminou).estado).toBe('timeout');
    expect(servidor).not.toBeNull();
    for (let i = 0; i < 60 && vivo(servidor); i += 1) await new Promise((r) => setTimeout(r, 100));
    expect(vivo(servidor)).toBe(false);
  });

  // R-08. No Windows `npm` é um `.cmd`, e `spawn` sem shell não executa `.cmd`. O bug só apareceu
  // rodando na máquina do dono, nunca em teste, então o teste passa a existir: ele roda o npm de
  // verdade, que é a única forma de provar que o runner ainda funciona nas duas plataformas.
  it('executa o npm de verdade, na plataforma em que está rodando', async () => {
    let saida = '';
    const { terminou } = executar({ cmd: 'npm', args: ['--version'], cwd: process.cwd(), timeoutMs: 60000, onLinha: (_s, linha) => { saida += linha; } });
    const resultado = await terminou;
    expect(resultado.estado).toBe('sucesso');
    expect(saida.trim()).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('valida o comando antes de qualquer spawn', () => {
    expect(() => executar({ cmd: 'bash', args: ['-c', 'ls'], cwd: '/tmp', timeoutMs: 1000 })).toThrow(/whitelist/);
  });
});

describe('nada de shell no servidor', () => {
  it('a única API de child_process usada é spawn, e ninguém pede shell', () => {
    const raiz = fileURLToPath(new URL('../', import.meta.url));
    const problemas = [];
    const caminhar = (pasta) => {
      for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
        const caminho = path.join(pasta, entrada.name);
        if (entrada.isDirectory()) { caminhar(caminho); continue; }
        if (!entrada.name.endsWith('.js') || entrada.name.endsWith('.test.js')) continue;
        const conteudo = fs.readFileSync(caminho, 'utf8');
        for (const importado of conteudo.matchAll(/import\s*\{([^}]*)\}\s*from\s*'node:child_process'/g)) {
          for (const nome of importado[1].split(',').map((parte) => parte.trim()).filter(Boolean)) {
            if (nome !== 'spawn') problemas.push(`${caminho}: importa ${nome} de child_process`);
          }
        }
        if (/shell:\s*true/.test(conteudo)) problemas.push(`${caminho}: shell: true`);
        if (/\bexecSync\s*\(|\bexecFileSync\s*\(/.test(conteudo)) problemas.push(`${caminho}: execSync`);
        if (/require\(['"]child_process['"]\)/.test(conteudo)) problemas.push(`${caminho}: require de child_process`);
      }
    };
    caminhar(raiz);
    expect(problemas).toEqual([]);
  });

  it('o runner importa spawn, e é só isso', () => {
    const arquivo = fileURLToPath(new URL('./processo.js', import.meta.url));
    const conteudo = fs.readFileSync(arquivo, 'utf8');
    expect(conteudo).toContain("import { spawn } from 'node:child_process'");
    expect(conteudo).toContain('shell: false');
  });
});
