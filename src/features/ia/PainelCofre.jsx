import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { criarCofre, destrancarCofre, trancarCofre } from '../../services/cofre.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Campo from '../../components/shared/Campo/Campo.jsx';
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
      <div className={estilos.linha}>
        <p className={estilos.muted}>{m.aberto}</p>
        <Botao variante="secundario" carregando={acao.isPending} onClick={() => acao.mutate()}>{m.trancar}</Botao>
      </div>
    );
  }

  const criando = estado === 'ausente';
  return (
    <form
      className={estilos.cofre}
      onSubmit={(e) => {
        e.preventDefault();
        acao.mutate(senha);
      }}
    >
      <p>{criando ? m.textoAusente : m.textoTrancado}</p>
      <Campo
        id="senha-cofre"
        rotulo={m.senha}
        microtexto={criando ? m.microCriar : m.microDestrancar}
        type="password"
        autoComplete={criando ? 'new-password' : 'current-password'}
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        erro={acao.isError ? acao.error?.message : undefined}
      />
      <Botao tipo="submit" carregando={acao.isPending} desabilitado={!senha}>{criando ? m.criar : m.destrancar}</Botao>
    </form>
  );
}
