"""
Aprendiz automatico: roda sozinho ao fim de cada sessao do OpenCode (plugin aprendiz.js).

1. Exporta a sessao (opencode export <id>).
2. Resume o que aconteceu: pedido, comandos/ferramentas, o que FALHOU e como foi resolvido.
3. Pede ao modelo de "revisao" (via proxy) as licoes que passam no filtro de qualidade.
4. Grava cada licao em D:/Vault/kora/Aprendizados/ e atualiza o _indice.md.

Nao depende do agente lembrar de aprender. Log em agente/aprendiz.log.
Uso manual:  .venv\\Scripts\\python.exe agente\\aprendiz.py <sessionID> <pasta-do-projeto>
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from datetime import date, datetime
from pathlib import Path

import httpx

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
sys.path.insert(0, str(RAIZ))
import comum  # noqa: E402  (caminhos portateis)

VAULT = comum.vault() / "Aprendizados"
INDICE = VAULT / "_indice.md"
FEITOS = comum.IA_HOME / "aprendiz_feitos.json"
LOG = comum.LOGS / "aprendiz.log"
KEY = comum.ler_env().get("LITELLM_MASTER_KEY", "")
OPENCODE = str(comum.OPENCODE)


def log(msg: str) -> None:
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S}  {msg}\n")


def exportar(sid: str, pasta: str) -> dict:
    out = subprocess.run([OPENCODE, "export", sid], cwd=pasta, capture_output=True, stdin=subprocess.DEVNULL,
                         text=True, encoding="utf-8", errors="replace", timeout=120)
    raw = out.stdout
    return json.loads(raw[raw.index("{"):])


def resumir(sessao: dict) -> tuple[str, int, int]:
    """Transcricao enxuta: (texto, n_ferramentas, n_erros)."""
    linhas, n_tools, n_err = [], 0, 0
    for m in sessao.get("messages", []):
        role = m.get("info", {}).get("role")
        for p in m.get("parts", []):
            t = p.get("type")
            if t == "text" and p.get("text", "").strip():
                txt = p["text"].strip().replace("\n", " ")
                linhas.append(f"[{'USUARIO' if role == 'user' else 'IA'}] {txt[:600]}")
            elif t == "tool":
                n_tools += 1
                st = p.get("state", {})
                inp = st.get("input", {}) or {}
                alvo = inp.get("command") or inp.get("filePath") or inp.get("pattern") or inp.get("description") or ""
                status = st.get("status")
                saida = str(st.get("output") or st.get("error") or "")
                erro = status == "error" or re.search(r"Traceback|Error|FAILED|No module|not found|No such file", saida)
                if erro:
                    n_err += 1
                    linhas.append(f"[FERRAMENTA {p.get('tool')} - FALHOU] {str(alvo)[:200]} => {saida[:500]}")
                else:
                    linhas.append(f"[ferramenta {p.get('tool')} ok] {str(alvo)[:160]}")
    return "\n".join(linhas)[-14000:], n_tools, n_err


LOGS = comum.LOGS
ERRO_SAIDA = re.compile(r"Traceback|Error:|FAILED|No module named|command not found|No such file|"
                        r"exit code [1-9]|is not recognized|não é reconhecido", re.I)


def registrar_acoes(sessao: dict, sid: str, pasta: str, ja_registradas: int) -> int:
    """Grava cada acao (chamada de ferramenta) nova da sessao em logs/acoes.jsonl."""
    LOGS.mkdir(exist_ok=True)
    titulo = sessao.get("info", {}).get("title", "")
    i, novas = 0, 0
    with (LOGS / "acoes.jsonl").open("a", encoding="utf-8") as f:
        for m in sessao.get("messages", []):
            for p in m.get("parts", []):
                if p.get("type") != "tool":
                    continue
                i += 1
                if i <= ja_registradas:
                    continue
                st = p.get("state", {}) or {}
                inp = st.get("input", {}) or {}
                tool = p.get("tool")
                alvo = inp.get("command") or inp.get("filePath") or inp.get("pattern") or inp.get("description") or ""
                saida = str(st.get("output") or st.get("error") or "")
                falhou = st.get("status") == "error" or (tool == "bash" and bool(ERRO_SAIDA.search(saida[:3000])))
                t = st.get("time", {}) or {}
                seg = round((t.get("end", 0) - t.get("start", 0)) / 1000, 1) if t.get("end") else None
                ts = datetime.fromtimestamp(t["start"] / 1000).isoformat(timespec="seconds") if t.get("start") else \
                    datetime.now().isoformat(timespec="seconds")
                reg = {"ts": ts, "sessao": sid, "titulo": titulo[:80], "projeto": comum.nome_projeto(pasta),
                       "ferramenta": tool, "status": "erro" if falhou else "ok", "seg": seg}
                if falhou:
                    reg.update({
                        "erroCodigo": "FORGE_AGENT_TOOL_FAILED",
                        "resumo": "A ferramenta terminou com erro.",
                    })
                exit_code = st.get("exitCode", st.get("exit_code"))
                if type(exit_code) is int:
                    reg["exitCode"] = exit_code
                f.write(json.dumps(reg, ensure_ascii=False) + "\n")
                novas += 1
    return novas


PROMPT = """Você é o APRENDIZ de uma IA de programação. Analise a sessão abaixo e extraia LIÇÕES
para a memória de longo prazo, que serão lidas antes de toda tarefa futura.

