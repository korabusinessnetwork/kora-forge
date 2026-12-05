import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { caminhosRuntime, estadoRuntime } from './runtime.js';

// Roda os testes Python do motor (motor-ia/testes) com o Python do runtime. Sem o runtime
// instalado (`npm run ia:instalar`), o teste é pulado: o Forge funciona sem o motor (ADR-013).
const home = process.env.FORGE_HOME || path.join(os.homedir(), '.kora-forge');
const motor = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'motor-ia');
const instalado = estadoRuntime(home).python;

describe.skipIf(!instalado)('motor de IA (Python)', () => {
  it('passa nos testes unitários do motor-ia', () => {
    const r = spawnSync(caminhosRuntime(home).python, ['-m', 'unittest', 'testes.test_motor'], {
      cwd: motor,
      encoding: 'utf8',
      shell: false,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      timeout: 120000,
    });
    expect(r.stderr).toMatch(/OK\s*$/);
    expect(r.status).toBe(0);
  }, 150000);
});
