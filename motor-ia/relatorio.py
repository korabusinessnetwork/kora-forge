"""
Relatorio de logs: tudo que a IA fez (acoes do agente + chamadas ao proxy), para ela
analisar os proprios erros.

Fontes:
  logs/acoes.jsonl  - cada ferramenta usada pelo agente (OpenCode)   <- agente/aprendiz.py
  logs/proxy.jsonl  - cada chamada a uma API (modelo, tempo, erro)    <- roteador.py

Saidas:
  logs/RELATORIO.md                       relatorio completo
  logs/RESUMO.md                          resumo curto que a IA le antes de cada tarefa
  D:/Vault/kora/Relatorios/AAAA-MM-DD.md  copia no Obsidian

Uso:
  .venv\\Scripts\\python.exe relatorio.py                 (ultimos 7 dias)
  .venv\\Scripts\\python.exe relatorio.py --dias 30
  .venv\\Scripts\\python.exe relatorio.py --analisar      (+ a IA analisa os erros e grava licoes)
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import comum  # noqa: E402

LOGS = comum.LOGS
VAULT = comum.vault()
INDICE = VAULT / "Aprendizados" / "_indice.md"


# ---------------------------------------------------------------- leitura
def ler(arq: Path, desde: datetime) -> list[dict]:
    if not arq.exists():
        return []
    out = []
    for linha in arq.read_text(encoding="utf-8").splitlines():
        try:
            r = json.loads(linha)
            if datetime.fromisoformat(r["ts"]) >= desde:
                out.append(r)
        except Exception:
            continue
    return out


def assinatura(r: dict) -> str:
    """Normaliza o erro para agrupar repeticoes: tira caminhos, numeros e ids."""
    txt = (r.get("erroCodigo") or r.get("resumo") or r.get("erro") or "").strip()
    linhas = [l.strip() for l in txt.splitlines() if l.strip()]
    chave = next((l for l in reversed(linhas) if re.search(r"error|erro|fail|not|denied|invalid|no such|n[aã]o", l, re.I)),
                 linhas[-1] if linhas else "?")
    chave = re.sub(r"https?://\S+", "<url>", chave)
    chave = re.sub(r"[A-Za-z]:[\\/][^\s'\"]+|(?<![\w<])/[\w./-]+", "<caminho>", chave)
    chave = re.sub(r"\S{40,}", "<caminho>", chave)  # caminho que o shell "comeu" as barras
    chave = re.sub(r"<caminho>:?", "<caminho>", chave)
    chave = re.sub(r"\d+", "N", chave)
    return f"{r.get('ferramenta')}: {chave[:110]}"


def licoes_existentes() -> list[tuple[str, str, str]]:
    """[(nome, data, texto)] das licoes do indice; texto = linha do indice + conteudo da nota."""
    if not INDICE.exists():
        return []
    out = []
    for l in INDICE.read_text(encoding="utf-8").splitlines():
        m = re.search(r"\[\[((\d{4}-\d{2}-\d{2})-[^\]]+)\]\]", l)
        if m:
            nota = INDICE.parent / f"{m.group(1)}.md"
            corpo = nota.read_text(encoding="utf-8") if nota.exists() else ""
            out.append((m.group(1), m.group(2), (l + " " + corpo).lower()))
    return out


def cobertura(sig: str, licoes) -> tuple[str, str] | None:
    """Licao que cobre este erro: 1) assinatura exata gravada no cabecalho da nota (erros: [...]);
    2) senao, sobreposicao de palavras-chave."""
    for nome, data, texto in licoes:
        if sig.lower() in texto:
            return (nome, data)
    palavras = {w for w in re.findall(r"[a-zA-ZÀ-ú_]{5,}", sig.lower()) if w not in {"caminho", "error", "erro"}}
    melhor = None
    for nome, data, linha in licoes:
        hits = sum(1 for w in palavras if w in linha)
        if hits >= 2 and (not melhor or hits > melhor[2]):
            melhor = (nome, data, hits)
    return (melhor[0], melhor[1]) if melhor else None


# ---------------------------------------------------------------- analise
def analisar_dados(acoes: list[dict], proxy: list[dict]) -> dict:
    licoes = licoes_existentes()
    erros = [a for a in acoes if a.get("status") == "erro"]

    grupos: dict[str, list[dict]] = defaultdict(list)
    for e in erros:
        grupos[assinatura(e)].append(e)
    recorrentes = []
    for sig, lista in sorted(grupos.items(), key=lambda kv: -len(kv[1])):
        cob = cobertura(sig, licoes)
        depois = [e for e in lista if cob and e["ts"][:10] > cob[1]]  # repetiu DEPOIS da licao?
        recorrentes.append({
            "sig": sig, "n": len(lista), "sessoes": len({e["sessao"] for e in lista}),
            "ultimo": max(e["ts"] for e in lista), "exemplo": lista[-1],
            "licao": cob[0] if cob else None, "repetiu_depois": len(depois),
        })

    por_ferr = defaultdict(lambda: [0, 0])
    for a in acoes:
        por_ferr[a.get("ferramenta")][0] += 1
        por_ferr[a.get("ferramenta")][1] += a.get("status") == "erro"

    # proxy: por area e por modelo
    pm = defaultdict(lambda: {"ok": 0, "erro": 0, "seg": [], "tipos": Counter()})
    servidos = defaultdict(Counter)
    for p in proxy:
        area = (p.get("area") or "?").replace("@grande", "")
        k = (area, p.get("modelo") or "?")
        pm[k][p["status"]] += 1
        if p["status"] == "ok":
            pm[k]["seg"].append(p.get("seg") or 0)
            servidos[area][k[1]] += 1
        else:
            pm[k]["tipos"][p.get("tipo", "outro")] += 1

    sugestoes = []
    for r in recorrentes:
        if r["n"] >= 2 and not r["licao"]:
            sugestoes.append(f"Erro repetido {r['n']}x sem lição: `{r['sig']}` → virar lição.")
        elif r["licao"] and r["repetiu_depois"]:
            sugestoes.append(f"A lição [[{r['licao']}]] não está funcionando: o erro `{r['sig']}` "
                             f"repetiu {r['repetiu_depois']}x depois dela → reforçar/reescrever.")
    for (area, modelo), v in pm.items():
        tot = v["ok"] + v["erro"]
        if tot >= 4 and v["erro"] / tot >= 0.5:
            tipo, n = v["tipos"].most_common(1)[0]
            if tipo == "cota-diaria":
                sugestoes.append(f"`{modelo}` esgotou a cota diária {n}x em `{area}` → mais chaves/provedores ajudam.")
            elif tipo == "pedido-grande-demais":
                sugestoes.append(f"`{modelo}` recusou pedido grande {n}x em `{area}` → conferir limite_pedido no gerar_config.")
            else:
                sugestoes.append(f"`{modelo}` falhou {v['erro']}/{tot} em `{area}` ({tipo}) → considerar rebaixar no PLANO.")
    return {"recorrentes": recorrentes, "por_ferr": por_ferr, "pm": pm, "servidos": servidos,
            "sugestoes": sugestoes, "erros": erros}


# ---------------------------------------------------------------- escrita
def pct(a, b):
    return f"{(100 * a / b):.0f}%" if b else "–"


def montar(acoes, proxy, d, dias, analise_ia: str = "") -> tuple[str, str]:
    hoje = date.today().isoformat()
    sess = {a["sessao"] for a in acoes}
    n_err = len(d["erros"])
    p_err = sum(1 for p in proxy if p["status"] == "erro")
    traces = {p.get("trace") for p in proxy if p["status"] == "ok"}
    R = [f"---\ntipo: relatorio\ndata: {hoje}\nperiodo_dias: {dias}\n---\n",
         f"# Relatório de ações da IA — {datetime.now():%d/%m/%Y %H:%M}\n",
         f"Período: últimos {dias} dias.\n",
         "## Resumo\n",
         "| | Total | Falhas | Taxa de falha |\n|---|---|---|---|",
         f"| Ações do agente ({len(sess)} sessões) | {len(acoes)} | {n_err} | {pct(n_err, len(acoes))} |",
         f"| Chamadas às APIs | {len(proxy)} | {p_err} | {pct(p_err, len(proxy))} |",
         f"| Pedidos atendidos | {len(traces)} | | |\n"]

    if d["sugestoes"]:
        R.append("## O que fazer\n")
        R += [f"- {s}" for s in d["sugestoes"]]
        R.append("")
    if analise_ia:
        R.append("## Análise da própria IA\n")
        R.append(analise_ia.strip() + "\n")

    R.append("## Erros do agente (agrupados pelo tipo)\n")
    if d["recorrentes"]:
        R.append("| Erro (normalizado) | Vezes | Sessões | Último | Lição |\n|---|---|---|---|---|")
        for r in d["recorrentes"][:20]:
            lic = f"[[{r['licao']}]]" + (f" ⚠ repetiu {r['repetiu_depois']}x depois" if r["repetiu_depois"] else "") \
                if r["licao"] else "**sem lição**"
            R.append(f"| `{r['sig']}` | {r['n']} | {r['sessoes']} | {r['ultimo'][:16]} | {lic} |")
    else:
        R.append("Nenhum erro de ação no período.")
    R.append("")

    R.append("## Ações por ferramenta\n")
    R.append("| Ferramenta | Usos | Falhas | Taxa |\n|---|---|---|---|")
    for f, (n, e) in sorted(d["por_ferr"].items(), key=lambda kv: -kv[1][0]):
        R.append(f"| {f} | {n} | {e} | {pct(e, n)} |")
    R.append("")

    R.append("## APIs por área (plano de chaves)\n")
    R.append("| Área | Modelo | Sucesso | Falhas | Tipo de falha | Tempo médio |\n|---|---|---|---|---|---|")
    for (area, modelo), v in sorted(d["pm"].items()):
        tipos = ", ".join(f"{t} {n}" for t, n in v["tipos"].most_common(3)) or "–"
        media = f"{sum(v['seg']) / len(v['seg']):.1f}s" if v["seg"] else "–"
        R.append(f"| {area} | `{modelo}` | {v['ok']} | {v['erro']} | {tipos} | {media} |")
    R.append("")

    R.append("## Últimas falhas do agente (detalhe)\n")
    for e in d["erros"][-10:]:
        R.append(f"- **{e['ts'][:16]}** `{e.get('ferramenta')}` em `{e.get('projeto')}`: "
                 f"{e.get('resumo') or e.get('erroCodigo') or 'Falha registrada.'}")
    relatorio = "\n".join(R) + "\n"

    # resumo curto para a IA ler antes de cada tarefa
    S = [f"# Resumo dos seus erros recentes ({hoje}, últimos {dias} dias)\n",
         f"Ações: {len(acoes)} ({pct(n_err, len(acoes))} com falha). Chamadas de API: {len(proxy)} "
         f"({pct(p_err, len(proxy))} com falha).\n"]
    top = [r for r in d["recorrentes"] if r["n"] >= 2][:6]
    if top:
        S.append("Erros que você REPETIU (evite):")
        for r in top:
            S.append(f"- {r['n']}x `{r['sig']}`" + (f" — ver [[{r['licao']}]]" if r["licao"] else " — ainda sem lição"))
    else:
        S.append("Nenhum erro repetido no período.")
    if d["sugestoes"]:
        S.append("\nPendências:")
        S += [f"- {s}" for s in d["sugestoes"][:6]]
    resumo = "\n".join(S) + "\n"
    return relatorio, resumo


# ---------------------------------------------------------------- analise pela IA
PROMPT = """Você é uma IA de programação analisando o RELATÓRIO DOS SEUS PRÓPRIOS ERROS.

