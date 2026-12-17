import {
  backupSchema, exportacaoSchema, listaBackupsSchema, planoRestauracaoSchema, restauracaoPendenteSchema,
} from '../../server/modules/backup/contratos.js';
import { baixarArquivo, enviar, obter, validarContrato } from './api.js';

export async function listarBackups() {
  return validarContrato(listaBackupsSchema, await obter('/backups'));
}
export async function criarBackup() {
  return validarContrato(backupSchema, await enviar('/backups', { confirmado: true }));
}
export async function prepararRestauracao(nome) {
  return validarContrato(planoRestauracaoSchema, await enviar('/backups/restauracao/preparar', { nome }));
}
export async function confirmarRestauracao(id) {
  return validarContrato(restauracaoPendenteSchema, await enviar('/backups/restauracao/confirmar', { id, confirmado: true }));
}
export async function exportarEventos() {
  const resultado = validarContrato(exportacaoSchema, await enviar('/backups/eventos/exportar', { confirmado: true }));
  const conteudo = await baixarArquivo(`/backups/eventos/${encodeURIComponent(resultado.arquivo)}`, 'application/x-ndjson');
  return { ...resultado, conteudo };
}
