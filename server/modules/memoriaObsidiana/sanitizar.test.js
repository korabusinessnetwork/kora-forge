import { describe, expect, it } from 'vitest';
import { sanitizarPayload, sanitizarMarkdown, resumirPayload } from './sanitizar.js';

describe('saneamento da memória do Obsidian', () => {
  it('mantém metadados úteis e remove prompts, corpos e credenciais', () => {
    const seguro = sanitizarPayload({
      modelo: 'groq/modelo-x',
      status: 'erro',
      tokens_in: 42,
      tokens_entrada: 24,
      prompt: 'texto privado',
      body: 'resposta privada',
      apiKey: 'sk-test-private',
      detalhe: 'Bearer sk-test-private',
    });
    expect(seguro).toEqual({ modelo: 'groq/modelo-x', status: 'erro', tokens_in: 42, tokens_entrada: 24 });
    expect(JSON.stringify(seguro)).not.toContain('private');
  });

  it('redige credenciais e caminhos pessoais em notas legadas sem truncar o documento', () => {
    const entrada = `# Nota\n\nChave: api_key=sk-abcdefghijklmnop\nEmail: pessoa@example.com\nArquivo: C:\\Users\\Matheus\\projeto\\src\\index.js\n${'x'.repeat(500)}`;
    const segura = sanitizarMarkdown(entrada);
    expect(segura).not.toContain('sk-abcdefghijklmnop');
    expect(segura).not.toContain('pessoa@example.com');
    expect(segura).not.toContain('C:\\Users\\Matheus');
    expect(segura).toContain('x'.repeat(500));
  });

  it('redige caminhos absolutos pessoais Unix e macOS em payloads e notas', () => {
    const entrada = '/home/matheus/projeto/segredo.txt e /Users/Matheus/Forge/config.json';
    const payload = sanitizarPayload({ resumo: entrada }).resumo;
    const markdown = sanitizarMarkdown(entrada);

    expect(payload).not.toContain('/home/matheus');
    expect(payload).not.toContain('/Users/Matheus');
    expect(markdown).not.toContain('/home/matheus');
    expect(markdown).not.toContain('/Users/Matheus');
    expect(payload.match(/caminho/g)).toHaveLength(2);
    expect(markdown.match(/\[caminho\]/g)).toHaveLength(2);
  });

  it('preserva códigos de erro estáveis sem deixar passar credenciais', () => {
    expect(sanitizarPayload({
      erroCodigo: 'FORGE_AGENT_TOOL_FAILED',
      codigo: 'sk-abcdefghijklmnop',
    })).toEqual({ erroCodigo: 'FORGE_AGENT_TOOL_FAILED', codigo: '[redigido]' });
    expect(resumirPayload({ erroCodigo: 'FORGE_AGENT_TOOL_FAILED' }))
      .toBe('erroCodigo: `FORGE_AGENT_TOOL_FAILED`');
  });
});
