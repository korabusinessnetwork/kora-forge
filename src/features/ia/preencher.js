// Troca {chave} pelos valores. Mensagens moram em mensagens.js, os números chegam aqui.
export function preencher(modelo, valores = {}) {
  return String(modelo).replace(/\{(\w+)\}/g, (_, k) => (valores[k] ?? `{${k}}`));
}
