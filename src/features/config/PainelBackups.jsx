import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Botao from '../../components/shared/Botao/Botao.jsx';
import { listarBackups, criarBackup, prepararRestauracao, confirmarRestauracao, exportarEventos } from '../../services/backups.js';
import estilos from './PainelBackups.module.css';

export default function PainelBackups() {
  const cliente = useQueryClient();
  const [plano, setPlano] = useState(null);
  const [acao, setAcao] = useState(null);
  const [aviso, setAviso] = useState('');
  const consulta = useQuery({ queryKey: ['backups'], queryFn: listarBackups });
  const operacao = useMutation({
    mutationFn: async ({ tipo, nome, id }) => {
      if (tipo === 'criar') return criarBackup();
      if (tipo === 'preparar') return prepararRestauracao(nome);
      if (tipo === 'confirmar') return confirmarRestauracao(id);
      return exportarEventos();
    },
    onSuccess: (resultado, variaveis) => {
      if (variaveis.tipo === 'preparar') {
        setPlano(resultado);
        setAviso('');
      } else {
        setPlano(null);
        setAcao(null);
        if (variaveis.tipo === 'confirmar') setAviso(resultado.reinicioAutomatico ? 'Restauração pendente. O Forge será reiniciado.' : 'Restauração pendente. Feche e inicie o Forge para aplicá-la.');
        else if (variaveis.tipo === 'exportar') {
          const url = URL.createObjectURL(resultado.conteudo);
          const link = document.createElement('a');
          link.href = url;
          link.download = resultado.arquivo;
          document.body.append(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          setAviso(`Download iniciado: ${resultado.arquivo}.`);
        } else setAviso('Backup criado.');
        void cliente.invalidateQueries({ queryKey: ['backups'] });
      }
    },
  });
  const executar = (dados) => { setAviso(''); operacao.mutate(dados); };
  const ocupado = operacao.isPending;
  return (
    <section className={estilos.painel} aria-labelledby="titulo-backups">
      <h2 id="titulo-backups">Backups e histórico</h2>
      <p>O backup inclui o banco local, inclusive as entradas cifradas do cofre. A memória Obsidian fica fora dele.</p>
      {consulta.isPending && <p role="status">Carregando backups…</p>}
      {consulta.isError && <div role="alert"><p>{consulta.error.message}</p><Botao variante="secundario" onClick={() => consulta.refetch()}>Tentar novamente</Botao></div>}
      {operacao.isError && <p role="alert">{operacao.error.message}</p>}
      {aviso && <p role="status">{aviso}</p>}
      {consulta.data?.pendente && <p role="status">Há uma restauração pendente para o próximo início.</p>}
      {consulta.data && !consulta.data.backups.length && <p>Nenhum backup disponível.</p>}
      <div className={estilos.acoes}>
        <Botao variante="secundario" desabilitado={ocupado} onClick={() => setAcao('criar')}>Criar backup</Botao>
        <Botao variante="secundario" desabilitado={ocupado} onClick={() => setAcao('exportar')}>Exportar eventos</Botao>
      </div>
      {acao && <div className={estilos.confirmacao}>
        <p>{acao === 'criar' ? 'Criar uma cópia do banco agora?' : 'Exportar os metadados saneados do histórico?'}</p>
        <Botao desabilitado={ocupado} onClick={() => executar({ tipo: acao })}>Confirmar</Botao>
        <Botao variante="fantasma" desabilitado={ocupado} onClick={() => setAcao(null)}>Cancelar</Botao>
      </div>}
      {consulta.data?.backups.length > 0 && <ul className={estilos.lista}>
        {consulta.data.backups.map((backup) => <li key={backup.nome}>
          <span>{backup.tipo === 'manual' ? 'Manual' : 'Automático'}: {backup.nome}</span>
          <Botao variante="secundario" desabilitado={ocupado || consulta.data.pendente} onClick={() => executar({ tipo: 'preparar', nome: backup.nome })}>Preparar restauração</Botao>
        </li>)}
      </ul>}
      {plano && <div className={estilos.confirmacao}>
        <p>Restaurar {plano.nome}? O banco atual será substituído no próximo início, incluindo as entradas cifradas do cofre. A memória Obsidian fica fora dele.</p>
        <Botao variante="destrutivo" desabilitado={ocupado} onClick={() => executar({ tipo: 'confirmar', id: plano.id })}>Confirmar restauração</Botao>
        <Botao variante="fantasma" desabilitado={ocupado} onClick={() => setPlano(null)}>Cancelar</Botao>
      </div>}
    </section>
  );
}
