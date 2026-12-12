import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colarChaves } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Campo from '../../components/shared/Campo/Campo.jsx';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import estilos from './ia.module.css';

const m = mensagens.ia.colar;

export function resumoColagem(r) {
  const partes = [];
  if (r.adicionadas.length) partes.push(preencher(m.adicionadas, { n: r.adicionadas.length, lista: r.adicionadas.map((a) => `${a.nome} ${a.alias}`).join(', ') }));
  if (r.repetidas) partes.push(preencher(m.repetidas, { n: r.repetidas }));
  if (r.desconhecidas) partes.push(preencher(m.desconhecidas, { n: r.desconhecidas }));
  return partes.length ? partes : [m.nenhuma];
}

// Caixa única: cola uma ou várias chaves de qualquer provedor. O servidor reconhece o formato.
export default function ColarChaves() {
  const cliente = useQueryClient();
  const [texto, setTexto] = useState('');
  const colar = useMutation({
    mutationFn: () => colarChaves(texto, undefined),
    onSuccess: () => {
      setTexto('');
      cliente.invalidateQueries({ queryKey: ['ia'] });
    },
  });
  return (
    <section className={estilos.painel} aria-labelledby="titulo-colar">
      <h2 id="titulo-colar" className={estilos.tituloPainel}>{m.titulo}</h2>
      <Campo id="colar-chaves" rotulo={m.rotulo} microtexto={m.micro} erro={colar.isError ? colar.error?.message : undefined}>
        <textarea
          id="colar-chaves"
          className={estilos.textarea}
          rows={3}
          value={texto}
          onChange={(ev) => setTexto(ev.target.value)}
          spellCheck={false}
          aria-describedby="colar-chaves-microtexto"
        />
      </Campo>
      <div className={estilos.acoes}>
        <Botao carregando={colar.isPending} desabilitado={!texto.trim()} onClick={() => colar.mutate()}>{m.adicionar}</Botao>
      </div>
      {colar.data ? (
        <ul className={estilos.resultado} role="status">
          {resumoColagem(colar.data).map((linha) => <li key={linha}>{linha}</li>)}
        </ul>
      ) : null}
    </section>
  );
}
