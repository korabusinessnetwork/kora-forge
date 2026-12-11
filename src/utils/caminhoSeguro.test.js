import { describe, it, expect } from 'vitest'
import { validarCaminhoSeguro } from './caminhoSeguro.js'
import path from 'node:path'

describe('caminhoSeguro', () => {
  it('deve permitir caminhos dentro da base', () => {
    const base = '/base'
    const alvo = 'sub/arquivo.txt'
    const resultado = validarCaminhoSeguro(base, alvo)
    expect(resultado).toBe(path.resolve(base, alvo))
  })

  it('deve bloquear path traversal (../)', () => {
    const base = '/base'
    const alvo = '../fora.txt'
    expect(() => validarCaminhoSeguro(base, alvo)).toThrowError(/Acesso negado/)
  })
})