Filtro de qualidade (obrigatório):
- Só entra o que é CONCRETO: cita arquivo/tecnologia/comando, o erro real e o que muda na próxima vez.
- Conta sempre como lição: ferramenta/comando que falhou e precisou ser trocado (ex.: pacote ausente,
  sintaxe de shell que não funciona no Windows/Git Bash), teste que falhou antes de passar,
  suposição errada sobre o projeto.
- NÃO entra: coisa genérica ("testar melhor"), o que deu certo de primeira sem surpresa,
  nem algo já coberto pelas lições existentes listadas abaixo.
- Se nada passar, devolva lista vazia. Lista vazia é melhor que ruído.

Lições que JÁ existem (não repita):
{existentes}

Projeto (pasta): {projeto}

Sessão:
{sessao}

Responda SOMENTE com JSON, sem texto fora dele:
{{"licoes": [{{"slug": "kebab-case-curto", "titulo": "regra em uma frase no imperativo",
 "projeto": "{projeto_nome} ou geral", "tags": ["linguagem", "area"],
 "aconteceu": "arquivo/comando + erro concreto", "porque": "causa",
 "proxima": "o que fazer diferente, verificável"}}]}}"""


def pedir_licoes(texto: str, pasta: str) -> list[dict]:
    existentes = INDICE.read_text(encoding="utf-8")[-4000:] if INDICE.exists() else "(nenhuma)"
    nome = comum.nome_projeto(pasta)
    msg = PROMPT.format(existentes=existentes, projeto=pasta, projeto_nome=nome, sessao=texto)
    for modelo in ("revisao", "inteligente"):
        try:
            r = httpx.post(f"{comum.PROXY_URL}/v1/chat/completions", timeout=240,
                           headers={"Authorization": f"Bearer {KEY}"},
                           json={"model": modelo, "temperature": 0.1, "max_tokens": 3000,
                                 "messages": [{"role": "user", "content": msg}]})
            r.raise_for_status()
            conteudo = r.json()["choices"][0]["message"]["content"] or ""
            js = conteudo[conteudo.index("{"): conteudo.rindex("}") + 1]
            return json.loads(js).get("licoes", [])
        except Exception as e:  # noqa: BLE001
            log(f"modelo {modelo} falhou: {e}")
    return []


def gravar(licoes: list[dict], origem: str) -> list[str]:
    VAULT.mkdir(parents=True, exist_ok=True)
    if not INDICE.exists():
        INDICE.write_text("---\ntipo: indice\n---\n\n# Índice de aprendizados\n\n## geral\n", encoding="utf-8")
    indice = INDICE.read_text(encoding="utf-8")
    hoje = date.today().isoformat()
    feitos = []
    for l in licoes:
        slug = re.sub(r"[^a-z0-9-]+", "-", str(l.get("slug", "licao")).lower()).strip("-")[:60] or "licao"
        nome = f"{hoje}-{slug}"
        if f"[[{nome}]]" in indice:
            continue
        tags = [re.sub(r"[^a-z0-9-]", "", str(t).lower()) for t in (l.get("tags") or [])][:4]
        projeto = str(l.get("projeto") or "geral").strip() or "geral"
        (VAULT / f"{nome}.md").write_text(
            f"---\ntipo: aprendizado\nprojeto: {projeto}\ntags: [{', '.join(tags)}]\ndata: {hoje}\n"
            f"origem: {origem}\nautor: aprendiz-automatico\n"
            + (f"erros: [{json.dumps(str(l['erro_sig']), ensure_ascii=False)}]\n" if l.get("erro_sig") else "")
            + "---\n\n"
            f"# {l.get('titulo', '').strip()}\n\n"
            f"**O que aconteceu:** {l.get('aconteceu', '').strip()}\n\n"
            f"**Por quê:** {l.get('porque', '').strip()}\n\n"
            f"**Na próxima vez:** {l.get('proxima', '').strip()}\n", encoding="utf-8")
        linha = f"- [[{nome}]] — {l.get('titulo', '').strip()} ({' '.join('#' + t for t in tags if t)})"
        secao = f"## {projeto}"
        if secao in indice:  # mais recente no topo da secao
            indice = indice.replace(secao + "\n", secao + "\n\n" + linha + "\n", 1).replace("\n\n\n", "\n\n")
        else:
            indice = indice.rstrip() + f"\n\n{secao}\n\n{linha}\n"
        feitos.append(nome)
    indice = re.sub(r"(- \[\[[^\n]*)\n\n+(?=- \[\[)", r"\1\n", indice)  # lista sem linhas em branco
    INDICE.write_text(indice, encoding="utf-8")
    return feitos


def recentes(pasta: str, desde_ms: int) -> list[str]:
    """IDs das sessoes desta pasta alteradas desde desde_ms (mais antigas primeiro)."""
    out = subprocess.run([OPENCODE, "session", "list", "--format", "json", "-n", "30"], cwd=pasta,
                         capture_output=True, text=True, encoding="utf-8", errors="replace",
                         timeout=120, stdin=subprocess.DEVNULL)
    raw = out.stdout
    lista = json.loads(raw[raw.index("["):]) if "[" in raw else []
    alvo = os.path.normcase(os.path.abspath(pasta))
    ok = [s for s in lista if s.get("updated", 0) >= desde_ms
          and os.path.normcase(os.path.abspath(s.get("directory", ""))) == alvo]
    return [s["id"] for s in sorted(ok, key=lambda s: s.get("updated", 0))]


def main() -> None:
    if len(sys.argv) > 1 and sys.argv[1] == "--recentes":
        pasta, desde = sys.argv[2], int(sys.argv[3])
        ids = recentes(pasta, desde)
        if not ids:
            print("Aprendiz: nenhuma sessão nova para analisar.")
        for sid in ids:
            print(f"Aprendiz: analisando sessão {sid}...")
            processar(sid, pasta)
        return
    processar(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.getcwd())


def processar(sid: str, pasta: str) -> None:
    try:
        sessao = exportar(sid, pasta)
    except Exception as e:  # noqa: BLE001
        log(f"{sid}: export falhou: {e}")
        return
    if sessao.get("info", {}).get("parentID"):
        return  # subagente: a sessao principal cobre
    texto, n_tools, n_err = resumir(sessao)
    feitos_db = json.loads(FEITOS.read_text(encoding="utf-8")) if FEITOS.exists() else {}
    if feitos_db.get(sid) == n_tools:
        return  # ja analisada neste tamanho
    registrar_acoes(sessao, sid, pasta, feitos_db.get(sid, 0))
    feitos_db[sid] = n_tools
    FEITOS.write_text(json.dumps(feitos_db), encoding="utf-8")
    if n_tools < 2:
        log(f"{sid}: sessao curta ({n_tools} ferramentas), nada a aprender")
        return
    titulo = sessao.get("info", {}).get("title", sid)
    licoes = pedir_licoes(texto, pasta)
    novos = gravar(licoes, f"sessão OpenCode '{titulo}' ({sid})")
    msg = f"{sid}: {n_tools} ferramentas, {n_err} falhas -> {len(novos)} lição(ões): {', '.join(novos) or '-'}"
    log(msg)
    print("Aprendiz: " + msg)


if __name__ == "__main__":
    main()
