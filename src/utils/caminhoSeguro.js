import path from 'node:path'

export function validarCaminhoSeguro(caminhoBase, caminhoAlvo) {
  const baseAbsoluta = path.resolve(caminhoBase)
  const alvoAbsoluto = path.resolve(baseAbsoluta, caminhoAlvo)

  const relativo = path.relative(baseAbsoluta, alvoAbsoluto)

  if (relativo.startsWith('..') || path.isAbsolute(relativo) && relativo !== '') {
    const erro = new Error('Acesso negado: caminho fora da raiz permitida.')
    erro.code = 'FORGE_PATH_FORBIDDEN'
    throw erro
  }

  return alvoAbsoluto
}
