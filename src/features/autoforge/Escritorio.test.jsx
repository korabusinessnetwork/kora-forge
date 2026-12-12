import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import { mensagens } from '../../mensagens.js';
import Escritorio from './Escritorio.jsx';

const m = mensagens.autoforge;
const SUBAGENTE = {
  id: 'agente-1',
  papel: 'Implementação UI',
  tarefa: 'Criar painel do escritório',
  atividade: 'Montando componentes acessíveis',
  estado: 'trabalhando',
};

describe('Escritorio', () => {
  it('não mostra personagens sem rodada e distingue ausência de rodada', () => {
    renderizarComProvedores(<Escritorio />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.semRodada);
    expect(screen.queryByTestId('cartao-subagente')).toBeNull();
    expect(screen.queryByTestId('cartao-agente-principal')).toBeNull();
    expect(screen.queryByTestId('personagem-principal')).toBeNull();
  });

  it('mostra o planejador enquanto um lote é gerado e não há rodada', () => {
    renderizarComProvedores(<Escritorio planejando />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.planejandoSemSubagentes);
    const principal = screen.getByTestId('cartao-agente-principal');
    expect(within(principal).getByText(m.escritorio.agentePlanejador)).toBeTruthy();
    expect(within(principal).getByText(m.escritorio.tarefaPlanejador)).toBeTruthy();
    expect(screen.getByTestId('personagem-principal')).toBeTruthy();
    expect(screen.queryByText(m.escritorio.semRodada)).toBeNull();
  });

  it('mostra o agente principal em rodada ativa mesmo sem subagentes', () => {
    renderizarComProvedores(
      <Escritorio rodada={{ atividadeEstado: 'disponivel', subagentes: [] }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.principalSemSubagentes);
    const principal = screen.getByTestId('cartao-agente-principal');
    expect(within(principal).getByText(m.escritorio.agentePrincipal)).toBeTruthy();
    expect(within(principal).getByText(m.escritorio.principalTrabalhando)).toBeTruthy();
    expect(screen.getByTestId('personagem-principal')).toBeTruthy();
  });

  it('mostra no balão do agente principal o arquivo em que ele está mexendo', () => {
    renderizarComProvedores(
      <Escritorio rodada={{
        atividadeEstado: 'disponivel',
        atividadePrincipal: 'Mexendo em src/features/app.js',
        subagentes: [],
      }} />,
    );
    const principal = screen.getByTestId('personagem-principal');
    expect(within(principal).getByText('Mexendo em src/features/app.js')).toBeTruthy();
    expect(within(screen.getByTestId('cartao-agente-principal')).getByText('Mexendo em src/features/app.js')).toBeTruthy();
  });

  it('distingue atividade aguardando ou indisponível na rodada ativa', () => {
    const { rerender } = renderizarComProvedores(
      <Escritorio rodada={{ atividadeEstado: 'aguardando', subagentes: [] }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.atividadeAguardando);

    rerender(<Escritorio rodada={{
      atividadeEstado: 'indisponivel',
      atividadeErro: 'telemetria sem resposta',
      subagentes: [],
    }} />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.atividadeIndisponivel);
    expect(screen.getByText('telemetria sem resposta')).toBeTruthy();
    expect(within(screen.getByTestId('cartao-agente-principal')).getByText(m.escritorio.principalSemTelemetria)).toBeTruthy();
  });

  it('anuncia carregamento e falha da consulta como estados distintos', () => {
    const { rerender } = renderizarComProvedores(<Escritorio carregando />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.carregando);

    rerender(<Escritorio erro />);
    expect(screen.getByRole('alert')).toHaveTextContent(m.escritorio.erroCarregamento);
  });

  it('mostra exatamente um personagem por subagente, além do agente principal', () => {
    const subagentes = [
      SUBAGENTE,
      { ...SUBAGENTE, id: 'agente-2', papel: 'Revisão', estado: 'aguardando' },
    ];
    renderizarComProvedores(
      <Escritorio rodada={{ atividadeEstado: 'disponivel', subagentes }} />,
    );

    const personagens = screen.getAllByTestId('personagem-subagente');
    const cartoes = screen.getAllByTestId('cartao-subagente');
    expect(personagens).toHaveLength(2);
    expect(cartoes).toHaveLength(2);
    expect(screen.getAllByTestId('personagem-principal')).toHaveLength(1);
    expect(screen.getAllByTestId('cartao-agente-principal')).toHaveLength(1);
    expect(cartoes[0].querySelectorAll('svg')).toHaveLength(0);
    expect(within(cartoes[0]).getByText(SUBAGENTE.papel)).toBeTruthy();
    expect(within(cartoes[0]).getByText(SUBAGENTE.tarefa)).toBeTruthy();
    expect(within(cartoes[0]).getByText(SUBAGENTE.atividade)).toBeTruthy();
    expect(within(cartoes[0]).getByText(m.escritorio.estados.trabalhando)).toBeTruthy();
    expect(personagens[0].querySelector('svg').className.baseVal).toContain('emTrabalho');
    expect(personagens[1].querySelector('svg').className.baseVal).not.toContain('emTrabalho');
    expect(within(personagens[0]).getByText(SUBAGENTE.atividade)).toBeTruthy();
    expect(within(personagens[1]).getByText(SUBAGENTE.atividade)).toBeTruthy();
  });

  it('limita texto da tarefa e remove quebras de linha de forma segura', () => {
    const tarefa = `Resumo\n${'x'.repeat(200)}`;
    renderizarComProvedores(
      <Escritorio rodada={{
        atividadeEstado: 'disponivel',
        subagentes: [{ ...SUBAGENTE, tarefa }],
      }} />,
    );
    const textoTarefa = screen.getByText((_, elemento) => (
      elemento.tagName === 'SPAN' && elemento.textContent.startsWith('Resumo')
    ));
    expect(textoTarefa.textContent).toHaveLength(140);
    expect(textoTarefa.textContent).not.toContain('\n');
  });

  it('mantém a regra de movimento reduzido no CSS sem depender do motor do JSDOM', () => {
    const css = readFileSync('src/features/autoforge/escritorio.module.css', 'utf8');
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.emTrabalho[\s\S]*?animation:\s*none/);
  });
});
