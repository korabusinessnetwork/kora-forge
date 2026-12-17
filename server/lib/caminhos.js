import fs from 'node:fs';
import path from 'node:path';
import { ErroForge } from './erro.js';

// Controle C4: toda escrita fica dentro do workspace. Path traversal é bloqueio, não aviso.
function recusar(mensagem, detalhe = {}) {
  return new ErroForge('FORGE_PATH_FORBIDDEN', mensagem, detalhe);
}

function caminhoCanonico(absoluto) {
  let atual = path.resolve(absoluto);
  const pendentes = [];

  while (true) {
    let stat;
    try {
      stat = fs.lstatSync(atual);
    } catch (erro) {
      if (erro.code !== 'ENOENT' && erro.code !== 'ENOTDIR') {
        throw recusar('Não foi possível validar um ancestral do caminho.', { caminho: atual });
      }
      const pai = path.dirname(atual);
      if (pai === atual) throw recusar('Não foi possível resolver o caminho.', { caminho: absoluto });
      pendentes.unshift(path.basename(atual));
      atual = pai;
      continue;
    }

    try {
      return path.resolve(fs.realpathSync(atual), ...pendentes);
    } catch {
      throw recusar('Não foi possível resolver um ancestral do caminho.', { caminho: atual, link: stat.isSymbolicLink() });
    }
  }
}

function caminhoDentro(raiz, alvo) {
  const relativo = path.relative(raiz, alvo);
  return relativo === '' || (!path.isAbsolute(relativo) && relativo !== '..' && !relativo.startsWith(`..${path.sep}`));
}

// Confere o caminho e o alvo real do ancestral existente contra a raiz canônica.
export function garantirDentro(raiz, absoluto) {
  const raizLexica = path.resolve(raiz);
  const raizCanonica = caminhoCanonico(raizLexica);
  const alvoLexico = path.resolve(absoluto);
  let relativo;

  if (caminhoDentro(raizLexica, alvoLexico)) {
    relativo = path.relative(raizLexica, alvoLexico);
  } else if (caminhoDentro(raizCanonica, alvoLexico)) {
    relativo = path.relative(raizCanonica, alvoLexico);
  } else {
    throw recusar('Caminho fora do workspace.', { caminho: alvoLexico, raiz: raizCanonica });
  }

  const alvoCanonicoEsperado = path.resolve(raizCanonica, relativo);
  const ancestralCanonico = caminhoCanonico(alvoCanonicoEsperado);
  if (!caminhoDentro(raizCanonica, ancestralCanonico)) {
    throw recusar('Caminho fora do workspace.', { caminho: alvoCanonicoEsperado, raiz: raizCanonica });
  }
  return alvoCanonicoEsperado;
}

function validarRelativo(relativo) {
  if (typeof relativo !== 'string' || relativo.trim() === '') throw recusar('Caminho vazio.');
  if (path.isAbsolute(relativo) || path.win32.isAbsolute(relativo)) {
    throw recusar('Caminho precisa ser relativo à raiz do projeto.', { caminho: relativo });
  }
  if (relativo.split(/[\\/]/).includes('..')) {
    throw recusar('Caminho não pode conter "..".', { caminho: relativo });
  }
}

export function resolverNoWorkspace(raiz, relativo) {
  validarRelativo(relativo);
  return garantirDentro(raiz, path.resolve(raiz, relativo));
}

// Resolve a raiz uma vez só, seguindo link e junction. Quem vai escrever várias vezes guarda este
// valor e valida cada destino contra ele com `resolverNaRaizCanonica`.
export function canonizar(raiz) {
  return caminhoCanonico(path.resolve(raiz));
}

// Diretório onde um processo do Runner nasce, já validado contra o workspace. No Windows, um
// caminho com nome curto 8.3 (C:\Users\MATHEU~1\...) vira o nome longo: ferramentas como o Vite
// comparam a raiz real com o caminho pedido e respondem 403 quando um vem curto e o outro longo.
// Se a pasta ainda não existe, devolve o caminho como veio, e o spawn informa a falha.
// O caminho real é conferido de novo contra a raiz real: uma junction trocada depois da validação
// não pode levar o processo para fora do workspace.
export function diretorioDeExecucao(caminhoValidado, raiz) {
  let real;
  try {
    real = fs.realpathSync.native(caminhoValidado);
  } catch {
    return caminhoValidado;
  }
  let raizReal;
  try {
    raizReal = fs.realpathSync.native(raiz);
  } catch {
    throw recusar('Não foi possível resolver a raiz do workspace.', { raiz });
  }
  if (!caminhoDentro(raizReal, real)) throw recusar('O diretório de execução saiu do workspace.', { caminho: caminhoValidado });
  return real;
}

// Mesmo controle de `resolverNoWorkspace`, mas a raiz chega já canônica e não é resolvida de novo.
// Recanonizar a cada chamada abria uma janela (TOCTOU): se uma pasta abaixo da raiz virasse
// junction para fora depois da primeira validação, a raiz "nova" seguia o link e o destino passava
// por estar dentro dela. Ancorada na raiz fixa, a troca é vista como saída do workspace.
// Cada parte é validada sozinha, antes de juntar: `path.join` normaliza `..` e esconderia a subida.
export function resolverNaRaizCanonica(raizCanonica, ...partes) {
  if (typeof raizCanonica !== 'string' || !path.isAbsolute(raizCanonica)) {
    throw recusar('A raiz precisa ser absoluta e já canônica.', { raiz: raizCanonica });
  }
  if (partes.length === 0) throw recusar('Caminho vazio.');
  for (const parte of partes) validarRelativo(parte);

  const alvo = path.resolve(raizCanonica, ...partes);
  if (alvo === raizCanonica || !caminhoDentro(raizCanonica, alvo)) {
    throw recusar('Caminho fora do workspace.', { caminho: alvo, raiz: raizCanonica });
  }
  const ancestralCanonico = caminhoCanonico(alvo);
  if (!caminhoDentro(raizCanonica, ancestralCanonico)) {
    throw recusar('Caminho fora do workspace.', { caminho: alvo, raiz: raizCanonica });
  }
  return alvo;
}

// Um symlink ou ancestral que aponta para fora da raiz é recusado antes da leitura.
export function inspecionar(raiz, absoluto) {
  const alvo = garantirDentro(raiz, absoluto);
  let stat;
  try {
    stat = fs.lstatSync(alvo);
  } catch (erro) {
    if (erro.code === 'ENOENT' || erro.code === 'ENOTDIR') return null;
    throw recusar('Não foi possível inspecionar o caminho.', { caminho: alvo });
  }
  if (stat.isSymbolicLink()) {
    const real = fs.realpathSync(alvo);
    garantirDentro(raiz, real);
    return fs.statSync(alvo);
  }
  return stat;
}