{relatorio}

Lições que JÁ existem no vault:
{indice}

Tarefa:
1. Diagnóstico: para cada erro recorrente e cada problema de API, explique em 1-2 frases a causa
   provável e o que você vai fazer diferente. Seja concreto (comando, arquivo, ferramenta).
2. Lições: crie SOMENTE para os erros citados na seção "O que fazer" (erros repetidos ou que
   repetiram depois da lição). Erro que aconteceu uma vez e problema de API/cota ficam só no
   diagnóstico. Antes de escrever, leia o detalhe real em "Últimas falhas" (comando e saída), não
   só o texto normalizado. Para cada um desses, escreva uma lição
   concreta (o que aconteceu, por quê, o que fazer na próxima vez). Não invente erro que não está aqui.
   Se uma lição existente JÁ cobre o erro, NÃO crie outra: ponha em "cobertos". Só crie uma nova
   para um erro coberto se o relatório marcar "⚠ repetiu depois" nele (aí use slug terminando em -v2).
   Em "erro_sig", copie EXATAMENTE o texto do erro normalizado da tabela (entre crases).

Responda SOMENTE com JSON:
{{"diagnostico": "markdown curto com bullets",
  "licoes": [{{"erro_sig": "texto exato da tabela", "slug": "kebab-case", "titulo": "regra no imperativo",
    "projeto": "geral", "tags": ["erro-recorrente", "..."], "aconteceu": "...", "porque": "...", "proxima": "..."}}],
  "cobertos": [{{"erro_sig": "texto exato da tabela", "licao": "nome-da-nota-existente"}}]}}"""


def ligar_erro(nome: str, sig: str) -> None:
    """Grava a assinatura do erro no cabecalho da nota da licao (lista "erros:")."""
    nota = INDICE.parent / f"{nome.strip('[]')}.md"
    if not sig or not nota.exists():
        return
    txt = nota.read_text(encoding="utf-8")
    if sig.lower() in txt.lower() or not txt.startswith("---"):
        return
    item = json.dumps(sig, ensure_ascii=False)
    if re.search(r"^erros: \[", txt, re.M):
        txt = re.sub(r"^erros: \[(.*)\]$", lambda m: f"erros: [{m.group(1)}, {item}]" if m.group(1) else f"erros: [{item}]",
                     txt, count=1, flags=re.M)
    else:
        txt = txt.replace("---\n", f"---\nerros: [{item}]\n", 1)
    nota.write_text(txt, encoding="utf-8")


def analisar_com_ia(relatorio: str) -> tuple[str, list[str]]:
    import httpx
    sys.path.insert(0, str(ROOT / "agente"))
    import aprendiz  # reaproveita o gravador de licoes no vault

    key = comum.ler_env().get("LITELLM_MASTER_KEY", "")
    for modelo in ("revisao", "inteligente"):
        try:
            r = httpx.post(f"{comum.PROXY_URL}/v1/chat/completions", timeout=240,
                           headers={"Authorization": f"Bearer {key}"},
                           json={"model": modelo, "temperature": 0.1, "max_tokens": 3000,
                                 "messages": [{"role": "user", "content": PROMPT.format(relatorio=relatorio[:12000],
                                 indice=INDICE.read_text(encoding="utf-8")[-3000:] if INDICE.exists() else "(nenhuma)")}]})
            r.raise_for_status()
            c = r.json()["choices"][0]["message"]["content"] or ""
            js = json.loads(c[c.index("{"): c.rindex("}") + 1])
            novos = aprendiz.gravar(js.get("licoes") or [], f"análise do relatório de logs de {date.today()}")
            for c in js.get("cobertos") or []:  # liga o erro a licao existente (cabecalho "erros:")
                ligar_erro(str(c.get("licao", "")), str(c.get("erro_sig", "")))
            return js.get("diagnostico", ""), novos
        except Exception as e:  # noqa: BLE001
            print(f"[!] análise com {modelo} falhou: {e}")
    return "", []


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dias", type=int, default=7)
    ap.add_argument("--analisar", action="store_true", help="a IA analisa os erros e grava lições")
    a = ap.parse_args()

    desde = datetime.now() - timedelta(days=a.dias)
    acoes = ler(LOGS / "acoes.jsonl", desde)
    proxy = ler(LOGS / "proxy.jsonl", desde)
    d = analisar_dados(acoes, proxy)
    relatorio, resumo = montar(acoes, proxy, d, a.dias)

    if a.analisar and d["sugestoes"]:
        diag, novos = analisar_com_ia(relatorio)
        if diag or novos:
            extra = diag + ("\n\nLições gravadas agora: " + ", ".join(f"[[{n}]]" for n in novos) if novos else "")
            d = analisar_dados(acoes, proxy)  # recalcula cobertura com as licoes novas
            relatorio, resumo = montar(acoes, proxy, d, a.dias, extra)
            print(f"Relatório: análise feita, {len(novos)} lição(ões) nova(s).")

    LOGS.mkdir(exist_ok=True)
    (LOGS / "RELATORIO.md").write_text(relatorio, encoding="utf-8")
    (LOGS / "RESUMO.md").write_text(resumo, encoding="utf-8")
    try:
        (VAULT / "Relatorios").mkdir(parents=True, exist_ok=True)
        (VAULT / "Relatorios" / f"{date.today().isoformat()}.md").write_text(relatorio, encoding="utf-8")
    except OSError:
        pass
    print(f"Relatório: {len(acoes)} ações, {len(proxy)} chamadas de API, {len(d['sugestoes'])} pendência(s). "
          f"Veja logs\\RELATORIO.md")


if __name__ == "__main__":
    main()
