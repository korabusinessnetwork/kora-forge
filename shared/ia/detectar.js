import catalogo from './provedores.json' with { type: 'json' };

// Detecção de provedor pelo formato da chave, e extração de chaves de qualquer texto colado
// (uma por linha, separadas por espaço ou vírgula, ou linhas VAR=valor de outro .env).
// Função pura, usada pelo servidor. Nada aqui guarda ou loga a chave.
const PROVEDORES = catalogo.provedores;
const REGEX = Object.entries(PROVEDORES)
  .filter(([, m]) => m.prefixo)
  .map(([id, m]) => [id, new RegExp(m.prefixo)]);

export function detectarProvedor(chave) {
  const achado = REGEX.find(([, rx]) => rx.test(chave));
  return achado ? achado[0] : null;
}

function provedorDaVariavel(variavel) {
  for (const [id, m] of Object.entries(PROVEDORES)) {
    if (new RegExp(`^${m.env}(_\\d+)?$`).test(variavel)) return id;
  }
  return null;
}

export function extrairChaves(texto) {
  const saida = [];
  const vistos = new Set();
  const adicionar = (valor, provedor) => {
    if (vistos.has(valor)) return;
    vistos.add(valor);
    saida.push({ valor, provedor });
  };
  for (const linha of String(texto ?? '').split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*['"]?([^'"\s]+)/);
    if (m) {
      const provedor = provedorDaVariavel(m[1]);
      if (provedor) adicionar(m[2], provedor);
      continue;
    }
    for (const bruto of linha.split(/[\s,;'"`]+/)) {
      const token = bruto.trim();
      if (token.length >= 20 && /^[A-Za-z0-9_.:-]+$/.test(token)) adicionar(token, detectarProvedor(token));
    }
  }
  return saida;
}
