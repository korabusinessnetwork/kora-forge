{
  "$schema": "https://opencode.ai/config.json",
  "model": "iagratis/auto",
  "small_model": "iagratis/rapido",
  "default_agent": "dev",
  "instructions": [
    "{{IA_HOME}}/agente/REGRAS.md",
    "CLAUDE.md",
    "AGENTS.md"
  ],
  "provider": {
    "iagratis": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "IA Gratis (LiteLLM)",
      "options": {
        "baseURL": "http://localhost:4000/v1",
        "apiKey": "{env:LITELLM_MASTER_KEY}"
      },
      "models": {
        "auto": {
          "name": "Automatico (proxy escolhe a melhor API por passo)",
          "tool_call": true,
          "attachment": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "agente": {
          "name": "Agente (rodizio gratis, com ferramentas)",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "inteligente": {
          "name": "Inteligente",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "codigo": {
          "name": "Codigo",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "rapido": {
          "name": "Rapido",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 8000
          }
        },
        "visao": {
          "name": "Visao (imagens)",
          "tool_call": true,
          "attachment": true,
          "limit": {
            "context": 128000,
            "output": 8000
          }
        },
        "frontend": {
          "name": "Front-end",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "design": {
          "name": "Design/UX",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          },
          "attachment": true
        },
        "backend": {
          "name": "Back-end",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "dados": {
          "name": "Dados/SQL",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "revisao": {
          "name": "Revisao/Debug",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        },
        "docs": {
          "name": "Documentacao",
          "tool_call": true,
          "limit": {
            "context": 128000,
            "output": 16000
          }
        }
      }
    }
  },
  "permission": {
    "edit": "allow",
    "webfetch": "allow",
    "external_directory": "allow",
    "bash": {
      "*": "allow",
      "git push *": "ask",
      "git push": "ask",
      "git reset --hard*": "ask",
      "rm -rf *": "ask",
      "Remove-Item * -Recurse*": "ask"
    }
  }
}