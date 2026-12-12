import { describe, it, expect, vi } from 'vitest';
import { requisitarStream, ErroApi } from './api.js';
import { eventoChatSchema } from '@shared/schemas/chat.js';

// Resposta text/event-stream falsa, entregue em pedaços como o browser entrega.
function respostaStream(pedacos) {
  const codificador = new TextEncoder();
  let i = 0;
  const cancel = vi.fn(async () => {});
  const leitor = {
    read: async () => (i < pedacos.length ? { value: codificador.encode(pedacos[i++]), done: false } : { done: true }),
    cancel,
  };
  return {
    cancel,
    resposta: { status: 200, headers: { get: () => 'text/event-stream' }, body: { getReader: () => leitor } },
  };
}

describe('requisitarStream', () => {
  it('entrega cada evento válido já parseado, mesmo partido entre pedaços', async () => {
    const { resposta } = respostaStream(['data: {"delta":"Ol', 'á"}\n\ndata: {"fim":true,"mensagemId":"m1","modelo":"rapido"}\n\n']);
    const eventos = [];
    await requisitarStream('/x', {}, (e) => eventos.push(e), { fetchImpl: async () => resposta, schemaEvento: eventoChatSchema });
    expect(eventos).toEqual([{ delta: 'Olá' }, { fim: true, mensagemId: 'm1', modelo: 'rapido' }]);
  });

  it('JSON quebrado não some em silêncio: interrompe com erro de contrato', async () => {
    const { resposta, cancel } = respostaStream(['data: {"delta":"a"}\n\ndata: {quebrado\n\n']);
    const eventos = [];
    const promessa = requisitarStream('/x', {}, (e) => eventos.push(e), { fetchImpl: async () => resposta });
    await expect(promessa).rejects.toBeInstanceOf(ErroApi);
    await expect(promessa).rejects.toMatchObject({ codigo: 'FORGE_CONTRACT' });
    expect(eventos).toEqual([{ delta: 'a' }]);
    expect(cancel).toHaveBeenCalled();
  });

  it('evento fora do schema vira erro de contrato', async () => {
    const { resposta } = respostaStream(['data: {"delta":42}\n\n']);
    await expect(
      requisitarStream('/x', {}, () => {}, { fetchImpl: async () => resposta, schemaEvento: eventoChatSchema }),
    ).rejects.toMatchObject({ codigo: 'FORGE_CONTRACT' });
  });
});
