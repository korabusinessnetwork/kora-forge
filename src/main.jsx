import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/global.css';
import { capturarTokenDaUrl, obterToken } from './services/sessao.js';
import App from './App.jsx';

// O token de sessão vem no fragmento da URL impressa no terminal. Captura antes do primeiro render.
capturarTokenDaUrl();

// Clicar o link do terminal numa aba já aberta troca só o fragmento, sem recarregar: o token antigo
// continuava valendo e a tela acusava a API local fora do ar. Token novo, carga nova.
globalThis.addEventListener?.('hashchange', () => {
  const antes = obterToken();
  if (capturarTokenDaUrl() === antes) return;
  globalThis.location.reload();
});

createRoot(document.getElementById('raiz')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
