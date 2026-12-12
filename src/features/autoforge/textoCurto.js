// Texto que vem da telemetria dos agentes é dado, não marcação: tira caractere de controle,
// junta espaços e corta no limite para nenhum balão ou cartão estourar o layout.
export function textoCurto(valor, limite = 140) {
  return String(valor ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limite);
}
