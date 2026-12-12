import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { colarChaves, removerChave, testarChave } from '../../services/ia.js';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Campo from '../../components/shared/Campo/Campo.jsx';
import Selo from '../../components/shared/Selo/Selo.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import { mensagens } from '../../mensagens.js';
import { preencher } from './preencher.js';
import { resumoColagem } from './ColarChaves.jsx';
import estilos from './ia.module.css';

const m = mensagens.ia.provedores;

// Um provedor: link para gerar a chave, dica, chaves cadastradas (só alias e estado) e "Nova chave".
export default function CartaoProvedor({ provedor, abrirNova = false }) {
  const cliente = useQueryClient();
  const [nova, setNova] = useState(abrirNova);
  const [texto, setTexto] = useState('');
  const [testes, setTestes] = useState({});
  const ref = useRef(null);
  useEffect(() => {
    if (abrirNova) {
      setNova(true);
      ref.current?.scrollIntoView?.({ block: 'center' });
    }
  }, [abrirNova]);

  const atualizar = () => cliente.invalidateQueries({ queryKey: ['ia'] });
  const salvar = useMutation({
    mutationFn: () => colarChaves(texto, provedor.id),
    onSuccess: (_, continuar) => {
      setTexto('');
      if (!continuar) setNova(false);
      atualizar();
    },
  });
  const testar = useMutation({
    mutationFn: (id) => testarChave(id),
    onSuccess: (r, id) => {
      setTestes((t) => ({ ...t, [id]: r }));
      atualizar();
    },
  });
  const remover = useMutation({ mutationFn: (id) => removerChave(id), onSuccess: atualizar });
  const dominio = provedor.link.replace(/^https?:\/\//, '').replace(/\/$/, '');

  return (
    <article className={estilos.cartao} ref={ref}>
      <div className={estilos.cartaoTopo}>
        <h3 className={estilos.cartaoTitulo}>{provedor.nome}</h3>
        <span className={estilos.etiqueta}>{provedor.tipo}</span>
      </div>
      <a className={estilos.linkProvedor} href={provedor.link} target="_blank" rel="noopener noreferrer">
        <span>{dominio}</span>
        <Icone nome="externo" tamanho={14} />
      </a>
      {provedor.dica ? <p className={estilos.muted}>{provedor.dica}</p> : null}

      {provedor.chaves.length ? (
        <ul className={estilos.chaves}>
          {provedor.chaves.map((c) => (
            <li key={c.id} className={estilos.chave}>
              <span className={estilos.chaveAlias}>{c.alias}</span>
              <Selo estado={c.status} />
              <span className={estilos.chaveAcoes}>
                <Botao variante="fantasma" aria-label={`${m.testar} ${c.alias}`} carregando={testar.isPending && testar.variables === c.id} onClick={() => testar.mutate(c.id)}>{m.testar}</Botao>
                <Botao
                  variante="destrutivo"
                  aria-label={`${m.remover} ${c.alias}`}
                  onClick={() => {
                    if (window.confirm(preencher(m.confirmarRemover, { alias: c.alias }))) remover.mutate(c.id);
                  }}
                >
                  {m.remover}
                </Botao>
              </span>
              {testes[c.id] ? <span className={`${estilos.resultadoTeste} ${testes[c.id].ok ? estilos.ok : estilos.ruim}`}>{testes[c.id].detalhe}</span> : null}
            </li>
          ))}
        </ul>
      ) : <p className={estilos.semChaves}>{m.nenhuma}</p>}

      {nova ? (
        <div className={estilos.nova}>
          <Campo id={`nova-${provedor.id}`} rotulo={preencher(m.rotuloNova, { nome: provedor.nome })} microtexto={preencher(m.microNova, { formato: provedor.formato })}>
            <textarea id={`nova-${provedor.id}`} aria-describedby={`nova-${provedor.id}-microtexto`} className={estilos.textarea} rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} spellCheck={false} />
          </Campo>
          <div className={estilos.acoes}>
            <Botao desabilitado={!texto.trim()} carregando={salvar.isPending} onClick={() => salvar.mutate(false)}>{m.salvar}</Botao>
            <Botao variante="secundario" desabilitado={!texto.trim()} onClick={() => salvar.mutate(true)}>{m.salvarOutra}</Botao>
            <Botao variante="fantasma" onClick={() => setNova(false)}>{m.cancelar}</Botao>
          </div>
          {salvar.data ? <p className={estilos.ok} role="status">{resumoColagem(salvar.data).join(' ')}</p> : null}
          {salvar.isError ? <p role="alert" className={estilos.erroCurto}>{salvar.error?.message}</p> : null}
        </div>
      ) : (
        <div className={estilos.cartaoPe}>
          <Botao variante="secundario" onClick={() => setNova(true)}>
            <span className={estilos.botaoConteudo}><Icone nome="mais" tamanho={14} />{m.nova}</span>
          </Botao>
        </div>
      )}
    </article>
  );
}
