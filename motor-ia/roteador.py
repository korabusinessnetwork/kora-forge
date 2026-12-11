"""
Roteador automatico do proxy: quando o pedido chega com model="auto", decide a AREA
(frontend, design, backend, dados, revisao, docs ou agente) olhando o PASSO ATUAL da conversa
e troca o modelo pela fila daquela area (ver PLANO.md). Assim a IA muda sozinha de API
conforme o que esta fazendo: editando .css -> fila de frontend; .sql -> dados; traceback ->
revisao; imagem -> design (modelos que enxergam).

Nao gasta cota: e so heuristica local (sem chamar outro modelo).
Cada decisao vai para roteamento.log (para voce ver e ajustar).
"""
from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime
from pathlib import Path

from litellm.integrations.custom_logger import CustomLogger

LOG = Path(__file__).with_name("roteamento.log")

# (regex, peso) por area. Extensoes de arquivo pesam mais que palavras soltas.
SINAIS: dict[str, list[tuple[str, int]]] = {
    "frontend": [
        (r"\.(html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro)\b", 4),
        (r"\b(react|vue|svelte|next\.?js|tailwind|componente|component|tela|p[aá]gina|bot[aã]o|formul[aá]rio|"
         r"frontend|front-end|front end|responsiv|acessibilidad|dom|navegador|browser|useState|props)\b", 2),
    ],
    "design": [
        (r"\b(design|ux|ui/ux|layout|mockup|wireframe|figma|paleta|tipografia|espa[cç]amento|"
         r"hierarquia visual|design system|tokens? de tema|identidade visual|bonit|visual)\b", 3),
    ],
    "backend": [
        (r"\b(api|endpoint|rota|route|servidor|server|backend|back-end|fastapi|flask|django|express|"
         r"nest|middleware|auth|jwt|oauth|webhook|fila|queue|worker|http\.server|rest|graphql)\b", 2),
        (r"\.(py|go|rs|java|kt|cs|rb|php)\b", 2),
        (r"\b(server|api|routes?|controllers?|services?)/", 3),
    ],
    "dados": [
        (r"\.sql\b", 5),
        (r"\b(sql|schema|migration|migrat|tabela|table|coluna|column|[ií]ndice|index|rls|policy|"
         r"supabase|postgres|mysql|sqlite|prisma|query|select\s|insert\s|join)\b", 2),
        (r"\b(migrations?|supabase|db|database)/", 4),
    ],
    "revisao": [
        (r"\b(review|revis[aã]o|revisar|auditar|auditoria|debug|depurar|bug|traceback|stack ?trace|"
         r"exception|n[aã]o funciona|quebrou|falhando|regress[aã]o|seguran[cç]a|vulnerab)\b", 3),
    ],
    "docs": [
        (r"\b(readme|documenta[cç][aã]o|documentar|docs?|changelog|coment[aá]rios?|docstring|guia)\b", 3),
        (r"(readme|changelog)\.md\b", 4),
    ],
}
ERRO_FERRAMENTA = re.compile(r"Traceback \(most recent|Error:|FAILED|AssertionError|exit code [1-9]|"
                             r"SyntaxError|TypeError|ReferenceError|failed with", re.I)


