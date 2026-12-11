"""Testes do motor de IA (unittest, sem dependencia extra). Rodados pelo vitest em
server/modules/motorIa/python.test.js quando o runtime Python esta instalado."""
import importlib
import os
import sys
import tempfile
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


if __name__ == "__main__":
    unittest.main()
