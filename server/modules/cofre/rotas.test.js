import { describe, it, expect, afterEach } from 'vitest';
import { criarAppDeTeste } from '../../testes/apoio.js';

let ctx;
afterEach(async () => {
  if (ctx) await ctx.fechar();
  ctx = null;
});

const post = (url, payload) => ctx.app.inject({ method: 'POST', url: `/api${url}`, headers: ctx.cabecalhos, payload });
const health = () => ctx.app.inject({ method: 'GET', url: '/api/health', headers: ctx.cabecalhos });

describe('rotas do cofre', () => {
  it('health acompanha o estado: ausente, destrancado, trancado', async () => {
    ctx = criarAppDeTeste();
    expect((await health()).json().data.cofre).toBe('ausente');

    const criado = await post('/vault/criar', { senha: 'senha-mestre-forte' });
    expect(criado.statusCode).toBe(200);
    expect(criado.json().data).toEqual({ estado: 'destrancado' });
    expect((await health()).json().data.cofre).toBe('destrancado');

    expect((await post('/vault/trancar', {})).json().data).toEqual({ estado: 'trancado' });
    expect((await health()).json().data.cofre).toBe('trancado');

    expect((await post('/vault/destrancar', { senha: 'senha-mestre-forte' })).json().data).toEqual({ estado: 'destrancado' });
  });

  it('senha errada responde 401 FORGE_VAULT_SENHA', async () => {
    ctx = criarAppDeTeste();
    await post('/vault/criar', { senha: 'senha-mestre-forte' });
    await post('/vault/trancar', {});
    const resposta = await post('/vault/destrancar', { senha: 'senha-errada-123' });
    expect(resposta.statusCode).toBe(401);
    expect(resposta.json().error.codigo).toBe('FORGE_VAULT_SENHA');
  });

  it('criar duas vezes responde 409 FORGE_VAULT_EXISTE', async () => {
    ctx = criarAppDeTeste();
    await post('/vault/criar', { senha: 'senha-mestre-forte' });
    const resposta = await post('/vault/criar', { senha: 'senha-mestre-forte' });
    expect(resposta.statusCode).toBe(409);
    expect(resposta.json().error.codigo).toBe('FORGE_VAULT_EXISTE');
  });

  it('corpo fora do contrato responde FORGE_VALIDATION', async () => {
    ctx = criarAppDeTeste();
    const resposta = await post('/vault/criar', { senha: 'senha-mestre-forte', extra: 1 });
    expect(resposta.statusCode).toBe(400);
    expect(resposta.json().error.codigo).toBe('FORGE_VALIDATION');
  });

  it('nenhuma resposta do cofre ou do health contém a senha ou um segredo guardado', async () => {
    ctx = criarAppDeTeste();
    const senha = 'senha-mestre-unica-XYZ';
    const segredo = 'gsk_SEGREDO_QUE_NAO_PODE_VAZAR_123';
    const corpos = [];
    corpos.push((await post('/vault/criar', { senha })).body);

    const agora = new Date().toISOString();
    ctx.db.prepare("INSERT INTO api_templates (id, provider, nome, payload_json, criado_em) VALUES ('tpl', 't', 'T', '{}', ?)").run(agora);
    ctx.db.prepare("INSERT INTO api_connections (id, template_id, alias, criado_em, atualizado_em) VALUES ('c1', 'tpl', 'a', ?, ?)").run(agora, agora);
    ctx.app.servicos.cofre.guardar('c1', 'GROQ_API_KEY', segredo);

    corpos.push((await health()).body);
    corpos.push((await post('/vault/trancar', {})).body);
    corpos.push((await post('/vault/destrancar', { senha })).body);
    corpos.push((await post('/vault/destrancar', { senha: 'errada-errada' })).body);
    corpos.push((await health()).body);
    for (const corpo of corpos) {
      expect(corpo).not.toContain(segredo);
      expect(corpo).not.toContain(senha);
    }
  });
});
