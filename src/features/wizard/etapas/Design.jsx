import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mensagens } from '../../../mensagens.js';
import { TOKENS_PADRAO } from '@shared/schemas/design.js';
import { removerDesign } from '../../../services/design.js';
import estilos from './Design.module.css';

// A etapa só conduz ao Studio: o documento pertence ao seu serviço versionado, não às respostas
// do blueprint. Assim, sair do Studio sem salvar preserva o mesmo padrão que o Forge já gerava.
export default function Design({ projeto, estadoDesign }) {
  const m = mensagens.wizard.passos.design;
  const clienteQuery = useQueryClient();
  const design = estadoDesign?.data ?? null;

  const remover = useMutation({
    mutationFn: () => removerDesign(projeto.id),
    onSuccess: () => {
      clienteQuery.invalidateQueries({ queryKey: ['design', projeto.id] });
    },
  });

  // Extrai tokens do design salvo ou usa o padrão Kora
  const tokens = design?.payload?.tokens ?? TOKENS_PADRAO;

  // Texto que indica se está usando o padrão ou design salvo
  const usaPadraoKora = design === null;

  return (
    <section className={estilos.bloco} aria-label={m.titulo}>
      {/* Preview visual do design */}
      <div className={estilos.preview} style={tokensParaEstilo(tokens)}>
        <div className={estilos.previewCabecalho}>
          <h3 className={estilos.previewTitulo}>{m.preview.titulo}</h3>
          {design !== null && (
            <button
              type="button"
              className={estilos.previewReset}
              disabled={remover.isPending}
              onClick={() => remover.mutate()}
            >
              {m.preview.usarPadrao}
            </button>
          )}
        </div>

        <div className={estilos.previewAmostra}>
          <div className={estilos.previewCores}>
            <span
              className={estilos.previewCor}
              style={{ backgroundColor: tokens.cor.fundo }}
              title={m.preview.corFundo}
            />
            <span
              className={estilos.previewCor}
              style={{ backgroundColor: tokens.cor.superficie }}
              title={m.preview.corSuperficie}
            />
            <span
              className={estilos.previewCor}
              style={{ backgroundColor: tokens.cor.texto }}
              title={m.preview.corTexto}
            />
            <span
              className={estilos.previewCor}
              style={{ backgroundColor: tokens.cor.acento }}
              title={m.preview.corAcento}
            />
          </div>

          <p className={estilos.previewTexto}>{m.preview.textoAmostra}</p>
        </div>

        <p className={estilos.previewInfo}>
          {usaPadraoKora ? m.preview.usandoPadrao : m.preview.versaoSalva(design.versao)}
        </p>
      </div>

      <p className={estilos.texto}>{m.abrirMicro}</p>
      <Link className={estilos.acao} to={`/projetos/${projeto.id}/studio`}>{m.abrir}</Link>

      {estadoDesign?.isPending ? <p role="status" className={estilos.texto}>{m.carregando}</p> : null}
      {estadoDesign?.isError ? <p role="alert" className={estilos.erro}>{m.erro}</p> : null}
      {estadoDesign?.isSuccess && design === null ? <p className={estilos.texto}>{m.padrao}</p> : null}
      {estadoDesign?.isSuccess && design !== null ? <p className={estilos.sucesso}>{m.salvo(design.versao)}</p> : null}

      <p className={estilos.texto}>{m.proximo}</p>
    </section>
  );
}

// Converte tokens para custom properties inline (apenas cores principais para o preview compacto)
function tokensParaEstilo(tokens) {
  return {
    '--preview-cor-fundo': tokens.cor.fundo,
    '--preview-cor-superficie': tokens.cor.superficie,
    '--preview-cor-texto': tokens.cor.texto,
    '--preview-cor-texto-secundario': tokens.cor.textoSecundario,
    '--preview-cor-acento': tokens.cor.acento,
    '--preview-fonte-ui': tokens.fonte.ui,
    '--preview-texto-md': tokens.texto.md,
    '--preview-altura-md': tokens.altura.md,
    '--preview-raio-md': tokens.raio.md,
    '--preview-espaco-3': tokens.espaco[2],
    '--preview-espaco-4': tokens.espaco[3],
    '--preview-sombra-2': tokens.sombra[1],
  };
}
