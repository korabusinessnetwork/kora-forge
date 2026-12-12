import Botao from '../../shared/Botao/Botao.jsx';
import CampoDeToken from './CampoDeToken.jsx';
import { listarGrupos } from '../../../features/studio/campos.js';
import { mensagens } from '../../../mensagens.js';
import estilos from './PainelTokens.module.css';

const m = mensagens.studio.tokens;

// Organism. Edita os tokens do documento de design. Os campos vêm de `listarCampos()`, derivados
// do schema, então token novo aparece aqui sozinho e nenhum token fica sem editor. Cada campo é
// um `CampoDeToken`, que sabe desenhar o controle certo para o tipo do token.
export default function PainelTokens({ tokens, onTrocar, onRestaurarGrupo, onRestaurarTudo, somenteLeitura = false }) {
  const grupos = listarGrupos(tokens);

  return (
    <section className={estilos.painel} aria-labelledby="titulo-tokens">
      <h2 id="titulo-tokens" className={estilos.tituloPainel}>{m.titulo}</h2>
      <div className={estilos.topo}>
        <Botao variante="secundario" onClick={onRestaurarTudo} desabilitado={somenteLeitura}>{m.padraoKora}</Botao>
        <p className={estilos.micro}>{m.padraoKoraMicro}</p>
      </div>

      {grupos.map((grupo) => (
        <section key={grupo.grupo} className={estilos.grupo} aria-labelledby={`grupo-${grupo.grupo}`}>
          <div className={estilos.cabecalho}>
            <h3 id={`grupo-${grupo.grupo}`} className={estilos.titulo}>{grupo.titulo}</h3>
            <Botao
              variante="fantasma"
              onClick={() => onRestaurarGrupo(grupo.grupo)}
              desabilitado={somenteLeitura}
              aria-label={m.restaurarGrupoRotulo(grupo.titulo)}
            >
              {m.restaurarGrupo}
            </Botao>
          </div>
          <p className={estilos.micro}>{grupo.micro}</p>

          <div className={estilos.campos}>
            {grupo.campos.map((campo) => (
              <CampoDeToken key={campo.caminho} campo={campo} onTrocar={onTrocar} somenteLeitura={somenteLeitura} />
            ))}
          </div>
        </section>
      ))}
    </section>
  );
}
