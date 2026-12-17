# ADR-017, ciclo contínuo do AutoForge atrás de ambiente isolado

**Status**: Proposto (execução bloqueada até os controles serem comprovados)  
**Data**: 2026-12-16  
**Decisores**: Matheus Bonato  
**Relaciona**: ADR-014 (AutoForge), ADR-016 (lotes), spec [`autoforge-loop-continuo.md`](../../specs/autoforge-loop-continuo.md)

---

## Contexto

O ciclo contínuo executa ideias em sequência até o dono parar. Uma worktree, um diretório de trabalho
e instruções ao agente não são fronteira de segurança: o agente e o código gerado precisam rodar
isolados do checkout, do cofre e dos arquivos pessoais.

## Decisão

1. **Ambiente**: VM Hyper-V efêmera por ciclo (Linux, sem adaptador de rede, sem disco compartilhado
   gravável), um vCPU, memória estática e disco virtual de tamanho fixo. O Windows Sandbox fica para
   os portões específicos de Windows. O escalonador root do Windows cliente não suporta teto de CPU
   por VM; por decisão do dono (2026-12-16) o limite de CPU vale dentro da VM (um vCPU e tempo
   máximo por tentativa) e o custo de virtualização no host é risco aceito.
2. **Motor**: o ciclo é um laço determinístico com portas injetadas
   (`server/modules/autoforge/ciclo/motor.js`). Nenhum comportamento essencial depende de IA. Três
   tentativas por ideia, cota gratuita não gasta tentativa, parada marca a tentativa como
   interrompida, reinício nunca retoma.
3. **Canal**: protocolo próprio (`canal.js`), independente do transporte. Quadros com tamanho,
   sequência estrita e HMAC-SHA256 por direção e por ciclo; operações em lista fechada com schema
   Zod; qualquer violação encerra o canal. A chave de 256 bits é gerada por ciclo e entregue ao
   convidado fora do canal. Nome de pipe, SID e PID não autenticam ninguém.
4. **IA**: o convidado só envia mensagens. Provedor, modelo, rota, limite de tokens e chave são do
   host (`interfaceIa.js`): só provedor `tipo: "grátis"`, um único modelo por pedido (sem lista de
   fallback), 429 ou 402 encerram o uso do ciclo, e só o texto da resposta é devolvido.
5. **Importação**: a saída do convidado é dado hostil. `importacao.js` valida caminhos, modos,
   tamanhos e colisões antes de qualquer objeto Git ser criado; nada gerado executa no host.
6. **Merge**: sucessos acumulam numa branch isolada. O merge na `main` é sempre manual.
7. **Portão de início**: `controles.js` lista os controles obrigatórios. Sem um ambiente que
   comprove todos, o início é recusado com `FORGE_CICLO_INDISPONIVEL` e a API informa o que falta.

## Consequências

- Implementado e testado com ambiente falso: motor, persistência, validação de importação, canal,
  interface de IA gratuita, verificação de controles, histórico e tela.
- **Não implementado nem comprovado**: o ambiente Hyper-V real, a entrega da chave ao convidado, o
  transporte (a porta serial exige elevação), o auxiliar elevado, a parada da árvore de processos, a
  recuperação integrada, o runtime e os portões do projeto dentro da VM, a importação em repositório
  Git existente e a conta gratuita real. O OpenCode pode exigir campos que a interface de IA recusa
  hoje (ferramentas, streaming); a compatibilidade não foi provada.
- Enquanto esses itens não forem comprovados, nenhum controle é marcado como atendido.
- O motor saneia o que vem do ambiente antes de gravar: código só no formato `FORGE_[A-Z0-9_]`
  (senão `FORGE_INTERNAL`), etapa em lista fechada (senão `desconhecida`) e `logRef` relativo, curto
  e sem travessia. A interface de IA confere o modelo contra uma allowlist versionada de modelos
  gratuitos por provedor (`perfilGratuito.js`); provedor sem regra é recusado.

### Requisitos do adaptador futuro (pendentes, nenhum comprovado)

O adaptador que ligar o motor a um ambiente real precisa cumprir, antes de qualquer controle ser
registrado como atendido:

- **(a) Tamanho real na importação.** `importacao.js` valida só o tamanho **declarado** em cada
  entrada. O adaptador deve medir no host o tamanho real de cada objeto importado e recusar a entrada
  se os bytes lidos forem diferentes do declarado (`bytes === conteúdo.length`), antes de criar o
  objeto Git.
- **(b) Chave ou sessão nova por tentativa.** O canal não tem nonce por conexão: a sequência recomeça
  em 1 a cada canal criado, então dois canais com a mesma chave e a mesma sessão aceitariam os quadros
  um do outro. O adaptador deve gerar chave nova (`gerarChaveCanal`) ou sessão nova a cada tentativa
  e nunca reutilizar o par chave+sessão entre canais.
- **(c) Motivo e limpeza separados.** Resolvido no motor em 2026-12-17 (migration
  `20261217_autoforge_ciclo_limpeza`): o motivo da parada fica em `motivo_codigo` e a falha de
  limpeza em `limpeza_codigo`. Enquanto a limpeza estiver pendente o ciclo continua ocupando o
  sistema, o início é recusado com `FORGE_CICLO_LIMPEZA_PENDENTE` e `repetirLimpeza()` tenta de
  novo. Falta ao adaptador futuro expor essa nova tentativa ao dono; isso não comprova nenhum
  controle.

## Alternativas consideradas

- Windows Sandbox para o ciclo inteiro: sem limite de CPU nem de disco documentados.
- Contêineres Windows com Hyper-V: recurso desabilitado, licença do Docker Desktop não verificada.
- QEMU em modo TCG: a política do QEMU não oferece garantia de isolamento do convidado.
- Job Object sobre `vmwp.exe`: não limitou o convidado na prova.
