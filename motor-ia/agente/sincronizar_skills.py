"""
Copia as skills de PROGRAMACAO e os comandos do ciclo do Claude Code para a IA de codigo (OpenCode).
Rode de novo sempre que atualizar uma skill/comando no Claude:

    .venv\\Scripts\\python.exe agente\\sincronizar_skills.py
"""
import re
import shutil
import sys
from pathlib import Path

HOME = Path.home() / ".claude"
AQUI = Path(__file__).parent
DEST_SKILLS = AQUI / "skills"
DEST_CMDS = AQUI / "commands"

# skills de codigo escolhidas (nome -> onde procurar)
SKILLS = [
    "ciclo", "full-automatico", "full-automatico-refino", "fundacao-de-projeto", "oop-refactor",
    "architecture", "code-review", "debug", "deploy-checklist", "documentation",
    "system-design", "tech-debt", "testing-strategy",
]
COMMANDS = ["spec", "build", "review", "aprender", "proximo", "ciclo", "commit"]

VAULT = "{{VAULT}}"  # trocado pelo caminho real (ajustes) quando o painel renderiza os .tpl
sys.path.insert(0, str(AQUI.parent))
import comum  # noqa: E402

# acrescimos aos comandos do ciclo: ligam cada passo ao vault (memoria da IA)
EXTRA = {
    "spec": f"""
## Memória (IA de código)
Antes do reconhecimento do projeto, leia `{VAULT}/Aprendizados/_indice.md` e as lições que tocam
este projeto/tecnologia. Se alguma lição vira critério de aceite, inclua-a no spec citando a nota.
""",
    "build": f"""
## Memória (IA de código)
Antes de tocar em arquivos, releia as lições do `{VAULT}/Aprendizados/_indice.md` ligadas ao que
vai construir. Lição do vault vale como padrão do projeto.
""",
    "review": f"""
## Nota no Obsidian (IA de código)
Só quando a review terminar **aprovada sem ressalvas**, grave `{VAULT}/Reviews/AAAA-MM-DD-<slug>.md`
no mesmo formato das notas que já existem lá (front matter `projeto, tipo: review, rodada, item,
data, commit, status`; título; o problema; tabela de critérios com evidência; o que a review corrigiu
sozinha; o que precisou de decisão). Review parcial não gera nota.
""",
    "aprender": f"""
## Memória de longo prazo no Obsidian (IA de código) — obrigatório
Além dos destinos do projeto acima, **toda lição que passar no filtro de qualidade** também vai para
o vault, para valer em qualquer projeto futuro:

1. Crie `{VAULT}/Aprendizados/AAAA-MM-DD-<slug>.md` no formato definido em REGRAS.md
   (front matter `tipo: aprendizado, projeto, tags, data, origem`; título = regra no imperativo;
   O que aconteceu / Por quê / Na próxima vez).
2. Acrescente a linha no topo da seção do projeto em `{VAULT}/Aprendizados/_indice.md`
   (crie o arquivo se não existir, com um título `# Índice de aprendizados`):
   `- [[AAAA-MM-DD-<slug>]] — <regra em uma frase> (#<tag>)`
3. Se a nova lição contradiz uma antiga, edite a antiga marcando `substituída por [[nova]]` em vez
   de apagar.
""",
    "ciclo": f"""
## Nota da rodada no Obsidian (IA de código)
Ao fechar a rodada (aprovada ou travada), grave `{VAULT}/Ciclos/AAAA-MM-DD-<projeto>-<item>.md` com o
mesmo conteúdo da seção da rodada no ledger `specs/_loop.md` e links `[[...]]` para as notas de
Review, Commit e Aprendizados que a rodada gerou.
""",
}


def find_skill(name: str) -> Path | None:
    for base in [HOME / "skills", HOME / "plugins"]:
        for p in sorted(base.rglob("SKILL.md")):
            if p.parent.name == name and "marketplaces" not in p.parts:
                return p.parent
    return None


def adapt(text: str) -> str:
    text = text.replace("~/.claude/commands/", "comandos desta IA (agente/commands/) — ")
    for v in (str(comum.vault()), str(comum.vault()).replace("/", "\\"), "D:/Vault/kora", "D:\Vault\kora"):
        text = text.replace(v, "{{VAULT}}")
    return text


def main() -> None:
    DEST_SKILLS.mkdir(exist_ok=True)
    DEST_CMDS.mkdir(exist_ok=True)
    for name in SKILLS:
        src = find_skill(name)
        if not src:
            print(f"[!] skill nao encontrada: {name}")
            continue
        dst = DEST_SKILLS / name
        if dst.exists():
            shutil.rmtree(dst)
        shutil.copytree(src, dst, ignore=shutil.ignore_patterns(".git", "__pycache__", "node_modules"))
        # sub-pastas com outros SKILL.md virariam skills extras: renomeia para nao serem descobertas
        for inner in dst.rglob("SKILL.md"):
            if inner.parent != dst:
                inner.rename(inner.with_name("SKILL.ref.md"))
        sk = dst / "SKILL.md"
        (dst / "SKILL.md.tpl").write_text(adapt(sk.read_text(encoding="utf-8")), encoding="utf-8")
        print(f"[ok] skill {name:<24} <- {src}")
    for name in COMMANDS:
        src = HOME / "commands" / f"{name}.md"
        if not src.exists():
            print(f"[!] comando nao encontrado: {name}")
            continue
        txt = adapt(src.read_text(encoding="utf-8"))
        if name in EXTRA:
            txt = txt.rstrip() + "\n" + EXTRA[name]
        (DEST_CMDS / f"{name}.md.tpl").write_text(txt, encoding="utf-8")
        print(f"[ok] comando /{name}")
    print(f"[ok] {comum.renderizar_modelos()} arquivos gerados com os caminhos deste PC")


if __name__ == "__main__":
    main()
