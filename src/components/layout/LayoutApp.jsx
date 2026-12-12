import { useCallback, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useHealth } from '../../hooks/useHealth.js';
import { useAtalhoGlobal } from '../../hooks/useAtalhoGlobal.js';
import { useTituloDaAba } from '../../hooks/useTituloDaAba.js';
import { obterProjeto } from '../../services/projetos.js';
import Botao from '../shared/Botao/Botao.jsx';
import Icone from '../shared/Icone/Icone.jsx';
import GavetaIdeias from '../ideias/GavetaIdeias/GavetaIdeias.jsx';
import { mensagens } from '../../mensagens.js';
import estilos from './LayoutApp.module.css';

const classeLink = ({ isActive }) => [estilos.link, isActive ? estilos.ativo : null].filter(Boolean).join(' ');

const ehMac = () => /mac/i.test(globalThis.navigator?.platform ?? globalThis.navigator?.userAgent ?? '');

const MENU = [
  { para: '/', fim: true, icone: 'projetos', rotulo: mensagens.menu.projetos },
  { para: '/chat', icone: 'chat', rotulo: mensagens.menu.chat },
  { para: '/ia', icone: 'ia', rotulo: mensagens.menu.ia },
  { para: '/autoforge', icone: 'autoforge', rotulo: mensagens.menu.autoforge },
  { para: '/eficiencia', icone: 'eficiencia', rotulo: mensagens.menu.eficiencia },
  { para: '/config', icone: 'config', rotulo: mensagens.menu.config },
];

// Telas que precisam da largura inteira: o Studio tem três colunas e o chat tem lista + conversa.
const ROTAS_LARGAS = [/^\/projetos\/[^/]+\/studio/, /^\/chat/, /^\/autoforge/];

const TELA_DA_ROTA = [
  [/^\/$/, mensagens.menu.projetos],
  [/^\/novo$/, mensagens.app.telas.novo],
  [/^\/chat/, mensagens.menu.chat],
  [/^\/ia/, mensagens.menu.ia],
  [/^\/autoforge\/agentes/, mensagens.app.telas.agentes],
  [/^\/autoforge/, mensagens.menu.autoforge],
  [/^\/eficiencia/, mensagens.menu.eficiencia],
  [/^\/config/, mensagens.menu.config],
];

function subTelaDoProjeto(caminho) {
  if (/\/studio/.test(caminho)) return mensagens.app.telas.studio;
  if (/\/wizard/.test(caminho)) return mensagens.app.telas.wizard;
  return null;
}

