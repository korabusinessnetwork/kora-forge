"""Testes do motor de IA (unittest, sem dependencia extra). Rodados pelo vitest em
server/modules/motorIa/python.test.js quando o runtime Python esta instalado."""
import importlib
import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))


def recarregar_com(env: dict):
    """Recarrega comum e gerar_config com um ambiente controlado (as chaves vem SO do ambiente)."""
    for k in list(os.environ):
        if k.endswith(("_API_KEY", "_TOKEN")) or k.startswith(("GROQ", "GEMINI", "OPENROUTER", "IA_", "CLOUDFLARE")):
            del os.environ[k]
    os.environ.update(env)
    import comum
    import gerar_config
    importlib.reload(comum)
    importlib.reload(gerar_config)
    return comum, gerar_config


def recarregar_roteador(env: dict = None):
    """Recarrega o roteador com ambiente controlado."""
    if env:
        for k in list(os.environ):
            if k.endswith(("_API_KEY", "_TOKEN")) or k.startswith(("GROQ", "GEMINI", "OPENROUTER", "IA_", "CLOUDFLARE")):
                del os.environ[k]
        os.environ.update(env)
    import roteador
    importlib.reload(roteador)
    return roteador


class TestGerarConfig(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp(prefix="ia-home-")

    def test_sem_chave_nenhuma_devolve_1_e_nao_gera_config(self):
        _, g = recarregar_com({"IA_HOME": self.home})
        self.assertEqual(g.main(), 1)
        self.assertFalse((Path(self.home) / "config.yaml").exists())

    def test_config_referencia_so_o_nome_da_variavel_nunca_o_valor(self):
        _, g = recarregar_com({"IA_HOME": self.home, "GROQ_API_KEY": "gsk_valor_que_nao_pode_ir_para_disco"})
        self.assertEqual(g.main(), 0)
        texto = (Path(self.home) / "config.yaml").read_text(encoding="utf-8")
        self.assertIn("os.environ/GROQ_API_KEY", texto)
        self.assertNotIn("gsk_valor_que_nao_pode_ir_para_disco", texto)
        self.assertTrue((Path(self.home) / "roteador.py").exists(), "roteador precisa ir junto do config")

    def test_fila_respeita_a_ordem_do_plano(self):
        import yaml
        _, g = recarregar_com({"IA_HOME": self.home, "GROQ_API_KEY": "a", "GEMINI_API_KEY": "b"})
        g.main()
        cfg = yaml.safe_load((Path(self.home) / "config.yaml").read_text(encoding="utf-8"))
        frontend = sorted((d for d in cfg["model_list"] if d["model_name"] == "frontend"),
                          key=lambda d: d["litellm_params"]["order"])
        self.assertTrue(frontend[0]["litellm_params"]["model"].startswith("gemini/"), "gemini e o 1o em frontend")

    def test_varias_chaves_do_mesmo_provedor_ficam_na_mesma_posicao(self):
        import yaml
        _, g = recarregar_com({"IA_HOME": self.home, "GROQ_API_KEY": "a", "GROQ_API_KEY_2": "b"})
        g.main()
        cfg = yaml.safe_load((Path(self.home) / "config.yaml").read_text(encoding="utf-8"))
        backend = [d for d in cfg["model_list"] if d["model_name"] == "backend"
                   and d["litellm_params"]["model"] == "groq/openai/gpt-oss-120b"]
        self.assertEqual(len(backend), 2)
        self.assertEqual({d["litellm_params"]["order"] for d in backend}, {1})


class TestComum(unittest.TestCase):
    def test_separar_conta_cloudflare(self):
        comum, _ = recarregar_com({})
        base, token = comum.separar_conta("cloudflare", "0123456789abcdef0123456789abcdef:tok")
        self.assertIn("/accounts/0123456789abcdef0123456789abcdef/", base)
        self.assertEqual(token, "tok")

    def test_renderizar_troca_marcadores_e_nao_copia_python(self):
        home = tempfile.mkdtemp(prefix="ia-home-")
        comum, _ = recarregar_com({"IA_HOME": home, "IA_VAULT": "D:/Vault/teste"})
        self.assertGreater(comum.renderizar_modelos(), 10)
        regras = (Path(home) / "agente" / "REGRAS.md").read_text(encoding="utf-8")
        self.assertNotIn("{{", regras.replace("{{MEMORIA_FORGE}}", ""))
        self.assertIn("{{MEMORIA_FORGE}}", regras)
        self.assertIn("D:/Vault/teste", regras)
        self.assertFalse((Path(home) / "agente" / "aprendiz.py").exists())

    def test_registra_falha_de_ferramenta_sem_saida_ou_argumentos(self):
        home = tempfile.mkdtemp(prefix="ia-home-")
        recarregar_com({"IA_HOME": home})
        import agente.aprendiz as aprendiz
        importlib.reload(aprendiz)
        aprendiz.registrar_acoes({
            "messages": [{"parts": [{
                "type": "tool",
                "tool": "bash",
                "state": {
                    "input": {"command": "echo segredo"},
                    "status": "error",
                    "error": "falha privada",
                    "exitCode": 2,
                    "time": {"start": 1000, "end": 3000},
                },
            }]}],
        }, "sessao-teste", "D:/workspace/projeto", 0)

        linha = (Path(home) / "logs" / "acoes.jsonl").read_text(encoding="utf-8")
        import json
        registro = json.loads(linha)
        self.assertEqual(registro["exitCode"], 2)
        self.assertEqual(registro["erroCodigo"], "FORGE_AGENT_TOOL_FAILED")
        self.assertEqual(registro["resumo"], "A ferramenta terminou com erro.")
        self.assertNotIn("alvo", registro)
        self.assertNotIn("erro", registro)
        self.assertNotIn("segredo", linha)
        self.assertNotIn("falha privada", linha)


class TestRoteador(unittest.TestCase):
    def test_classifica_por_area(self):
        import roteador
        casos = {
            "frontend": [{"role": "user", "content": "crie um componente React com CSS responsivo"}],
            "dados": [{"role": "user", "content": "x"}, {"role": "assistant", "tool_calls": [
                {"function": {"name": "write", "arguments": '{"filePath": "supabase/migrations/1.sql"}'}}]}],
            "revisao": [{"role": "user", "content": "rode"}, {"role": "tool", "content": "FAILED test_x AssertionError"}],
            "design": [{"role": "user", "content": [{"type": "image_url", "image_url": {"url": "data:x"}}]}],
            "agente": [{"role": "user", "content": "oi"}],
        }
        for esperado, msgs in casos.items():
            self.assertEqual(roteador.classificar(msgs)[0], esperado, esperado)


class TestRoteadorErros(unittest.TestCase):
    """Testes para classificacao de erros e comportamento de fallback."""

    def test_classe_erro_cota_diaria(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("You have exceeded your per-day limit", ""), "cota-diaria")
        self.assertEqual(roteador._classe_erro("Daily quota exhausted", ""), "cota-diaria")
        self.assertEqual(roteador._classe_erro("per day limit reached", ""), "cota-diaria")

    def test_classe_erro_pedido_grande_demais(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Request too large", "413"), "pedido-grande-demais")
        self.assertEqual(roteador._classe_erro("reduce your message size", ""), "pedido-grande-demais")
        self.assertEqual(roteador._classe_erro("", "413"), "pedido-grande-demais")

    def test_classe_erro_limite_por_minuto(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Rate limit exceeded", "429"), "limite-por-minuto")
        self.assertEqual(roteador._classe_erro("quota exceeded", ""), "limite-por-minuto")
        self.assertEqual(roteador._classe_erro("", "429"), "limite-por-minuto")

    def test_classe_erro_timeout(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Request timeout", ""), "timeout")
        self.assertEqual(roteador._classe_erro("timed out after 30s", ""), "timeout")

    def test_classe_erro_modelo_inexistente(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Model not found", "404"), "modelo-inexistente")
        self.assertEqual(roteador._classe_erro("no longer available", ""), "modelo-inexistente")
        self.assertEqual(roteador._classe_erro("", "404"), "modelo-inexistente")

    def test_classe_erro_chave_invalida(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Invalid API key", "401"), "chave-invalida")
        self.assertEqual(roteador._classe_erro("authentication failed", "403"), "chave-invalida")
        self.assertEqual(roteador._classe_erro("auth error", ""), "chave-invalida")
        self.assertEqual(roteador._classe_erro("", "401"), "chave-invalida")
        self.assertEqual(roteador._classe_erro("", "403"), "chave-invalida")

    def test_classe_erro_fila_esgotada(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("no deployments available", ""), "fila-esgotada")
        self.assertEqual(roteador._classe_erro("cooldown period active", ""), "fila-esgotada")

    def test_classe_erro_outro(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._classe_erro("Unknown error", "500"), "outro")
        self.assertEqual(roteador._classe_erro("Something went wrong", ""), "outro")


class TestRoteadorRetryDelay(unittest.TestCase):
    """Testes para parsing de retry delay."""

    def test_segundos_ate_voltar_formato_hms(self):
        roteador = recarregar_roteador()
        self.assertAlmostEqual(roteador._segundos_ate_voltar("retry in 1h30m45s"), 5445 + 60, delta=2)
        self.assertAlmostEqual(roteador._segundos_ate_voltar("retry in 2h"), 7200 + 60, delta=2)
        self.assertAlmostEqual(roteador._segundos_ate_voltar("retry in 30m"), 1800 + 60, delta=2)
        self.assertAlmostEqual(roteador._segundos_ate_voltar("retry in 45s"), 45 + 60, delta=2)

    def test_segundos_ate_voltar_retry_delay_json(self):
        roteador = recarregar_roteador()
        self.assertAlmostEqual(roteador._segundos_ate_voltar('"retryDelay": "120s"'), 180, delta=2)

    def test_segundos_ate_voltar_x_ratelimit_reset(self):
        roteador = recarregar_roteador()
        futuro_ms = int((time.time() + 3600) * 1000)
        self.assertAlmostEqual(roteador._segundos_ate_voltar(f'X-RateLimit-Reset: {futuro_ms}'), 3660, delta=5)

    def test_segundos_ate_voltar_sem_informacao(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._segundos_ate_voltar("error desconhecido"), 3600)


class TestRoteadorBloqueios(unittest.TestCase):
    """Testes para bloqueio de cota e filtragem de deployments."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="roteador-bloq-")
        self.bloq_arq = Path(self.temp_dir) / "bloqueios.json"
        self.logs_dir = Path(self.temp_dir) / "logs"
        self.logs_dir.mkdir(exist_ok=True)

    def test_carregar_bloqueios_arquivo_inexistente(self):
        roteador = recarregar_roteador()
        # Mock do caminho do arquivo
        original = roteador.BLOQ_ARQ
        roteador.BLOQ_ARQ = self.bloq_arq
        try:
            bloqueios = roteador._carregar_bloqueios()
            self.assertEqual(bloqueios, {})
        finally:
            roteador.BLOQ_ARQ = original

    def test_carregar_bloqueios_remove_expirados(self):
        roteador = recarregar_roteador()
        original = roteador.BLOQ_ARQ
        roteador.BLOQ_ARQ = self.bloq_arq
        try:
            agora = time.time()
            dados = {
                "chave1|modelo1": {"ate": agora + 3600, "modelo": "modelo1", "provedor": "groq", "chave": "chave1"},
                "chave2|modelo2": {"ate": agora - 100, "modelo": "modelo2", "provedor": "gemini", "chave": "chave2"},  # expirado
            }
            self.bloq_arq.write_text(json.dumps(dados), encoding="utf-8")
            bloqueios = roteador._carregar_bloqueios()
            self.assertIn("chave1|modelo1", bloqueios)
            self.assertNotIn("chave2|modelo2", bloqueios)
        finally:
            roteador.BLOQ_ARQ = original

    def test_salvar_bloqueios_apenas_vivos(self):
        roteador = recarregar_roteador()
        original_bloq = roteador.BLOQ_ARQ
        original_bloqueios = roteador.BLOQUEIOS
        roteador.BLOQ_ARQ = self.bloq_arq
        try:
            agora = time.time()
            roteador.BLOQUEIOS = {
                "chave1|modelo1": {"ate": agora + 3600, "modelo": "modelo1", "provedor": "groq", "chave": "chave1"},
                "chave2|modelo2": {"ate": agora - 100, "modelo": "modelo2", "provedor": "gemini", "chave": "chave2"},
            }
            roteador._salvar_bloqueios()
            salvos = json.loads(self.bloq_arq.read_text(encoding="utf-8"))
            self.assertIn("chave1|modelo1", salvos)
            self.assertNotIn("chave2|modelo2", salvos)
        finally:
            roteador.BLOQ_ARQ = original_bloq
            roteador.BLOQUEIOS = original_bloqueios

    def test_bloqueia_mesma_chave_e_modelo(self):
        roteador = recarregar_roteador()
        b = {"chave": "chave1", "modelo": "llama-3.1-70b", "provedor": "groq"}
        dep = {"model_info": {"key": "chave1"}, "litellm_params": {"model": "groq/llama-3.1-70b"}}
        self.assertTrue(roteador._bloqueia(b, dep))

    def test_bloqueia_chave_diferente_nao_bloqueia(self):
        roteador = recarregar_roteador()
        b = {"chave": "chave1", "modelo": "llama-3.1-70b", "provedor": "groq"}
        dep = {"model_info": {"key": "chave2"}, "litellm_params": {"model": "groq/llama-3.1-70b"}}
        self.assertFalse(roteador._bloqueia(b, dep))

    def test_bloqueia_modelo_diferente_nao_bloqueia(self):
        roteador = recarregar_roteador()
        b = {"chave": "chave1", "modelo": "llama-3.1-70b", "provedor": "groq"}
        dep = {"model_info": {"key": "chave1"}, "litellm_params": {"model": "groq/llama-3.1-8b"}}
        self.assertFalse(roteador._bloqueia(b, dep))

    def test_bloqueia_wildcard_modelo_bloqueia_todos(self):
        roteador = recarregar_roteador()
        b = {"chave": "chave1", "modelo": "*", "provedor": "openrouter"}
        dep1 = {"model_info": {"key": "chave1"}, "litellm_params": {"model": "openrouter/model-a"}}
        dep2 = {"model_info": {"key": "chave1"}, "litellm_params": {"model": "openrouter/model-b"}}
        self.assertTrue(roteador._bloqueia(b, dep1))
        self.assertTrue(roteador._bloqueia(b, dep2))

    def test_sem_prefixo_remove_prefixos_conhecidos(self):
        roteador = recarregar_roteador()
        self.assertEqual(roteador._sem_prefixo("groq/llama-3.1-70b"), "llama-3.1-70b")
        self.assertEqual(roteador._sem_prefixo("gemini/gemini-1.5-pro"), "gemini-1.5-pro")
        self.assertEqual(roteador._sem_prefixo("openrouter/meta-llama/llama-3.1-70b"), "meta-llama/llama-3.1-70b")
        self.assertEqual(roteador._sem_prefixo("modelo-sem-prefixo"), "modelo-sem-prefixo")


class TestRoteadorAutoHook(unittest.TestCase):
    """Testes para async_pre_call_hook (roteamento auto e @grande)."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="roteador-hook-")
        self.grandes_arq = Path(self.temp_dir) / "grandes.json"
        self.log_arq = Path(self.temp_dir) / "roteamento.log"

    def test_pre_call_hook_modelo_auto_classifica_frontend(self):
        roteador = recarregar_roteador()
        original_grandes = roteador.GRANDES_ARQ
        original_log = roteador.LOG
        roteador.GRANDES_ARQ = self.grandes_arq
        roteador.LOG = self.log_arq
        self.grandes_arq.write_text("{}", encoding="utf-8")
        try:
            data = {
                "model": "auto",
                "messages": [{"role": "user", "content": "crie um componente React com CSS"}],
                "tools": [],
            }
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_pre_call_hook({}, None, data, "completion"))
            self.assertTrue(resultado["model"].startswith("frontend"))
        finally:
            roteador.GRANDES_ARQ = original_grandes
            roteador.LOG = original_log

    def test_pre_call_hook_modelo_auto_classifica_dados(self):
        roteador = recarregar_roteador()
        original_grandes = roteador.GRANDES_ARQ
        original_log = roteador.LOG
        roteador.GRANDES_ARQ = self.grandes_arq
        roteador.LOG = self.log_arq
        self.grandes_arq.write_text("{}", encoding="utf-8")
        try:
            data = {
                "model": "auto",
                "messages": [{"role": "user", "content": "x"}, {"role": "assistant", "tool_calls": [
                    {"function": {"name": "write", "arguments": '{"filePath": "supabase/migrations/1.sql"}'}}]}],
                "tools": [],
            }
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_pre_call_hook({}, None, data, "completion"))
            self.assertTrue(resultado["model"].startswith("dados"))
        finally:
            roteador.GRANDES_ARQ = original_grandes
            roteador.LOG = original_log

    def test_pre_call_hook_grande_quando_excede_limite(self):
        roteador = recarregar_roteador()
        original_grandes = roteador.GRANDES_ARQ
        original_log = roteador.LOG
        roteador.GRANDES_ARQ = self.grandes_arq
        roteador.LOG = self.log_arq
        # Simula limite de 1000 tokens para frontend
        self.grandes_arq.write_text('{"frontend": 1000}', encoding="utf-8")
        try:
            # Cria mensagens grandes (muitos tokens) com conteudo de frontend
            conteudo_grande = "crie um componente React com CSS responsivo e " + "x" * 5000
            mensagens_grandes = [{"role": "user", "content": conteudo_grande}]
            data = {
                "model": "auto",
                "messages": mensagens_grandes,
                "tools": [{"type": "function", "function": {"name": "bash", "parameters": {}}}] * 50,  # tools grandes
            }
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_pre_call_hook({}, None, data, "completion"))
            self.assertTrue(resultado["model"].endswith("@grande"), f"Esperava @grande, got {resultado['model']}")
        finally:
            roteador.GRANDES_ARQ = original_grandes
            roteador.LOG = original_log

    def test_pre_call_hook_nao_muda_quando_nao_auto(self):
        roteador = recarregar_roteador()
        original_grandes = roteador.GRANDES_ARQ
        original_log = roteador.LOG
        roteador.GRANDES_ARQ = self.grandes_arq
        roteador.LOG = self.log_arq
        self.grandes_arq.write_text("{}", encoding="utf-8")
        try:
            data = {
                "model": "frontend",
                "messages": [{"role": "user", "content": "teste"}],
                "tools": [],
            }
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_pre_call_hook({}, None, data, "completion"))
            self.assertEqual(resultado["model"], "frontend")
        finally:
            roteador.GRANDES_ARQ = original_grandes
            roteador.LOG = original_log


class TestRoteadorLogRegistrar(unittest.TestCase):
    """Testes para _registrar (log de sucesso e falha)."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="roteador-log-")
        self.logs_dir = Path(self.temp_dir) / "logs"
        self.logs_dir.mkdir(exist_ok=True)

    def test_registrar_sucesso(self):
        roteador = recarregar_roteador()
        original_logs = roteador.LOGS
        roteador.LOGS = self.logs_dir
        try:
            kwargs = {
                "standard_logging_object": {
                    "model_group": "frontend",
                    "model": "gemini/gemini-1.5-pro",
                    "custom_llm_provider": "gemini",
                    "response_time": 1.5,
                    "prompt_tokens": 100,
                    "completion_tokens": 50,
                    "trace_id": "trace-123",
                }
            }
            roteador._registrar(kwargs, "ok")
            linhas = (self.logs_dir / "proxy.jsonl").read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(linhas), 1)
            reg = json.loads(linhas[0])
            self.assertEqual(reg["status"], "ok")
            self.assertEqual(reg["area"], "frontend")
            self.assertEqual(reg["modelo"], "gemini/gemini-1.5-pro")
            self.assertEqual(reg["tokens_in"], 100)
            self.assertEqual(reg["tokens_out"], 50)
        finally:
            roteador.LOGS = original_logs

    def test_registrar_erro_cota_diaria_bloqueia(self):
        roteador = recarregar_roteador()
        original_logs = roteador.LOGS
        original_bloq = roteador.BLOQ_ARQ
        original_bloqueios = roteador.BLOQUEIOS
        roteador.LOGS = self.logs_dir
        roteador.BLOQ_ARQ = self.logs_dir / "bloqueios.json"
        roteador.BLOQUEIOS = {}
        try:
            kwargs = {
                "standard_logging_object": {
                    "error_information": {
                        "error_message": "You have exceeded your free-models-per-day limit",
                        "error_code": "429",
                    },
                    "model_group": "frontend",
                    "model": "openrouter/meta-llama/llama-3.1-70b",
                    "custom_llm_provider": "openrouter",
                    "response_time": 0.5,
                    "trace_id": "trace-456",
                },
                "litellm_params": {
                    "model_info": {"key": "OPENROUTER_API_KEY", "provider": "openrouter"},
                }
            }
            roteador._registrar(kwargs, "erro")
            linhas = (self.logs_dir / "proxy.jsonl").read_text(encoding="utf-8").strip().splitlines()
            self.assertEqual(len(linhas), 1)
            reg = json.loads(linhas[0])
            self.assertEqual(reg["status"], "erro")
            self.assertEqual(reg["tipo"], "cota-diaria")
            self.assertIn("bloqueado_ate", reg)
            # Verifica que o bloqueio foi salvo
            bloqueios = json.loads(roteador.BLOQ_ARQ.read_text(encoding="utf-8"))
            self.assertTrue(len(bloqueios) > 0)
        finally:
            roteador.LOGS = original_logs
            roteador.BLOQ_ARQ = original_bloq
            roteador.BLOQUEIOS = original_bloqueios

    def test_registrar_erro_timeout(self):
        roteador = recarregar_roteador()
        original_logs = roteador.LOGS
        roteador.LOGS = self.logs_dir
        try:
            kwargs = {
                "standard_logging_object": {
                    "error_information": {
                        "error_message": "Request timeout after 90s",
                        "error_code": "timeout",
                    },
                    "model_group": "backend",
                    "model": "groq/llama-3.1-70b",
                    "custom_llm_provider": "groq",
                    "trace_id": "trace-789",
                }
            }
            roteador._registrar(kwargs, "erro")
            linhas = (self.logs_dir / "proxy.jsonl").read_text(encoding="utf-8").strip().splitlines()
            reg = json.loads(linhas[0])
            self.assertEqual(reg["tipo"], "timeout")
        finally:
            roteador.LOGS = original_logs

    def test_registrar_erro_chave_invalida(self):
        roteador = recarregar_roteador()
        original_logs = roteador.LOGS
        roteador.LOGS = self.logs_dir
        try:
            kwargs = {
                "standard_logging_object": {
                    "error_information": {
                        "error_message": "Invalid API key provided",
                        "error_code": "401",
                    },
                    "model_group": "dados",
                    "model": "gemini/gemini-1.5-pro",
                    "custom_llm_provider": "gemini",
                }
            }
            roteador._registrar(kwargs, "erro")
            linhas = (self.logs_dir / "proxy.jsonl").read_text(encoding="utf-8").strip().splitlines()
            reg = json.loads(linhas[0])
            self.assertEqual(reg["tipo"], "chave-invalida")
        finally:
            roteador.LOGS = original_logs


class TestRoteadorFilterDeployments(unittest.TestCase):
    """Testes para async_filter_deployments (filtro de deployments bloqueados)."""

    def setUp(self):
        self.temp_dir = tempfile.mkdtemp(prefix="roteador-filter-")
        self.bloq_arq = Path(self.temp_dir) / "bloqueios.json"
        self.logs_dir = Path(self.temp_dir) / "logs"
        self.logs_dir.mkdir(exist_ok=True)

    def test_filter_deployments_sem_bloqueios(self):
        roteador = recarregar_roteador()
        original_bloq = roteador.BLOQ_ARQ
        roteador.BLOQ_ARQ = self.bloq_arq
        roteador.BLOQUEIOS = {}
        try:
            deployments = [
                {"model_info": {"key": "k1"}, "litellm_params": {"model": "groq/llama-3.1-70b"}},
                {"model_info": {"key": "k2"}, "litellm_params": {"model": "gemini/gemini-1.5-pro"}},
            ]
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_filter_deployments(
                "frontend", deployments, [], None))
            self.assertEqual(len(resultado), 2)
        finally:
            roteador.BLOQ_ARQ = original_bloq

    def test_filter_deployments_remove_bloqueados(self):
        roteador = recarregar_roteador()
        original_bloq = roteador.BLOQ_ARQ
        roteador.BLOQ_ARQ = self.bloq_arq
        agora = time.time()
        roteador.BLOQUEIOS = {
            "k1|llama-3.1-70b": {"ate": agora + 3600, "modelo": "llama-3.1-70b", "provedor": "groq", "chave": "k1"},
        }
        try:
            deployments = [
                {"model_info": {"key": "k1"}, "litellm_params": {"model": "groq/llama-3.1-70b"}},  # bloqueado
                {"model_info": {"key": "k2"}, "litellm_params": {"model": "gemini/gemini-1.5-pro"}},  # livre
            ]
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_filter_deployments(
                "frontend", deployments, [], None))
            self.assertEqual(len(resultado), 1)
            self.assertEqual(resultado[0]["litellm_params"]["model"], "gemini/gemini-1.5-pro")
        finally:
            roteador.BLOQ_ARQ = original_bloq

    def test_filter_deployments_todos_bloqueados_retorna_vazio(self):
        roteador = recarregar_roteador()
        original_bloq = roteador.BLOQ_ARQ
        roteador.BLOQ_ARQ = self.bloq_arq
        agora = time.time()
        roteador.BLOQUEIOS = {
            "k1|llama-3.1-70b": {"ate": agora + 3600, "modelo": "llama-3.1-70b", "provedor": "groq", "chave": "k1"},
            "k2|gemini-1.5-pro": {"ate": agora + 3600, "modelo": "gemini-1.5-pro", "provedor": "gemini", "chave": "k2"},
        }
        try:
            deployments = [
                {"model_info": {"key": "k1"}, "litellm_params": {"model": "groq/llama-3.1-70b"}},
                {"model_info": {"key": "k2"}, "litellm_params": {"model": "gemini/gemini-1.5-pro"}},
            ]
            import asyncio
            resultado = asyncio.run(roteador.roteador_auto.async_filter_deployments(
                "frontend", deployments, [], None))
            self.assertEqual(len(resultado), 0)
        finally:
            roteador.BLOQ_ARQ = original_bloq


if __name__ == "__main__":
    unittest.main()
