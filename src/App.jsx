import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import LayoutApp from './components/layout/LayoutApp.jsx';
import SemSessao from './features/sessao/SemSessao.jsx';
import PaginaRegistry from './features/registry/PaginaRegistry.jsx';
import { obterToken } from './services/sessao.js';
import { mensagens } from './mensagens.js';

const PaginaNovoProjeto = lazy(() => import('./features/registry/PaginaNovoProjeto.jsx'));
const PaginaProjeto = lazy(() => import('./features/registry/PaginaProjeto.jsx'));
const PaginaWizard = lazy(() => import('./features/wizard/PaginaWizard.jsx'));
const PaginaStudio = lazy(() => import('./features/studio/PaginaStudio.jsx'));
const PaginaConfig = lazy(() => import('./features/config/PaginaConfig.jsx'));
const PaginaIa = lazy(() => import('./features/ia/PaginaIa.jsx'));
const PaginaAutoForge = lazy(() => import('./features/autoforge/PaginaAutoForge.jsx'));
const PaginaAgentesAutoForge = lazy(() => import('./features/autoforge/PaginaAgentesAutoForge.jsx'));
const PaginaChat = lazy(() => import('./features/chat/PaginaChat.jsx'));
const PaginaEficiencia = lazy(() => import('./features/eficiencia/PaginaEficiencia.jsx'));
const PaginaNaoEncontrada = lazy(() => import('./features/naoEncontrada/PaginaNaoEncontrada.jsx'));

const clienteQuery = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

function CarregandoRota() {
  return <div role="status" aria-busy="true" className="carregando-rota">{mensagens.estados.carregando}</div>;
}

export default function App() {
  if (!obterToken()) return <SemSessao />;
  return (
    <QueryClientProvider client={clienteQuery}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route element={<LayoutApp />}>
            <Route index element={<PaginaRegistry />} />
            <Route path="novo" element={<Suspense fallback={<CarregandoRota />}> <PaginaNovoProjeto /> </Suspense>} />
            <Route path="projetos/:id" element={<Suspense fallback={<CarregandoRota />}> <PaginaProjeto /> </Suspense>} />
            <Route path="projetos/:id/wizard" element={<Suspense fallback={<CarregandoRota />}> <PaginaWizard /> </Suspense>} />
            <Route path="projetos/:id/wizard/:etapa" element={<Suspense fallback={<CarregandoRota />}> <PaginaWizard /> </Suspense>} />
            <Route path="projetos/:id/studio" element={<Suspense fallback={<CarregandoRota />}> <PaginaStudio /> </Suspense>} />
            <Route path="eficiencia" element={<Suspense fallback={<CarregandoRota />}> <PaginaEficiencia /> </Suspense>} />
            <Route path="ia" element={<Suspense fallback={<CarregandoRota />}> <PaginaIa /> </Suspense>} />
            <Route path="autoforge" element={<Suspense fallback={<CarregandoRota />}> <PaginaAutoForge /> </Suspense>} />
            <Route path="autoforge/agentes" element={<Suspense fallback={<CarregandoRota />}> <PaginaAgentesAutoForge /> </Suspense>} />
            <Route path="chat" element={<Suspense fallback={<CarregandoRota />}> <PaginaChat /> </Suspense>} />
            <Route path="config" element={<Suspense fallback={<CarregandoRota />}> <PaginaConfig /> </Suspense>} />
            <Route path="*" element={<Suspense fallback={<CarregandoRota />}> <PaginaNaoEncontrada /> </Suspense>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