def _texto(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return " ".join(p.get("text", "") for p in content if isinstance(p, dict))
    return ""


def _tem_imagem(content) -> bool:
    return isinstance(content, list) and any(
        isinstance(p, dict) and p.get("type") in ("image_url", "image", "input_image") for p in content)


def classificar(messages: list[dict]) -> tuple[str, dict, str]:
    """Retorna (area, placar, motivo)."""
    if not messages:
        return "agente", {}, "sem mensagens"

    users = [m for m in messages if m.get("role") == "user"]
    ultima_user = users[-1] if users else {}
    if _tem_imagem(ultima_user.get("content")):
        return "design", {"design": 99}, "imagem anexada (precisa de modelo que enxerga)"

    placar = {a: 0 for a in SINAIS}

    def pontuar(texto: str, mult: int) -> None:
        low = texto.lower()
        for area, regras in SINAIS.items():
            for rx, peso in regras:
                placar[area] += len(re.findall(rx, low)) * peso * mult

    # 1) o pedido do usuario (a tarefa) - peso 1
    pontuar(_texto(ultima_user.get("content")), 1)

    # 2) o passo atual: argumentos das ultimas chamadas de ferramenta (arquivos/comandos) - peso 3
    recentes = messages[-6:]
    for m in recentes:
        for tc in m.get("tool_calls") or []:
            fn = tc.get("function", {}) if isinstance(tc, dict) else {}
            args = fn.get("arguments", "")
            try:
                a = json.loads(args) if isinstance(args, str) else args
                args = " ".join(str(v) for k, v in (a or {}).items()
                                if k in ("filePath", "file_path", "path", "command", "pattern", "description"))
            except Exception:
                args = str(args)[:400]
            pontuar(args, 3)

    # 3) a ultima saida de ferramenta deu erro? -> modo debug
    ult_tool = next((m for m in reversed(messages[-3:]) if m.get("role") == "tool"), None)
    if ult_tool and ERRO_FERRAMENTA.search(_texto(ult_tool.get("content"))[:4000]):
        placar["revisao"] += 6

    area, pts = max(placar.items(), key=lambda kv: kv[1])
    if pts < 3:
        return "agente", placar, "sem sinal forte - coordenador geral"
    top = {k: v for k, v in sorted(placar.items(), key=lambda kv: -kv[1]) if v}
    return area, placar, "placar " + ", ".join(f"{k}={v}" for k, v in list(top.items())[:3])


GRANDES_ARQ = Path(__file__).with_name("grandes.json")


def _grandes() -> dict:
    try:
        return json.loads(GRANDES_ARQ.read_text(encoding="utf-8"))
    except Exception:
        return {}


def _tokens(messages: list[dict]) -> int:
    """Estimativa barata de tokens do pedido (~3,5 caracteres por token)."""
    total = 0
    for m in messages:
        total += len(_texto(m.get("content")))
        for tc in m.get("tool_calls") or []:
            total += len(str(tc))
    return int(total / 3.5)


class RoteadorAuto(CustomLogger):
    async def async_pre_call_hook(self, user_api_key_dict, cache, data: dict, call_type):
        modelo = data.get("model")
        msgs = data.get("messages") or []
        motivo = ""
        if modelo == "auto":
            modelo, _, motivo = classificar(msgs)
        # pedido grande demais para provedores de limite pequeno (ex.: Groq gratis) -> fila @grande
        grandes = _grandes()
        tok = None
        if modelo in grandes:
            # conta tambem o tamanho das definicoes de ferramentas (o OpenCode manda muitas)
            tok = _tokens(msgs) + int(len(json.dumps(data.get("tools") or [])) / 3.5)
            if tok > grandes[modelo]:
                modelo = f"{modelo}@grande"
        if data.get("model") == "auto" or modelo.endswith("@grande"):
            try:
                with LOG.open("a", encoding="utf-8") as f:
                    f.write(f"{datetime.now():%Y-%m-%d %H:%M:%S}  {data.get('model')} -> {modelo:<16} "
                            f"| ~{tok or 0} tokens | {motivo}\n")
            except OSError:
                pass
        data["model"] = modelo
        return data

    # ---------------- log de acoes do proxy (logs/proxy.jsonl) ----------------
    async def async_log_success_event(self, kwargs, response_obj, start_time, end_time):
        _registrar(kwargs, "ok")

    async def async_log_failure_event(self, kwargs, response_obj, start_time, end_time):
        _registrar(kwargs, "erro")

    # ---------------- cota diaria esgotada: fora da fila ate a cota voltar ----------------
    async def async_filter_deployments(self, model, healthy_deployments, messages, request_kwargs=None,
                                       parent_otel_span=None):
        agora = time.time()
        ativos = [v for v in BLOQUEIOS.values() if v["ate"] > agora]
        if not ativos:
            return healthy_deployments
        # se TODOS estiverem bloqueados, devolve vazio: o roteador pula direto para a fila reserva
        return [d for d in healthy_deployments if not any(_bloqueia(b, d) for b in ativos)]


LOGS = Path(__file__).with_name("logs")
BLOQ_ARQ = LOGS / "bloqueios.json"


def _carregar_bloqueios() -> dict:
    try:
        b = json.loads(BLOQ_ARQ.read_text(encoding="utf-8"))
        return {k: v for k, v in b.items() if v.get("ate", 0) > time.time()}
    except Exception:
        return {}


def _salvar_bloqueios() -> None:
    try:
        LOGS.mkdir(exist_ok=True)
        vivos = {k: v for k, v in BLOQUEIOS.items() if v["ate"] > time.time()}
        BLOQ_ARQ.write_text(json.dumps(vivos, ensure_ascii=False), encoding="utf-8")
    except Exception as erro:
        logging.warning("Falha ao salvar bloqueios de cota local (%s).", type(erro).__name__)


def _segundos_ate_voltar(msg: str) -> float:
    """Le na mensagem do provedor quando a cota volta. Sem informacao: 1 hora."""
    m = re.search(r"retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?", msg, re.I)
    if m and any(m.groups()):
        h, mi, s = (float(x or 0) for x in m.groups())
        return min(h * 3600 + mi * 60 + s + 60, 24 * 3600)
    m = re.search(r'"?retryDelay"?\s*:\s*"(\d+)s"', msg)
    if m:
        return min(float(m.group(1)) + 60, 24 * 3600)
    m = re.search(r'X-RateLimit-Reset"?\s*:\s*"?(\d{13})', msg)  # OpenRouter: horario do reset em ms
    if m:
        return max(min(int(m.group(1)) / 1000 - time.time() + 60, 24 * 3600), 300)
    return 3600


PREFIXOS_ROTA = ("groq/", "gemini/", "openrouter/", "cerebras/", "mistral/", "openai/", "nvidia_nim/",
                 "sambanova/", "cohere_chat/")


def _sem_prefixo(modelo: str) -> str:
    for p in PREFIXOS_ROTA:
        if modelo.startswith(p):
            return modelo[len(p):]
    return modelo


def _bloqueia(b: dict, dep: dict) -> bool:
    """O bloqueio (chave + modelo) vale para esta rota? Vale em qualquer fila que use o mesmo modelo/chave."""
    if (dep.get("model_info") or {}).get("key") != b.get("chave"):
        return False
    return b["modelo"] == "*" or _sem_prefixo(str((dep.get("litellm_params") or {}).get("model", ""))) == b["modelo"]


BLOQUEIOS: dict = {k: v for k, v in _carregar_bloqueios().items() if "|" in k}  # formato novo: chave|modelo


def _classe_erro(msg: str, codigo: str) -> str:
    m = (msg or "").lower()
    if "per-day" in m or "per day" in m or "daily" in m:
        return "cota-diaria"
    if "413" in codigo or "too large" in m or "reduce your message" in m:
        return "pedido-grande-demais"
    if "429" in codigo or "rate limit" in m or "quota" in m:
        return "limite-por-minuto"
    if "timeout" in m or "timed out" in m:
        return "timeout"
    if "404" in codigo or "not found" in m or "no longer" in m:
        return "modelo-inexistente"
    if "401" in codigo or "403" in codigo or "auth" in m:
        return "chave-invalida"
    if "no deployments available" in m or "cooldown" in m:
        return "fila-esgotada"
    return "outro"


def _registrar(kwargs: dict, status: str) -> None:
    try:
        s = kwargs.get("standard_logging_object") or {}
        err = s.get("error_information") or {}
        msg_inteira = str(err.get("error_message") or s.get("error_str") or "")
        codigo = str(err.get("error_code") or "")
        tipo = _classe_erro(msg_inteira, codigo)  # classifica pela mensagem inteira ("per day" vem no fim)
        msg = msg_inteira[:300]
        info = ((kwargs.get("litellm_params") or {}).get("model_info") or {})
        prov_catalogo = info.get("provider") or s.get("custom_llm_provider")
        reg = {
            "ts": datetime.now().isoformat(timespec="seconds"),
            "trace": s.get("trace_id"),
            "area": s.get("model_group"),
            "provedor": prov_catalogo,
            "modelo": s.get("model"),
            "status": status,
            "seg": round(float(s.get("response_time") or 0), 2),
            "tokens_in": s.get("prompt_tokens"),
            "tokens_out": s.get("completion_tokens"),
        }
        if status == "erro":
            reg.update({"codigo": codigo, "tipo": tipo, "msg": msg})
            if tipo == "cota-diaria" and info.get("key"):
                ate = time.time() + _segundos_ate_voltar(msg_inteira)
                # OpenRouter: o limite diario vale para TODOS os modelos gratis da conta
                conta_toda = prov_catalogo == "openrouter" and "free-models-per-day" in msg_inteira
                modelo = "*" if conta_toda else _sem_prefixo(str(s.get("model") or ""))
                BLOQUEIOS[f"{info['key']}|{modelo}"] = {"ate": ate, "modelo": modelo, "provedor": prov_catalogo,
                                                        "chave": info["key"]}
                _salvar_bloqueios()
                reg["bloqueado_ate"] = datetime.fromtimestamp(ate).isoformat(timespec="minutes")
        LOGS.mkdir(exist_ok=True)
        with (LOGS / "proxy.jsonl").open("a", encoding="utf-8") as f:
            f.write(json.dumps(reg, ensure_ascii=False) + "\n")
    except Exception as erro:
        logging.warning("Falha ao registrar chamada de IA no log local (%s).", type(erro).__name__)


roteador_auto = RoteadorAuto()
