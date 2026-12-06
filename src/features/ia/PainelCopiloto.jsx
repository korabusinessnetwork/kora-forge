import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { alterarCopiloto, obterConfigCopiloto } from '../../services/copiloto.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.copiloto;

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
  if (!config.data) return null;
  const ligado = config.data.ligado;
  return (
    <section className={estilos.bloco} aria-labelledby="titulo-copiloto">
      <div className={estilos.linha}>
        <h2 id="titulo-copiloto">{m.titulo}</h2>
        <Botao variante={ligado ? 'secundario' : 'primario'} carregando={alternar.isPending} onClick={() => alternar.mutate(!ligado)}>
          {ligado ? m.desligar : m.ligar}
        </Botao>
      </div>
      <p className={estilos.muted}>{ligado ? m.textoLigado : m.textoDesligado}</p>
    </section>
  );
}
