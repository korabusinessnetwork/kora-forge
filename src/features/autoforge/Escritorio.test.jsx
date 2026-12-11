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
  it('não mostra personagens sem subagentes reais e distingue ausência de rodada', () => {
    renderizarComProvedores(<Escritorio />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.semRodada);
    expect(screen.queryByTestId('cartao-subagente')).toBeNull();
  });

  it('distingue rodada ativa sem subagentes da atividade aguardando ou indisponível', () => {
    const { rerender } = renderizarComProvedores(
      <Escritorio rodada={{ atividadeEstado: 'disponivel', subagentes: [] }} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.rodadaSemSubagentes);

    rerender(<Escritorio rodada={{ atividadeEstado: 'aguardando', subagentes: [] }} />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.atividadeAguardando);

    rerender(<Escritorio rodada={{
      atividadeEstado: 'indisponivel',
      atividadeErro: 'telemetria sem resposta',
      subagentes: [],
    }} />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.atividadeIndisponivel);
    expect(screen.getByText('telemetria sem resposta')).toBeTruthy();
  });

  it('anuncia carregamento e falha da consulta como estados distintos', () => {
    const { rerender } = renderizarComProvedores(<Escritorio carregando />);
    expect(screen.getByRole('status')).toHaveTextContent(m.escritorio.carregando);

    rerender(<Escritorio erro />);
    expect(screen.getByRole('alert')).toHaveTextContent(m.escritorio.erroCarregamento);
  });

  it('mostra exatamente um personagem por subagente e todos os campos em texto', () => {
    const subagentes = [
      SUBAGENTE,
      { ...SUBAGENTE, id: 'agente-2', papel: 'Revisão', estado: 'aguardando' },
    ];
    renderizarComProvedores(
      <Escritorio rodada={{ atividadeEstado: 'disponivel', subagentes }} />,
    );

    const planta = screen.getByRole('img', { name: m.escritorio.descricaoPlanta });
    const personagens = planta.querySelectorAll('svg');
    const cartoes = screen.getAllByTestId('cartao-subagente');
    expect(personagens).toHaveLength(2);
    expect(cartoes).toHaveLength(2);
    expect(cartoes[0].querySelectorAll('svg')).toHaveLength(0);
    expect(within(cartoes[0]).getByText(SUBAGENTE.papel)).toBeTruthy();
    expect(within(cartoes[0]).getByText(SUBAGENTE.tarefa)).toBeTruthy();
    expect(within(cartoes[0]).getByText(SUBAGENTE.atividade)).toBeTruthy();
    expect(within(cartoes[0]).getByText(m.escritorio.estados.trabalhando)).toBeTruthy();
    expect(personagens[0].className.baseVal).toContain('caminhando');
    expect(personagens[1].className.baseVal).not.toContain('caminhando');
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
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.caminhando[\s\S]*?animation:\s*none/);
  });
});
