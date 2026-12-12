import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderizarComProvedores } from '../../testes/renderizar.jsx';
import PaginaNaoEncontrada from './PaginaNaoEncontrada.jsx';
import { mensagens } from '../../mensagens.js';

const m = mensagens.naoEncontrada;

describe('PaginaNaoEncontrada', () => {
  it('diz o que aconteceu, mostra o endereço pedido e oferece a saída', () => {
    renderizarComProvedores(
      <Routes><Route path="*" element={<PaginaNaoEncontrada />} /></Routes>,
      { rota: '/rota-que-nao-existe' },
    );
    expect(screen.getByRole('heading', { level: 1, name: m.titulo })).toBeInTheDocument();
    expect(screen.getByText('/rota-que-nao-existe')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: m.voltar })).toHaveAttribute('href', '/');
  });
});
