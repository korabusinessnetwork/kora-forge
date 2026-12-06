import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { obterHealth } from '../../services/health.js';
import { obterMotor, obterProvedores, obterRanking } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import EstadoMotor from './EstadoMotor.jsx';
import PainelCofre from './PainelCofre.jsx';
import ColarChaves from './ColarChaves.jsx';
import RankingChaves from './RankingChaves.jsx';
import CartaoProvedor from './CartaoProvedor.jsx';
import PainelCopiloto from './PainelCopiloto.jsx';
import RelatorioIa from './RelatorioIa.jsx';
import estilos from './ia.module.css';

const m = mensagens.ia;

// Página IA (ADR-013): cofre, motor, colar chaves, ranking de prioridade e um cartão por provedor.
export default function PaginaIa() {
  const [cadastrar, setCadastrar] = useState(null);
  const health = useQuery({ queryKey: ['health'], queryFn: obterHealth });
  const cofre = health.data?.cofre;
  const aberto = cofre === 'destrancado';
  const motor = useQuery({ queryKey: ['ia', 'motor'], queryFn: obterMotor, refetchInterval: 5000 });
  const provedores = useQuery({ queryKey: ['ia', 'provedores'], queryFn: obterProvedores, enabled: aberto });
  const ranking = useQuery({ queryKey: ['ia', 'ranking'], queryFn: obterRanking, enabled: aberto });

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-ia">
      <div className={estilos.cabecalho}>
        <h1 id="titulo-ia">{m.titulo}</h1>
        <p className={estilos.muted}>{m.subtitulo}</p>
      </div>

      {health.isPending ? <p role="status" className={estilos.muted}>{mensagens.estados.carregando}</p> : null}
      {health.isError ? (
        <div role="alert" className={estilos.erro}>
          <p>{health.error?.message ?? mensagens.estados.erroGenerico}</p>
          <Botao variante="secundario" onClick={() => health.refetch()}>{mensagens.estados.tentarDeNovo}</Botao>
        </div>
      ) : null}

      {cofre ? (
        <section className={estilos.bloco} aria-labelledby="titulo-cofre">
          <h2 id="titulo-cofre">{m.cofre.titulo}</h2>
          <PainelCofre estado={cofre} />
          <EstadoMotor motor={motor.data} cofre={cofre} />
        </section>
      ) : null}

      {aberto ? (
        <>
          <PainelCopiloto />
          <ColarChaves />
          <RankingChaves ranking={ranking.data} onCadastrar={setCadastrar} />
          <section className={estilos.bloco} aria-labelledby="titulo-provedores">
            <h2 id="titulo-provedores">{m.provedores.titulo}</h2>
            {provedores.isPending ? <p role="status" className={estilos.muted}>{mensagens.estados.carregando}</p> : null}
            <div className={estilos.cartoes}>
              {(provedores.data ?? []).map((p) => <CartaoProvedor key={p.id} provedor={p} abrirNova={cadastrar === p.id} />)}
            </div>
          </section>
          <RelatorioIa />
        </>
      ) : null}
    </section>
  );
}
