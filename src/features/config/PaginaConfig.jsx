import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { obterSettings } from '../../services/settings.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import FormularioConfig from './FormularioConfig.jsx';
import PainelBackups from './PainelBackups.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaConfig.module.css';

// Coluna estreita: configuração é formulário, e formulário lê melhor numa medida curta.
// Primeiro o que se edita aqui; depois o atalho para o que mora em outra página (motor de IA).
export default function PaginaConfig() {
  const consulta = useQuery({ queryKey: ['settings'], queryFn: obterSettings });
  return (
    <section className={estilos.pagina} aria-labelledby="titulo-config">
      <h1 id="titulo-config">{mensagens.config.titulo}</h1>

      {consulta.isPending ? <p role="status" className={estilos.carregando}>{mensagens.estados.carregando}</p> : null}

      {consulta.isError ? (
        <div role="alert" className={estilos.erroPainel}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p>{consulta.error?.message ?? mensagens.estados.erroGenerico}</p>
          <Botao variante="secundario" onClick={() => consulta.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
        </div>
      ) : null}

      {consulta.data ? <FormularioConfig inicial={consulta.data} /> : null}

      <PainelBackups />

      <section className={estilos.motor} aria-labelledby="titulo-motor">
        <h2 id="titulo-motor" className={estilos.painelTitulo}>{mensagens.config.motor.titulo}</h2>
        <p className={estilos.motorTexto}>{mensagens.config.motor.micro}</p>
        <Link className={estilos.motorLink} to="/ia">
          <span>{mensagens.config.motor.abrir}</span>
          <Icone nome="seta" tamanho={16} />
        </Link>
      </section>
    </section>
  );
}
