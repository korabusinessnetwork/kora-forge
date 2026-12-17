import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import { obterRodadas } from '../../services/autoforge.js';
import Escritorio from './Escritorio.jsx';
import { intervaloAgentes } from './intervaloAgentes.js';
import estilos from './pagina-agentes.module.css';

const m = mensagens.autoforge.escritorio;

export default function PaginaAgentesAutoForge() {
  const navegar = useNavigate();
  const rodadas = useQuery({
    networkMode: 'always',
    queryKey: ['autoforge'],
    queryFn: obterRodadas,
    refetchInterval: (query) => intervaloAgentes(query.state.data),
  });
  const ativa = (rodadas.data?.rodadas ?? []).find((rodada) => rodada.status === 'trabalhando');
  const planejando = (rodadas.data?.lotes ?? []).some((lote) => lote.status === 'gerando');

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-agentes-autoforge">
      <header className={estilos.cabecalho}>
        <div className={estilos.introducao}>
          <h1 id="titulo-agentes-autoforge" className={estilos.titulo}>{m.paginaAgentesTitulo}</h1>
          <p className={estilos.descricao}>{m.paginaAgentesDescricao}</p>
        </div>
        <Botao variante="secundario" onClick={() => navegar('/autoforge')}>
          {m.voltarAutoForge}
        </Botao>
      </header>

      <Escritorio
        rodada={ativa}
        planejando={planejando}
        carregando={rodadas.isPending}
        erro={rodadas.isError}
        expandido
      />
    </section>
  );
}
