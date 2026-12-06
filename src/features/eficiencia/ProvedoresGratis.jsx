import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { obterRelatorioIa } from '../../services/ia.js';
import TabelaProvedores from '../ia/TabelaProvedores.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaEficiencia.module.css';

const m = mensagens.eficienciaGratis;

// APIs grátis do motor de IA (ADR-013), ao lado do gasto do copiloto pago. Some se não há registro.
export default function ProvedoresGratis() {
  const relatorio = useQuery({ queryKey: ['ia', 'relatorio'], queryFn: () => obterRelatorioIa() });
  const provedores = relatorio.data?.porProvedor ?? [];
  if (!provedores.length) return null;
  return (
    <section aria-labelledby="titulo-gratis" className={estilos.cabecalho}>
      <h2 id="titulo-gratis">{m.titulo}</h2>
      <p className={estilos.subtitulo}>{m.texto}</p>
      <TabelaProvedores porProvedor={provedores} />
      <Link to="/ia">{m.detalhes}</Link>
    </section>
  );
}
