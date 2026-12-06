import { useMutation, useQueryClient } from '@tanstack/react-query';
import { iniciarMotor } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.motor;

// Estado do motor auxiliar e a ação que destrava o próximo passo: ligar, ou aplicar chaves novas.
export default function EstadoMotor({ motor, cofre }) {
  const cliente = useQueryClient();
  const ligar = useMutation({
    mutationFn: () => iniciarMotor(),
    onSuccess: (dados) => {
      cliente.setQueryData(['ia', 'motor'], dados);
      cliente.invalidateQueries({ queryKey: ['ia'] });
    },
  });
  if (!motor) return null;
  const tom = { ligado: estilos.ok, erro: estilos.ruim, iniciando: estilos.neutro }[motor.estado] ?? estilos.neutro;
  const podeLigar = cofre === 'destrancado' && ['parado', 'erro', 'sem-chaves', 'cofre-trancado'].includes(motor.estado);
  return (
    <div className={estilos.motor} role="status">
      <div>
        <strong className={tom}>{m.estados[motor.estado]}</strong>
        {motor.detalhe ? <p className={estilos.muted}>{motor.detalhe}</p> : null}
        {motor.estado === 'sem-runtime' ? <code className={estilos.codigo}>{m.comandoInstalar}</code> : null}
        {motor.pendente && motor.estado === 'ligado' ? <p className={estilos.muted}>{m.pendente}</p> : null}
      </div>
      {motor.pendente && motor.estado === 'ligado' ? (
        <Botao carregando={ligar.isPending} onClick={() => ligar.mutate()}>{m.aplicar}</Botao>
      ) : null}
      {podeLigar ? <Botao carregando={ligar.isPending} onClick={() => ligar.mutate()}>{m.ligar}</Botao> : null}
    </div>
  );
}
