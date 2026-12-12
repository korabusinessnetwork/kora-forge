"""
Gera o config.yaml do LiteLLM e o PLANO.md do motor de IA do Kora Forge (ADR-013).

Plano de chaves: cada AREA (frontend, backend, design...) tem uma FILA de modelos, do melhor para o
pior (shared/ia/plano.json). O proxy usa o primeiro disponivel; quando a cota gratis acaba, o proximo
assume. Varias chaves do mesmo provedor ficam na mesma posicao e se revezam.

As chaves vem SO das variaveis de ambiente que o Forge entrega ao subir o proxy (lidas do cofre).
Saida em IA_HOME (padrao ~/.kora-forge/ia): config.yaml, roteador.py (copiado: o LiteLLM carrega o
callback a partir da pasta do config), grandes.json e PLANO.md.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import time
from datetime import date
from pathlib import Path

import httpx
import yaml

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import comum  # noqa: E402  (catalogo unico de provedores)

ENV = comum.ler_env()
SAIDA = comum.IA_HOME

PROVIDERS = {
    n: {"env": m["env"], "prefix": m["rota"], "api_base": m.get("api_base"), "conta": bool(m.get("conta_na_chave")),
        **({"limite_pedido": m["limite_pedido"]} if m.get("limite_pedido") else {})}
    for n, m in comum.PROVEDORES.items()
}

# PLANO: fila de cada area, do MELHOR para o PIOR. Fonte unica: shared/ia/plano.json.
PLANO: dict[str, dict] = {
    area: {"desc": spec["descricao"], "fila": [(i["provedor"], i["modelo"], i["porque"]) for i in spec["fila"]]}
    for area, spec in comum.PLANO_JSON["plano"].items()
}
FALLBACKS = comum.PLANO_JSON["fallbacks"]
ORFREE = ("openrouter", "openrouter/free")
AREAS_VISAO = set(comum.PLANO_JSON["areas_visao"])
AREAS_RESERVA = set(comum.PLANO_JSON["areas_reserva"])
CACHE_MODELOS = SAIDA / "config" / "modelos_cache.json"


def listar_modelos_provedor(prov: str, var: str) -> list[str] | None:
    base, chave = comum.separar_conta(prov, ENV[var])
    try:
        r = httpx.get(base.rstrip("/") + "/models", headers={"Authorization": f"Bearer {chave}"}, timeout=comum.TIMEOUT_CONEXAO)
        r.raise_for_status()
        return [m["id"] for m in r.json().get("data", [])]
    except Exception as e:  # noqa: BLE001
        print(f"[!] {prov}: nao consegui listar os modelos ({type(e).__name__}); usando o cache se houver")
        return None


def descobrir_extras(keys: dict, campo: str = "candidatos") -> dict[str, str]:
    """Provedores adicionais: consulta a lista real de modelos (cache 12h) e escolhe o 1o candidato que existe."""
    try:
        cache = json.loads(CACHE_MODELOS.read_text(encoding="utf-8"))
    except Exception:
        cache = {}
    out = {}
    for prov, meta in comum.PROVEDORES.items():
        cand = meta.get(campo)
        if not cand or not keys.get(prov):
            continue
        if meta.get("sem_lista"):  # provedor sem rota /models: confia no catalogo
            out[prov] = cand[0]
            continue
        var = keys[prov][0]
        ent = cache.get(prov)
        if not ent or time.time() - ent.get("ts", 0) > 12 * 3600 or ent.get("var") != var:
            ids = listar_modelos_provedor(prov, var)
            if ids is not None:
                ent = cache[prov] = {"ts": time.time(), "var": var, "ids": ids}
        ids = {i.lower(): i for i in (ent or {}).get("ids", [])}
        escolhido = next((ids[c.lower()] for c in cand if c.lower() in ids), None)
        if escolhido:
            out[prov] = escolhido
        else:
            print(f"[!] {prov}: nenhum dos modelos de '{campo}' esta disponivel; provedor so via {prov}/<modelo>")
    CACHE_MODELOS.parent.mkdir(parents=True, exist_ok=True)
    CACHE_MODELOS.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    return out


def keys_for(env_prefix: str) -> list[str]:
    """Nomes das variaveis VAR, VAR_2, VAR_3... presentes no ambiente."""
    pat = re.compile(rf"^{re.escape(env_prefix)}(_\d+)?$")
    return sorted((k for k in ENV if pat.match(k)), key=lambda k: (len(k), k))


def main() -> int:
    SAIDA.mkdir(parents=True, exist_ok=True)
    keys = {name: keys_for(p["env"]) for name, p in PROVIDERS.items()}
    active = {n: len(k) for n, k in keys.items() if k}
    if not active:
        print("[!] Nenhuma chave de provedor no ambiente. Cadastre chaves na pagina IA do Forge.")
        return 1

    model_list: list[dict] = []
    plano_md: list[str] = []

    def params(prov: str, var: str, model: str) -> dict:
        p = PROVIDERS[prov]
        out = {"model": p["prefix"] + model, "api_key": f"os.environ/{var}"}
        if p["conta"]:  # chave no formato CONTA:TOKEN (Cloudflare)
            out["api_base"] = comum.separar_conta(prov, ENV[var])[0]
            out["api_key"] = f"os.environ/{var}_TOKEN"
        elif p["api_base"]:
            out["api_base"] = p["api_base"]
        return out

    escolhidos = descobrir_extras(keys)
    escolhidos_visao = descobrir_extras(keys, "candidatos_visao")  # usa o cache recem-atualizado

    for alias, spec in PLANO.items():
        plano_md.append(f"\n## `{alias}` — {spec['desc']}\n")
        plano_md.append("| # | Provedor | Modelo | Por que nesta posição |\n|---|---|---|---|")
        pos = 0
        fila = list(spec["fila"])
        if alias in AREAS_RESERVA and escolhidos:  # provedores adicionais: reserva no fim da fila
            extras = [(pv, md, f"reserva ({comum.PROVEDORES[pv]['tipo']}): escolhido da lista do provedor")
                      for pv, md in escolhidos.items()]
            i = len(fila) - 1 if fila and tuple(fila[-1][:2]) == ORFREE else len(fila)
            fila[i:i] = extras
        if alias in AREAS_VISAO and escolhidos_visao:  # reservas que enxergam imagens
            fila += [(pv, md, f"reserva de visão ({comum.PROVEDORES[pv]['tipo']}): escolhido da lista do provedor")
                     for pv, md in escolhidos_visao.items()]
        for prov, model, why in fila:
            if not keys.get(prov):
                plano_md.append(f"| – | {prov} | `{model}` | *sem chave cadastrada — pulado* |")
                continue
            pos += 1
            for var in keys[prov]:  # varias chaves = mesma posicao, revezando
                model_list.append({
                    "model_name": alias,
                    "litellm_params": {**params(prov, var, model), "order": pos},
                    "model_info": {"provider": prov, "key": var},
                })
            n = len(keys[prov])
            plano_md.append(f"| {pos} | {prov}{f' (x{n} chaves)' if n > 1 else ''} | `{model}` | {why} |")

    # variantes "<area>@grande": mesma fila sem provedores de limite_pedido pequeno
    pequenos = {n for n, p in PROVIDERS.items() if p.get("limite_pedido")}
    grandes = {}
    for alias in PLANO:
        dep = [e for e in model_list if e["model_name"] == alias]
        sem = [e for e in dep if e["model_info"]["provider"] not in pequenos]
        if sem and len(sem) < len(dep):
            grandes[alias] = min(PROVIDERS[p]["limite_pedido"] for p in pequenos
                                 if any(e["model_info"]["provider"] == p for e in dep))
            model_list.extend({**e, "model_name": f"{alias}@grande"} for e in sem)
    (SAIDA / "grandes.json").write_text(json.dumps(grandes), encoding="utf-8")

    # rotas curinga: <provedor>/<qualquer-modelo>
    for prov, vars_ in keys.items():
        for var in vars_:
            model_list.append({
                "model_name": f"{prov}/*",
                "litellm_params": params(prov, var, "*"),
                "model_info": {"provider": prov, "key": var},
            })

    present = {e["model_name"] for e in model_list}
    fb = dict(FALLBACKS)
    for alias in grandes:  # @grande cai para o @grande (ou a fila normal) das areas de reserva
        fb[f"{alias}@grande"] = [f"{d}@grande" if d in grandes else d for d in FALLBACKS.get(alias, [])]
    fallbacks = [{src: [d for d in dst if d in present]} for src, dst in fb.items()
                 if src in present and any(d in present for d in dst)]

    config = {
        "model_list": model_list,
        "router_settings": {
            # dentro de cada area, usa sempre o menor "order" disponivel (o melhor modelo);
            # chaves com o mesmo order se revezam
            "routing_strategy": "simple-shuffle",
            "num_retries": comum.NUM_RETRIES,
            "timeout": comum.TIMEOUT_PADRAO,      # provedor que nao responde perde a vez
            "allowed_fails": comum.ALLOWED_FAILS,      # 1 erro (ex.: 429 = cota acabou) ja tira o modelo da fila...
            "cooldown_time": comum.COOLDOWN_PADRAO,    # ...por 2 min; depois ele volta a ser tentado primeiro
            "fallbacks": fallbacks,
        },
        "litellm_settings": {"callbacks": ["roteador.roteador_auto"], "drop_params": True, "request_timeout": comum.TIMEOUT_PADRAO, "set_verbose": False},
        "general_settings": {"master_key": "os.environ/LITELLM_MASTER_KEY"},
    }
    SAIDA.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "roteador.py", SAIDA / "roteador.py")
    (SAIDA / "config.yaml").write_text(
        "# GERADO AUTOMATICAMENTE por gerar_config.py - edite o script, nao este arquivo.\n"
        + yaml.safe_dump(config, sort_keys=False, allow_unicode=True), encoding="utf-8")

    head = (
        "# Plano de chaves — melhor primeiro, pior por último\n\n"
        f"*Gerado por `gerar_config.py` em {date.today():%d/%m/%Y}. Para mudar, edite `shared/ia/plano.json` no Kora Forge.*\n\n"
        "Cada área usa **sempre o modelo de menor número disponível**. Quando a cota grátis dele acaba "
        "(erro 429), ele sai da fila por 2 minutos e o próximo assume; depois ele volta a ser tentado "
        "primeiro. Se a fila inteira esgotar, a área pega emprestada a fila de outra "
        "(ex.: `frontend` → `inteligente`).\n\n"
        f"**Provedores ativos:** {', '.join(f'{k} (x{v})' for k, v in active.items())}\n"
    )
    (SAIDA / "PLANO.md").write_text(head + "\n".join(plano_md) + "\n", encoding="utf-8")

    print(f"[ok] config.yaml + PLANO.md gerados. Provedores ativos: "
          + ", ".join(f"{k} x{v}" for k, v in active.items()))
    print(f"     {len(model_list)} deployments; areas: {', '.join(a for a in PLANO if a in present)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
