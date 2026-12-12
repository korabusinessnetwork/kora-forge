import { useEffect } from 'react';
import { mensagens } from '../mensagens.js';

// Cada tela diz o próprio nome na aba do browser. Com o Forge aberto em várias abas, "KORA FORGE"
// repetido obrigava a pessoa a clicar em cada uma para descobrir qual é qual.
export function useTituloDaAba(tela) {
  useEffect(() => {
    if (!globalThis.document) return;
    globalThis.document.title = mensagens.app.tituloDaAba(tela);
  }, [tela]);
}
