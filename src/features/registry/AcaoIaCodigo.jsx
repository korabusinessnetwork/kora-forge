import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { abrirIaDeCodigo } from '../../services/projetos.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaProjeto.module.css';

const m = mensagens.projeto.ia;

// IA de código (ADR-013): abre o OpenCode na pasta do projeto, numa janela própria, e leva ao chat
// já filtrado por este projeto. Só aparece com o projeto materializado.
export default function AcaoIaCodigo({ projeto }) {
  const abrir = useMutation({ mutationFn: () => abrirIaDeCodigo(projeto.id) });
  return (
    <div className={estilos.progresso}>
      <Botao variante="secundario" carregando={abrir.isPending} onClick={() => abrir.mutate()}>{m.abrir}</Botao>
      <Link to={`/chat?projeto=${encodeURIComponent(projeto.id)}`}>{m.conversar}</Link>
      {abrir.isSuccess ? <span className={estilos.estado} role="status">{m.aberto}</span> : null}
      {abrir.isError ? (
        <span role="alert" className={estilos.erroTexto}>
          {abrir.error?.message}
          {abrir.error?.codigo === 'FORGE_IA_INDISPONIVEL' ? <> <Link to="/ia">{m.irParaIa}</Link></> : null}
        </span>
      ) : null}
      {!abrir.isSuccess && !abrir.isError ? <span className={estilos.estado}>{m.micro}</span> : null}
    </div>
  );
}
