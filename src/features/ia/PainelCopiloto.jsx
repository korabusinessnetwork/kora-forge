import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alterarCopiloto, obterConfigCopiloto } from '../../services/copiloto.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.copiloto;
const e = mensagens.estados;

// Liga o copiloto do wizard usando a IA grátis. Desligado, todo fluxo segue com o caminho padrão.
export default function PainelCopiloto() {
  const cliente = useQueryClient();
  const config = useQuery({ queryKey: ['copiloto', 'config'], queryFn: () => obterConfigCopiloto() });
  const alternar = useMutation({
    mutationFn: (ligado) => alterarCopiloto(ligado),
    onSuccess: (dados) => {
      cliente.setQueryData(['copiloto', 'config'], dados);
      cliente.invalidateQueries({ queryKey: ['health'] });
    },
  });
  const ligado = Boolean(config.data?.ligado);
  return (
    <section className={estilos.painel} aria-labelledby="titulo-copiloto">
      <h2 id="titulo-copiloto" className={estilos.tituloPainel}>{m.titulo}</h2>
      {config.isPending ? <p role="status" className={estilos.carregando}>{e.carregando}</p> : null}
      {config.isError ? (
        <div role="alert" className={estilos.erro}>
          <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
          <p className={estilos.erroTexto}>{config.error?.message ?? e.erroGenerico}</p>
          <Botao variante="secundario" onClick={() => config.refetch()}>{e.tentarDeNovo}</Botao>
        </div>
      ) : null}
      {config.data ? (
        <>
          <p className={estilos.estadoLinha}>
            <span className={`${estilos.iconeEstado} ${ligado ? estilos.tom_ok : estilos.tom_neutro}`}>
              <Icone nome={ligado ? 'ok' : 'ia'} tamanho={16} />
            </span>
            <span className={estilos.muted}>{ligado ? m.textoLigado : m.textoDesligado}</span>
          </p>
          <div className={estilos.acoes}>
            <Botao variante={ligado ? 'secundario' : 'primario'} carregando={alternar.isPending} onClick={() => alternar.mutate(!ligado)}>
              {ligado ? m.desligar : m.ligar}
            </Botao>
          </div>
          {alternar.isError ? <p role="alert" className={estilos.erroCurto}>{alternar.error?.message ?? e.erroGenerico}</p> : null}
        </>
      ) : null}
    </section>
  );
}
