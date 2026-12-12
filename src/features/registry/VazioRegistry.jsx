import CartaoPreset from '../../components/registry/CartaoPreset/CartaoPreset.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaRegistry.module.css';

// Estado vazio do Registry: nunca tela em branco, os menus são a próxima ação.
// Caixa tracejada (padrão de vazio do design system) que explica o caminho e já oferece cada
// menu como atalho para o "Novo projeto" com o preset escolhido.
export default function VazioRegistry({ presets }) {
  const m = mensagens.registry.vazio;
  return (
    <div className={estilos.vazio}>
      <div className={estilos.vazioTopo}>
        <Icone nome="projetos" tamanho={20} className={estilos.vazioIcone} />
        <h2>{m.titulo}</h2>
        <p className={estilos.texto}>{m.texto}</p>
      </div>
      <div className={estilos.menus}>
        {presets.map((preset) => (
          <CartaoPreset key={preset.id} preset={preset} to={`/novo?preset=${encodeURIComponent(preset.id)}`} />
        ))}
      </div>
    </div>
  );
}
