import { Link } from 'react-router-dom';
import { mensagens } from '../../../mensagens.js';
import estilos from './Design.module.css';

// A etapa só conduz ao Studio: o documento pertence ao seu serviço versionado, não às respostas
// do blueprint. Assim, sair do Studio sem salvar preserva o mesmo padrão que o Forge já gerava.
export default function Design({ projeto, estadoDesign }) {
  const m = mensagens.wizard.passos.design;
  const design = estadoDesign?.data ?? null;

  return (
    <section className={estilos.bloco} aria-label={m.titulo}>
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
