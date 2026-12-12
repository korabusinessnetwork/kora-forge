import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { criarCofre, destrancarCofre, trancarCofre } from '../../services/cofre.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './ia.module.css';

const m = mensagens.ia.cofre;

// Criar (primeira vez), destrancar (a cada sessão) ou trancar o cofre. A senha nunca é guardada no browser.
export default function PainelCofre({ estado }) {
  const cliente = useQueryClient();
  const [senha, setSenha] = useState('');
  const acao = useMutation({
    mutationFn: (s) => (estado === 'ausente' ? criarCofre(s) : estado === 'trancado' ? destrancarCofre(s) : trancarCofre()),
    onSuccess: () => {
      setSenha('');
      cliente.invalidateQueries();
    },
  });

  if (estado === 'destrancado') {
    return (
      <div className={estilos.cofreAberto}>
        <p className={estilos.estadoLinha}>
          <span className={`${estilos.iconeEstado} ${estilos.tom_ok}`}><Icone nome="ok" tamanho={16} /></span>
          <span>{m.aberto}</span>
        </p>
        <div className={estilos.acoes}>
          <Botao variante="secundario" carregando={acao.isPending} onClick={() => acao.mutate()}>{m.trancar}</Botao>
        </div>
        {acao.isError ? <p role="alert" className={estilos.erroCurto}>{acao.error?.message}</p> : null}
      </div>
    );
  }

  const criando = estado === 'ausente';
  return (
    <form
      className={estilos.cofre}
      onSubmit={(ev) => {
        ev.preventDefault();
        acao.mutate(senha);
      }}
    >
      <p className={estilos.muted}>{criando ? m.textoAusente : m.textoTrancado}</p>
      <Campo
        id="senha-cofre"
        rotulo={m.senha}
        microtexto={criando ? m.microCriar : m.microDestrancar}
        type="password"
        autoComplete={criando ? 'new-password' : 'current-password'}
        value={senha}
        onChange={(ev) => setSenha(ev.target.value)}
        erro={acao.isError ? acao.error?.message : undefined}
      />
      <div className={estilos.acoes}>
        <Botao tipo="submit" carregando={acao.isPending} desabilitado={!senha}>{criando ? m.criar : m.destrancar}</Botao>
      </div>
    </form>
  );
}
