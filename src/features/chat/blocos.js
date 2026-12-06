// Separa a resposta em blocos de texto e de código (```lingua ... ```), sem gerar HTML: o React
// escapa tudo, então conteúdo vindo do modelo nunca vira marcação (S-07).
export function dividirBlocos(texto) {
  const saida = [];
  const rx = /```([\w+#.-]*)\n?([\s\S]*?)(```|$)/g;
  let ultimo = 0;
  let m;
  while ((m = rx.exec(texto)) !== null) {
    if (m.index > ultimo) saida.push({ tipo: 'texto', conteudo: texto.slice(ultimo, m.index) });
    saida.push({ tipo: 'codigo', lingua: m[1] || '', conteudo: m[2].replace(/\n$/, '') });
    ultimo = rx.lastIndex;
    if (m[0] === '') rx.lastIndex += 1;
  }
  if (ultimo < texto.length) saida.push({ tipo: 'texto', conteudo: texto.slice(ultimo) });
  return saida.filter((b) => b.tipo === 'codigo' || b.conteudo);
}
