import fs from 'node:fs';
import path from 'node:path';

// Runtime do motor de IA (ADR-013): Python portátil e OpenCode, instalados por `npm run ia:instalar`
// em <home>/runtime, fora do git. Os dados do motor ficam em <home>/ia.
// Os caminhos são fixos em código a partir do home do Forge (controle CP-1 do ADR-010).
export function caminhosRuntime(home, plataforma = process.platform) {
  const windows = plataforma === 'win32';
  const runtime = path.join(home, 'runtime');
  return {
    runtime,
    iaHome: path.join(home, 'ia'),
    python: windows ? path.join(runtime, 'python', 'python.exe') : path.join(runtime, 'python', 'bin', 'python3'),
    opencode: path.join(runtime, 'opencode', windows ? 'opencode.exe' : 'opencode'),
  };
}

const existe = (arquivo) => {
  try {
    return fs.statSync(arquivo).isFile();
  } catch {
    return false;
  }
};

export function estadoRuntime(home, plataforma = process.platform) {
  const c = caminhosRuntime(home, plataforma);
  const python = existe(c.python);
  const opencode = existe(c.opencode);
  return { instalado: python && opencode, python, opencode };
}

// O uv cria, ao lado da pasta real `cpython-3.11.15-...`, um atalho `cpython-3.11-...` (junction).
// Mover o atalho e apagar o resto destrói a instalação, então a escolha é sempre a pasta real.
export function escolherPastaPython(entradas) {
  const real = entradas.find((e) => !e.atalho && /^cpython-\d+\.\d+\.\d+/.test(e.nome));
  return real ? real.nome : null;
}
