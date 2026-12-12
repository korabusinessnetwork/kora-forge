import { describe, it, expect } from 'vitest';
import { lerPedido } from './lerPedido.js';

const MELHORIA = {
  tipo: 'Qualidade de Código',
  titulo: 'Padronização dos JSONs de regras',
  justificativa: 'As chaves aparecem em ordens diferentes.',
  evidencias: [{ caminho: 'regras/base.json', referencia: 'linha 4', motivo: 'chave fora de ordem' }],
  impactoEsperado: 'Diffs menores.',
  escopo: 'só regras',
};

describe('lerPedido', () => {
  it('texto puro continua texto, sem tentar interpretar', () => {
    expect(lerPedido('Melhore o fluxo de inicialização.')).toEqual({
      forma: 'texto',
      texto: 'Melhore o fluxo de inicialização.',
    });
  });

  it('vazio, nulo ou não string vira vazio', () => {
    expect(lerPedido('')).toEqual({ forma: 'vazio' });
    expect(lerPedido('   ')).toEqual({ forma: 'vazio' });
    expect(lerPedido(null)).toEqual({ forma: 'vazio' });
    expect(lerPedido(42)).toEqual({ forma: 'vazio' });
  });

  it('lê um array de melhorias e descarta campos fora da forma', () => {
    const resultado = lerPedido(JSON.stringify([MELHORIA]));
    expect(resultado).toEqual({
      forma: 'melhorias',
      melhorias: [{
        tipo: 'Qualidade de Código',
        titulo: 'Padronização dos JSONs de regras',
        justificativa: 'As chaves aparecem em ordens diferentes.',
        evidencias: [{ caminho: 'regras/base.json', referencia: 'linha 4', motivo: 'chave fora de ordem' }],
        impactoEsperado: 'Diffs menores.',
      }],
    });
  });

  it('lê o objeto único que o servidor serializa ao rodar uma proposta do lote', () => {
    const resultado = lerPedido(JSON.stringify(MELHORIA));
    expect(resultado.forma).toBe('melhorias');
    expect(resultado.melhorias).toHaveLength(1);
    expect(resultado.melhorias[0].titulo).toBe(MELHORIA.titulo);
  });

  it('aceita evidência em string e ignora evidência vazia ou de tipo errado', () => {
    const resultado = lerPedido(JSON.stringify([{ titulo: 'X', evidencias: ['olhar o README', '', 3, {}, null] }]));
    expect(resultado.melhorias[0].evidencias).toEqual([{ caminho: '', referencia: '', motivo: 'olhar o README' }]);
    expect(resultado.melhorias[0].tipo).toBe('');
  });

  it('JSON inválido nunca quebra: volta como texto do jeito que veio', () => {
    expect(lerPedido('[{"titulo": "sem fechar"')).toEqual({ forma: 'texto', texto: '[{"titulo": "sem fechar"' });
    expect(lerPedido('{ texto entre chaves }')).toEqual({ forma: 'texto', texto: '{ texto entre chaves }' });
  });

  it('JSON válido fora da forma volta como texto, sem esconder parte do pedido', () => {
    expect(lerPedido('[]').forma).toBe('texto');
    expect(lerPedido('[1, 2]').forma).toBe('texto');
    expect(lerPedido('{"tipo":"x"}').forma).toBe('texto');
    expect(lerPedido(JSON.stringify([MELHORIA, { tipo: 'sem título' }])).forma).toBe('texto');
    expect(lerPedido('[[]]').forma).toBe('texto');
  });
});