// Template. Barra lateral com menus, topo com o projeto ativo, área de conteúdo.
// A gaveta de ideias mora aqui porque o atalho é do aplicativo inteiro (RN-10), e porque assim
// existe uma gaveta só, com um estado só, de qualquer tela.
export default function LayoutApp() {
  const { data: saude, isError: apiFora, isSuccess: apiNoAr } = useHealth();
  const local = useLocation();
  const [gavetaAberta, setGavetaAberta] = useState(false);

  // O layout fica acima da rota do projeto, então lê o id pelo casamento da URL. A consulta usa a
  // mesma chave das páginas: nada é buscado duas vezes, e renomear atualiza o topo junto.
  const casamento = useMatch('/projetos/:id/*');
  const idProjeto = casamento?.params.id ?? null;
  const projeto = useQuery({ queryKey: ['projeto', idProjeto], queryFn: () => obterProjeto(idProjeto), enabled: Boolean(idProjeto) });
  const nomeProjeto = projeto.data?.projeto.nome ?? null;
  const subTela = idProjeto ? subTelaDoProjeto(local.pathname) : null;

  const telaAtual = idProjeto
    ? [subTela, nomeProjeto ?? mensagens.app.telas.projeto].filter(Boolean).join(' · ')
    : TELA_DA_ROTA.find(([padrao]) => padrao.test(local.pathname))?.[1] ?? mensagens.app.telas.naoEncontrada;
  useTituloDaAba(telaAtual);

  const larga = ROTAS_LARGAS.some((padrao) => padrao.test(local.pathname));

  const abrirGaveta = useCallback(() => setGavetaAberta(true), []);
  const fecharGaveta = useCallback(() => setGavetaAberta(false), []);

  // Com a gaveta aberta o atalho é desligado: reapertar não faz nada e não rouba o foco de quem
  // está digitando lá dentro.
  useAtalhoGlobal('i', abrirGaveta, { ativo: !gavetaAberta });

  return (
    <div className={estilos.casca}>
      <a className={estilos.pular} href="#conteudo">{mensagens.app.pularParaConteudo}</a>
      <aside className={estilos.lateral}>
        <Link to="/" className={estilos.marca}>
          <span className={estilos.brasa} aria-hidden="true" />
          <span className={estilos.nome}>{mensagens.app.nome}</span>
          <span className={estilos.versao}>{saude?.versao ?? mensagens.app.versaoDesconhecida}</span>
        </Link>
        <nav className={estilos.nav} aria-label={mensagens.app.navegacao}>
          {MENU.map((item) => (
            <NavLink key={item.para} to={item.para} end={item.fim} className={classeLink}>
              <Icone nome={item.icone} tamanho={16} />
              <span>{item.rotulo}</span>
            </NavLink>
          ))}
        </nav>
        <div className={estilos.rodape}>
          <Botao
            variante="secundario"
            className={estilos.botaoIdeias}
            onClick={abrirGaveta}
            aria-label={mensagens.menu.ideias}
            aria-keyshortcuts={ehMac() ? 'Meta+I' : 'Control+I'}
          >
            <span className={estilos.botaoIdeiasConteudo}>
              <Icone nome="ideia" tamanho={16} />
              <span>{mensagens.menu.ideias}</span>
              <kbd className={estilos.atalho}>{ehMac() ? mensagens.ideias.atalhoMac : mensagens.ideias.atalho}</kbd>
            </span>
          </Botao>
        </div>
      </aside>
      <div className={estilos.principal}>
        <header className={estilos.topo}>
          <nav aria-label={mensagens.app.trilha} className={estilos.trilha}>
            {idProjeto ? (
              <ol className={estilos.trilhaLista}>
                <li><Link to="/" className={estilos.trilhaLink}>{mensagens.menu.projetos}</Link></li>
                <li aria-hidden="true" className={estilos.trilhaSeparador}><Icone nome="seta" tamanho={12} /></li>
                <li>
                  {subTela ? (
                    <Link to={`/projetos/${idProjeto}`} className={estilos.trilhaLink}>
                      <span className="so-leitor">{mensagens.app.projetoAtivo}: </span>
                      {nomeProjeto ?? mensagens.estados.carregando}
                    </Link>
                  ) : (
                    <span className={estilos.trilhaAtual} aria-current="page">
                      <span className="so-leitor">{mensagens.app.projetoAtivo}: </span>
                      {nomeProjeto ?? mensagens.estados.carregando}
                    </span>
                  )}
                </li>
                {subTela ? (
                  <>
                    <li aria-hidden="true" className={estilos.trilhaSeparador}><Icone nome="seta" tamanho={12} /></li>
                    <li><span className={estilos.trilhaAtual} aria-current="page">{subTela}</span></li>
                  </>
                ) : null}
              </ol>
            ) : (
              <span className={estilos.semProjeto}>{mensagens.app.semProjetoAtivo}</span>
            )}
          </nav>
          {apiNoAr || apiFora ? (
            <span className={estilos.saude} role="status">
              <span className={apiFora ? estilos.pontoFora : estilos.pontoOk} aria-hidden="true" />
              {apiFora ? mensagens.app.apiOffline : mensagens.app.apiOnline}
            </span>
          ) : null}
        </header>
        <main id="conteudo" tabIndex={-1} className={larga ? `${estilos.conteudo} ${estilos.conteudoLargo}` : estilos.conteudo}>
          <Outlet />
        </main>
      </div>

      {/* A origem é a rota onde a ideia surgiu, e é ela que o cartão mostra depois. */}
      <GavetaIdeias aberta={gavetaAberta} onFechar={fecharGaveta} origem={local.pathname} />
    </div>
  );
}
