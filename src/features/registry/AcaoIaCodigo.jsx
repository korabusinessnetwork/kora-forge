import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { abrirIaDeCodigo } from '../../services/projetos.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaProjeto.module.css';

const m = mensagens.projeto.ia;

// IA de código (ADR-013): abre o OpenCode na pasta do projeto, numa janela própria, e leva ao chat
// já filtrado por este projeto. Só aparece com o projeto materializado.
// Mesma linha de "ferramenta" do Studio: ação à esquerda, o que ela faz (ou o resultado) ao lado.
export default function AcaoIaCodigo({ projeto }) {
  const abrir = useMutation({ mutationFn: () => abrirIaDeCodigo(projeto.id) });
  return (
    <div className={estilos.ferramenta}>
      <Botao variante="secundario" carregando={abrir.isPending} onClick={() => abrir.mutate()}>{m.abrir}</Botao>
      <Link to={`/chat?projeto=${encodeURIComponent(projeto.id)}`} className={estilos.linkDiscreto}>{m.conversar}</Link>
      {abrir.isSuccess ? (
        <span className={estilos.sucessoTexto} role="status">
          <Icone nome="ok" tamanho={14} className={estilos.sucessoIcone} />
          {m.aberto}
        </span>
      ) : null}
      {abrir.isError ? (
        <span role="alert" className={estilos.erroTexto}>
          <Icone nome="alerta" tamanho={14} className={estilos.erroIcone} />
          <span>
            {abrir.error?.message}
            {abrir.error?.codigo === 'FORGE_IA_INDISPONIVEL' ? <> <Link to="/ia">{m.irParaIa}</Link></> : null}
          </span>
        </span>
      ) : null}
      {!abrir.isSuccess && !abrir.isError ? <span className={estilos.micro}>{m.micro}</span> : null}
    </div>
  );
}
