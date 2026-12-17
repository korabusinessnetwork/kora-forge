import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { listarPaginaProjetos } from '../../services/projetos.js';
import { useHealth } from '../../hooks/useHealth.js';
import { listarPresets } from '../../services/presets.js';
import ListaProjetos from '../../components/registry/ListaProjetos/ListaProjetos.jsx';
import Botao from '../../components/shared/Botao/Botao.jsx';
import Icone from '../../components/shared/Icone/Icone.jsx';
import VazioRegistry from './VazioRegistry.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './PaginaRegistry.module.css';

const m = mensagens.registry;

export default function PaginaRegistry() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const busca = params.get('busca') ?? '';
  const [buscaInput, setBuscaInput] = useState(busca);
  const temporizadorBusca = useRef(null);
  const paginaParam = params.get('pagina') ?? '';
  const pagina = /^[1-9]\d{0,5}$/.test(paginaParam) ? Number(paginaParam) : 1;
  const health = useHealth();
  const projetos = useQuery({
    queryKey: ['projetos', 'registry', { status, busca, pagina }],
    queryFn: () => listarPaginaProjetos({ status: status || undefined, busca: busca || undefined, pagina }),
  });
  const presets = useQuery({ queryKey: ['presets'], queryFn: listarPresets });

  useEffect(() => {
    setBuscaInput(busca);
  }, [busca]);

  useEffect(() => {
    if (buscaInput === busca) return undefined;
    const temporizador = setTimeout(() => {
      temporizadorBusca.current = null;
      const novos = new URLSearchParams(params);
      if (buscaInput) novos.set('busca', buscaInput);
      else novos.delete('busca');
      novos.delete('pagina');
      setParams(novos, { replace: true });
    }, 300);
    temporizadorBusca.current = temporizador;
    return () => clearTimeout(temporizador);
  }, [buscaInput, busca, params, setParams]);

  useEffect(() => {
    if (!projetos.data || projetos.data.pagina === pagina) return;
    const novos = new URLSearchParams(params);
    if (projetos.data.pagina === 1) novos.delete('pagina');
    else novos.set('pagina', String(projetos.data.pagina));
    setParams(novos, { replace: true });
  }, [projetos.data, pagina, params, setParams]);

  const definirFiltro = (chave, valor) => {
    const novos = new URLSearchParams(params);
    if (valor) novos.set(chave, valor);
    else novos.delete(chave);
    novos.delete('pagina');
    setParams(novos, { replace: true });
  };

  const definirPagina = (valor) => {
    const novos = new URLSearchParams(params);
    if (valor === 1) novos.delete('pagina');
    else novos.set('pagina', String(valor));
    setParams(novos);
  };

  // Limpar zera também o que foi digitado e ainda está no debounce: sem isso, a busca digitada
  // voltaria 300 ms depois de a pessoa pedir para limpar.
  const limparFiltros = () => {
    clearTimeout(temporizadorBusca.current);
    temporizadorBusca.current = null;
    setBuscaInput('');
    setParams({}, { replace: true });
  };

  const workspaceFalta = Boolean(health.data) && !health.data.workspace.configurado;

  return (
    <section className={estilos.pagina} aria-labelledby="titulo-registry">
      <div className={estilos.cabecalho}>
        <h1 id="titulo-registry">{m.titulo}</h1>
        <Link to="/novo" className={estilos.acaoPrimaria}>
          <Icone nome="mais" tamanho={16} />
          <span>{m.novo}</span>
        </Link>
      </div>

      {workspaceFalta ? (
        <p role="note" className={estilos.aviso}>
          <Icone nome="alerta" tamanho={16} className={estilos.avisoIcone} />
          <span>{m.avisoWorkspace} <Link to="/config">{m.configurar}</Link></span>
        </p>
      ) : null}

      <ListaProjetos
        projetos={projetos.data?.projetos ?? []}
        busca={buscaInput}
        status={status}
        onBuscaChange={setBuscaInput}
        onStatusChange={(valor) => definirFiltro('status', valor)}
        carregando={projetos.isPending}
        erro={projetos.isError ? (projetos.error?.message ?? mensagens.estados.erroGenerico) : null}
        onTentarDeNovo={() => projetos.refetch()}
        onLimparFiltros={limparFiltros}
        vazioInicial={<VazioRegistry presets={presets.data ?? []} />}
      />
      {projetos.data && projetos.data.totalPaginas > 1 ? (
        <nav className={estilos.paginacao} aria-label="Paginação de projetos">
          <Botao variante="secundario" desabilitado={projetos.data.pagina <= 1} onClick={() => definirPagina(projetos.data.pagina - 1)}>Anterior</Botao>
          <span aria-live="polite">Página {projetos.data.pagina} de {projetos.data.totalPaginas} · {projetos.data.total} projetos</span>
          <Botao variante="secundario" desabilitado={projetos.data.pagina >= projetos.data.totalPaginas} onClick={() => definirPagina(projetos.data.pagina + 1)}>Próxima</Botao>
        </nav>
      ) : null}
    </section>
  );
}
