import { useState, useEffect } from 'react';
import Botao from '../Botao/Botao.jsx';
import { mensagens } from '../../../mensagens.js';
import estilos from './ListaDeTextos.module.css';

// Atom. Lista editável de strings (personas, não-objetivos, stack, compliance).
// Microtexto é obrigatório, como em `Campo`: o usuário precisa saber o que aquilo afeta.
// Usa IDs estáveis internamente para evitar bug de chave ao remover do meio (key={indice}).
export default function ListaDeTextos({ id, rotulo, microtexto, itens = [], onChange, placeholder, vazio }) {
  if (!microtexto) throw new Error(`ListaDeTextos "${id}" exige microtexto: diga o que a lista afeta no resultado.`);
  const m = mensagens.lista;
  const [novo, setNovo] = useState('');

  // Estado interno com IDs estáveis: { id, value }[]
  const [itensInternos, setItensInternos] = useState(() =>
    itens.map((value) => ({ id: crypto.randomUUID(), value }))
  );

  // Reconcilia quando props.itens muda (ex.: pai resetou), preservando IDs de valores que já existiam
  useEffect(() => {
    setItensInternos((atual) => {
      const mapa = new Map(atual.map((item) => [item.value, item.id]));
      return itens.map((value) => ({
        id: mapa.get(value) ?? crypto.randomUUID(),
        value,
      }));
    });
  }, [itens]);

  // Converte estado interno para string[] e notifica o pai
  const notificarPai = (lista) => onChange(lista.map((item) => item.value));

  const adicionar = () => {
    const texto = novo.trim();
    if (!texto) return;
    const proximo = [...itensInternos, { id: crypto.randomUUID(), value: texto }];
    setItensInternos(proximo);
    notificarPai(proximo);
    setNovo('');
  };

  const remover = (id) => {
    setItensInternos((atual) => {
      const proximo = atual.filter((item) => item.id !== id);
      notificarPai(proximo);
      return proximo;
    });
  };

  const alterar = (id, valor) => {
    setItensInternos((atual) => {
      const proximo = atual.map((item) => (item.id === id ? { ...item, value: valor } : item));
      notificarPai(proximo);
      return proximo;
    });
  };

  return (
    <fieldset className={estilos.grupo}>
      <legend className={estilos.rotulo}>{rotulo}</legend>
      <p id={`${id}-microtexto`} className={estilos.micro}>{microtexto}</p>

      {itensInternos.length === 0 ? <p className={estilos.vazio}>{vazio ?? m.vazio}</p> : (
        <ul className={estilos.itens}>
          {itensInternos.map((item, indice) => (
            <li key={item.id} className={estilos.item}>
              <input
                className={estilos.entrada}
                aria-label={`${rotulo} ${indice + 1}`}
                value={item.value}
                onChange={(evento) => alterar(item.id, evento.target.value)}
              />
              <Botao variante="fantasma" onClick={() => remover(item.id)} aria-label={`${m.remover} ${item.value || indice + 1}`}>{m.remover}</Botao>
            </li>
          ))}
        </ul>
      )}

      <div className={estilos.adicionar}>
        <input
          id={id}
          className={estilos.entrada}
          aria-describedby={`${id}-microtexto`}
          aria-label={m.novoItem(rotulo)}
          placeholder={placeholder}
          value={novo}
          onChange={(evento) => setNovo(evento.target.value)}
          onKeyDown={(evento) => {
            if (evento.key === 'Enter') {
              evento.preventDefault();
              adicionar();
            }
          }}
        />
        <Botao variante="secundario" onClick={adicionar} desabilitado={novo.trim() === ''}>{m.adicionar}</Botao>
      </div>
    </fieldset>
  );
}