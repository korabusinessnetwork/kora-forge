import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { obterHealth } from '../../services/health.js';
import { obterMotor, obterProvedores, obterRanking } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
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
const e = mensagens.estados;

// Página IA (ADR-013): cofre, motor, colar chaves, ranking de prioridade e um cartão por provedor.
// Seções não são cartões: o cartão fica só na folha (painel, provedor), nunca um dentro do outro.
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
      <header className={estilos.cabecalho}>
        <h1 id="titulo-ia" className={estilos.titulo}>{m.titulo}</h1>
        <p className={estilos.subtitulo}>{m.subtitulo}</p>
      </header>

      {health.isPending ? (
        <div className={estilos.grade} aria-hidden="true">
          <div className={`${estilos.painel} ${estilos.esqueleto}`} />
          <div className={`${estilos.painel} ${estilos.esqueleto}`} />
        </div>
      ) : null}
      {health.isPending ? <p role="status" className="so-leitor">{e.carregando}</p> : null}
      {health.isError ? (
        <div role="alert" className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p className={estilos.erroTexto}>{health.error?.message ?? e.erroGenerico}</p>
          <Botao variante="secundario" onClick={() => health.refetch()}>{e.tentarDeNovo}</Botao>
        </div>
      ) : null}

      {cofre ? (
        <div className={estilos.grade}>
          <section className={estilos.painel} aria-labelledby="titulo-cofre">
            <h2 id="titulo-cofre" className={estilos.tituloPainel}>{m.cofre.titulo}</h2>
            <PainelCofre estado={cofre} />
          </section>
          <section className={estilos.painel} aria-labelledby="titulo-motor">
            <h2 id="titulo-motor" className={estilos.tituloPainel}>{m.motor.titulo}</h2>
            <EstadoMotor
              motor={motor.data}
              cofre={cofre}
              carregando={motor.isPending}
              erro={motor.isError && !motor.data ? motor.error?.message ?? e.erroGenerico : null}
              onTentarDeNovo={() => motor.refetch()}
            />
          </section>
        </div>
      ) : null}

      {aberto ? (
        <>
          <div className={estilos.grade}>
            <PainelCopiloto />
            <ColarChaves />
          </div>
          <RankingChaves
            ranking={ranking.data}
            carregando={ranking.isPending}
            erro={ranking.isError ? ranking.error?.message ?? e.erroGenerico : null}
            onTentarDeNovo={() => ranking.refetch()}
            onCadastrar={setCadastrar}
          />
          <section className={estilos.secao} aria-labelledby="titulo-provedores">
            <h2 id="titulo-provedores" className={estilos.tituloSecao}>{m.provedores.titulo}</h2>
            {provedores.isPending ? (
              <>
                <p role="status" className="so-leitor">{e.carregando}</p>
                <div className={estilos.cartoes} aria-hidden="true">
                  <div className={`${estilos.cartao} ${estilos.esqueleto}`} />
                  <div className={`${estilos.cartao} ${estilos.esqueleto}`} />
                  <div className={`${estilos.cartao} ${estilos.esqueleto}`} />
                </div>
              </>
            ) : null}
            {provedores.isError ? (
              <div role="alert" className={estilos.erro}>
                <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
                <p className={estilos.erroTexto}>{provedores.error?.message ?? e.erroGenerico}</p>
                <Botao variante="secundario" onClick={() => provedores.refetch()}>{e.tentarDeNovo}</Botao>
              </div>
            ) : null}
            {provedores.data?.length ? (
              <div className={estilos.cartoes}>
                {provedores.data.map((p) => <CartaoProvedor key={p.id} provedor={p} abrirNova={cadastrar === p.id} />)}
              </div>
            ) : null}
          </section>
          <RelatorioIa />
        </>
      ) : null}
    </section>
  );
}
