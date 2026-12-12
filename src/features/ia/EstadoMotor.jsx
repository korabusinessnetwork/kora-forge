import { useMutation, useQueryClient } from '@tanstack/react-query';
import { iniciarMotor } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.motor;
const e = mensagens.estados;

// Tom e ícone por estado: a forma (ícone) repete o que a cor diz, para quem não lê pela cor.
const TOM = { ligado: 'ok', erro: 'perigo', iniciando: 'acento', 'sem-runtime': 'aviso', 'cofre-trancado': 'aviso', 'sem-chaves': 'aviso' };
const ICONE = { ligado: 'ok', erro: 'alerta', 'sem-runtime': 'alerta', iniciando: 'play' };

// Estado do motor auxiliar e a ação que destrava o próximo passo: ligar, ou aplicar chaves novas.
export default function EstadoMotor({ motor, cofre, carregando = false, erro = null, onTentarDeNovo }) {
  const cliente = useQueryClient();
  const ligar = useMutation({
    mutationFn: () => iniciarMotor(),
    onSuccess: (dados) => {
      cliente.setQueryData(['ia', 'motor'], dados);
      cliente.invalidateQueries({ queryKey: ['ia'] });
    },
  });

  if (erro) {
    return (
      <div role="alert" className={estilos.erro}>
        <Icone nome="alerta" tamanho={16} className={estilos.erroIcone} />
        <p className={estilos.erroTexto}>{erro}</p>
        {onTentarDeNovo ? <Botao variante="secundario" onClick={onTentarDeNovo}>{e.tentarDeNovo}</Botao> : null}
      </div>
    );
  }
  if (!motor) {
    return carregando ? <p role="status" className={estilos.carregando}>{e.carregando}</p> : null;
  }

  const tom = TOM[motor.estado] ?? 'neutro';
  const pendente = motor.pendente && motor.estado === 'ligado';
  const podeLigar = cofre === 'destrancado' && ['parado', 'erro', 'sem-chaves', 'cofre-trancado'].includes(motor.estado);
  return (
    <div className={estilos.motor}>
      <div className={estilos.motorEstado}>
        <span className={`${estilos.iconeEstado} ${estilos[`tom_${tom}`]}`}>
          <Icone nome={ICONE[motor.estado] ?? 'info'} tamanho={16} />
        </span>
        <div className={estilos.motorTexto}>
          <strong role="status" className={estilos.motorNome}>{m.estados[motor.estado]}</strong>
          {motor.detalhe ? <p className={estilos.muted}>{motor.detalhe}</p> : null}
          {pendente ? <p className={estilos.muted}>{m.pendente}</p> : null}
        </div>
      </div>
      {motor.estado === 'sem-runtime' ? <code className={estilos.comando}>{m.comandoInstalar}</code> : null}
      {pendente || podeLigar ? (
        <div className={estilos.acoes}>
          {pendente ? <Botao carregando={ligar.isPending} onClick={() => ligar.mutate()}>{m.aplicar}</Botao> : null}
          {podeLigar ? <Botao carregando={ligar.isPending} onClick={() => ligar.mutate()}>{m.ligar}</Botao> : null}
        </div>
      ) : null}
      {ligar.isError ? <p role="alert" className={estilos.erroCurto}>{ligar.error?.message ?? e.erroGenerico}</p> : null}
    </div>
  );
}
