"""
Caminhos, catalogo e ambiente do motor de IA do Kora Forge (ADR-013).

- Codigo: esta pasta (motor-ia/), dentro do repositorio.
- Dados: IA_HOME (padrao ~/.kora-forge/ia): config gerada, logs, cache de modelos, agente renderizado.
- Runtime: IA_RUNTIME (padrao ~/.kora-forge/runtime): Python portatil e OpenCode.
- Chaves: SO das variaveis de ambiente que o Forge entrega ao subir o proxy, lidas do cofre.
  Nada aqui le ou escreve .env (S-05, ADR-006).
- Catalogo de provedores e plano de filas: shared/ia/*.json, a mesma fonte que o Forge (Node) usa.
"""
from __future__ import annotations

import json
import os
import re
import shutil
from pathlib import Path

RAIZ = Path(__file__).resolve().parent                     # motor-ia/
REPO = RAIZ.parent                                         # raiz do Kora Forge
_FORGE_HOME = Path(os.environ.get("FORGE_HOME") or Path.home() / ".kora-forge")
IA_HOME = Path(os.environ.get("IA_HOME") or _FORGE_HOME / "ia")
RUNTIME = Path(os.environ.get("IA_RUNTIME") or _FORGE_HOME / "runtime")
PY = RUNTIME / "python" / ("python.exe" if os.name == "nt" else "bin/python3")
OPENCODE = RUNTIME / "opencode" / ("opencode.exe" if os.name == "nt" else "opencode")
LOGS = IA_HOME / "logs"
CONFIG = IA_HOME / "config"
DATA = IA_HOME / "data"
PROXY_URL = os.environ.get("IA_PROXY_URL", "http://127.0.0.1:4000").rstrip("/")
TIMEOUT_PADRAO = int(os.environ.get("IA_TIMEOUT_PADRAO", "90"))
TIMEOUT_CONEXAO = int(os.environ.get("IA_TIMEOUT_CONEXAO", "8"))
COOLDOWN_PADRAO = int(os.environ.get("IA_COOLDOWN_PADRAO", "120"))
NUM_RETRIES = int(os.environ.get("IA_NUM_RETRIES", "2"))
ALLOWED_FAILS = int(os.environ.get("IA_ALLOWED_FAILS", "1"))

_CATALOGO = json.loads((REPO / "shared" / "ia" / "provedores.json").read_text(encoding="utf-8"))
PROVEDORES: dict = _CATALOGO["provedores"]
RANKING = {p: (m["ranking"]["categoria"], m["ranking"]["motivo"]) for p, m in PROVEDORES.items()}
PLANO_JSON = json.loads((REPO / "shared" / "ia" / "plano.json").read_text(encoding="utf-8"))


# --------------------------------------------------------------------------- chaves (do ambiente)
def ler_env() -> dict[str, str]:
    """Variaveis de ambiente preenchidas. O Forge poe aqui as chaves do cofre ao subir o processo."""
    return {k: v for k, v in os.environ.items() if v and v.strip()}


def chaves_do_provedor(env: dict, prov: str) -> list[tuple[str, str]]:
    base = PROVEDORES[prov]["env"]
    pat = re.compile(rf"^{base}(_(\d+))?$")
    achadas = [(k, v) for k, v in env.items() if pat.match(k)]
    return sorted(achadas, key=lambda kv: int(pat.match(kv[0]).group(2) or 1))


def separar_conta(prov: str, valor: str) -> tuple[str, str]:
    """Cloudflare: 'CONTA:TOKEN' -> (api_base com a conta, token). Outros: (api_base, valor)."""
    meta = PROVEDORES[prov]
    base = meta.get("api_base", "")
    if meta.get("conta_na_chave") and ":" in valor:
        conta, token = valor.split(":", 1)
        return base.replace("{conta}", conta), token
    return base, valor


def env_proxy() -> dict[str, str]:
    """Chaves + o token separado das chaves 'CONTA:TOKEN'."""
    env = ler_env()
    extra = {}
    for prov, meta in PROVEDORES.items():
        if meta.get("conta_na_chave"):
            for var, valor in chaves_do_provedor(env, prov):
                extra[var + "_TOKEN"] = separar_conta(prov, valor)[1]
    return {**env, **extra}


# --------------------------------------------------------------------------- memoria e projetos
def vault() -> Path:
    """Pasta do Obsidian configurada no Forge (IA_VAULT). Sem ela, as licoes ficam em IA_HOME."""
    v = os.environ.get("IA_VAULT", "").strip()
    return Path(v) if v else IA_HOME / "memoria"


def nome_projeto(pasta: str) -> str:
    """O Forge passa o nome do projeto do Registry em IA_PROJETO; sem ele, o nome da pasta."""
    return os.environ.get("IA_PROJETO", "").strip() or Path(pasta).name


# --------------------------------------------------------------------------- ambiente do agente
def env_portatil() -> dict[str, str]:
    e = dict(os.environ)
    e.update({
        "OPENCODE_CONFIG_DIR": str(IA_HOME / "agente"),
        "OPENCODE_CONFIG": str(IA_HOME / "agente" / "opencode.json"),
        "OPENCODE_DISABLE_CLAUDE_CODE": "1",
        "XDG_DATA_HOME": str(DATA / "share"),
        "XDG_CONFIG_HOME": str(DATA / "config"),
        "XDG_CACHE_HOME": str(DATA / "cache"),
        "XDG_STATE_HOME": str(DATA / "state"),
        "PYTHONIOENCODING": "utf-8",
    })
    e["PATH"] = os.pathsep.join([str(OPENCODE.parent), str(PY.parent), e.get("PATH", "")])
    return e


def renderizar_modelos() -> int:
    """Copia motor-ia/agente para IA_HOME/agente. Arquivos *.tpl viram o nome sem .tpl, com os
    marcadores {{MOTOR}}, {{IA_HOME}}, {{PYTHON}} e {{VAULT}} trocados pelos caminhos deste PC."""
    origem, destino = RAIZ / "agente", IA_HOME / "agente"
    trocas = {
        "{{MOTOR}}": str(RAIZ).replace("\\", "/"),
        "{{IA_HOME}}": str(IA_HOME).replace("\\", "/"),
        "{{PYTHON}}": str(PY).replace("\\", "/"),
        "{{VAULT}}": str(vault()).replace("\\", "/"),
        "{{PROXY}}": PROXY_URL,
    }
    n = 0
    for arq in origem.rglob("*"):
        if arq.is_dir() or arq.suffix == ".py" or "__pycache__" in arq.parts:
            continue
        rel = arq.relative_to(origem)
        if arq.suffix == ".tpl":
            alvo = destino / rel.with_suffix("")
            texto = arq.read_text(encoding="utf-8")
            for k, v in trocas.items():
                texto = texto.replace(k, v)
            alvo.parent.mkdir(parents=True, exist_ok=True)
            alvo.write_text(texto, encoding="utf-8")
        else:
            alvo = destino / rel
            alvo.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(arq, alvo)
        n += 1
    return n
