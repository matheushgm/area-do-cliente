import { lazy } from 'react'
import { Route, Navigate } from 'react-router-dom'
import { RequireAuth, RequireAdmin, RequireSquadsAccess } from './guards'
import { RedirectProjetoLegado, RedirectComQuery, RedirectChat, RedirectAtividades, RaizOuClientesLegado } from './legacyRedirects'
import AppLayout from './AppLayout'

// Rotas que exigem login. Diferente das públicas, estas podem ser renomeadas
// à vontade — ninguém guarda esses links. Exceção: paths que podem estar
// gravados na coluna `link` das notificações (NotificationCenter navega pra lá
// sem passar por nenhum código nosso) — esses ganham redirect.

// ── Inicial (página de entrada) ─────────────────────────────
const Inicial = lazy(() => import('../pages/Inicial'))
const Colaboradores = lazy(() => import('../pages/Colaboradores'))

// ── Clientes ───────────────────────────────────────────────
const Dashboard = lazy(() => import('../pages/Dashboard'))
const NewOnboarding = lazy(() => import('../pages/NewOnboarding'))
const RevisaoCopyInterna = lazy(() => import('../pages/RevisaoCopyInterna'))
const ProjectDetail = lazy(() => import('../pages/ProjectDetail'))

// ── Operação ───────────────────────────────────────────────
const Tarefas = lazy(() => import('../pages/Tarefas'))
const AbrirImagem = lazy(() => import('../pages/AbrirImagem'))
const Otimizacoes = lazy(() => import('../pages/Otimizacoes'))
const Atividades15min = lazy(() => import('../pages/Atividades15min'))

// ── Biblioteca ─────────────────────────────────────────────
const BancoDeAnuncios = lazy(() => import('../pages/BancoDeAnuncios'))
const BancoDeLPs = lazy(() => import('../pages/BancoDeLPs'))
const RoteirosExpress = lazy(() => import('../pages/RoteirosExpress'))

// ── Dados ──────────────────────────────────────────────────
const DashboardApiTeste = lazy(() => import('../pages/DashboardApiTeste'))
const FunilCanvas = lazy(() => import('../pages/FunilCanvas'))
const CalculadoraROI = lazy(() => import('../pages/CalculadoraROI'))
const SitePlataforma = lazy(() => import('../pages/SitePlataforma'))
const FerramentaPrecificacao = lazy(() => import('../pages/FerramentaPrecificacao'))
const DashboardComercial = lazy(() => import('../pages/DashboardComercial'))
const AdsRoadmap = lazy(() => import('../pages/AdsRoadmap'))
const SquadsReport = lazy(() => import('../pages/SquadsReport'))
const TestesAB = lazy(() => import('../pages/TestesAB'))

// ── Administração ──────────────────────────────────────────
const UserManagement = lazy(() => import('../pages/UserManagement'))
const Contratacao = lazy(() => import('../pages/Contratacao'))

// ── Dev (só no build de desenvolvimento) ───────────────────
const DevHub = lazy(() => import('../pages/DevHub'))
const DevEditor = lazy(() => import('../pages/DevEditor'))
const DevLista = lazy(() => import('../pages/DevLista'))
const DevSincronizacao = lazy(() => import('../pages/DevSincronizacao'))
const DevTemplates = lazy(() => import('../pages/DevTemplates'))
const DevCascata = lazy(() => import('../pages/DevCascata'))
const DevResultados = lazy(() => import('../pages/DevResultados'))
const DevPlanejador = lazy(() => import('../pages/DevPlanejador'))
const DevGantt = lazy(() => import('../pages/DevGantt'))
const DevTestesAB = lazy(() => import('../pages/DevTestesAB'))
const DevHoras = lazy(() => import('../pages/DevHoras'))
const DevOrcamentoUnidades = lazy(() => import('../pages/DevOrcamentoUnidades'))
const DevInicial = lazy(() => import('../pages/DevInicial'))
const DevOtimizacoes = lazy(() => import('../pages/DevOtimizacoes'))
const DevColaboradores = lazy(() => import('../pages/DevColaboradores'))
const DevAgenda = lazy(() => import('../pages/DevAgenda'))
const DevDesign = lazy(() => import('../pages/DevDesign'))

export const appRoutes = [
  // Imagem colada no texto de uma tarefa (src/lib/imagensTexto.js): troca pelo link assinado do Storage.
  <Route key="vt-anexo" path="/vt-anexo/*" element={<RequireAuth><AbrirImagem /></RequireAuth>} />,
  // Páginas com a sidebar global: o AppLayout monta a AppSidebar uma vez e
  // renderiza a página no <Outlet>. Quem não está aqui (login, públicas,
  // /cliente/:id, /cliente/novo) tem navegação própria.
  <Route key="shell" element={<RequireAuth><AppLayout /></RequireAuth>}>
    {/* Página inicial de todo mundo (2026-11-27): a Inicial. A lista de clientes mora em
        /clientes; links antigos `/?lista=` e `/?visao=` são levados para lá. */}
    <Route key="home" path="/" element={<RaizOuClientesLegado><Inicial /></RaizOuClientesLegado>} />
    <Route key="clientes" path="/clientes" element={<Dashboard />} />
    <Route key="inicial" path="/inicial" element={<RedirectComQuery to="/" />} />

    {/* Painel de colaboradores: carga do time, daily por pessoa e produtividade. */}
    <Route key="colaboradores" path="/colaboradores" element={<Colaboradores />} />
    <Route key="colaboradores-pessoa" path="/colaboradores/:id" element={<Colaboradores />} />

    <Route key="tarefas" path="/tarefas" element={<Tarefas />} />
    <Route key="otimizacoes" path="/otimizacoes" element={<Otimizacoes />} />
    <Route key="atividades" path="/atividades" element={<RedirectAtividades />} />
    <Route key="atividades-15min" path="/atividades-15min" element={<Atividades15min />} />
    <Route key="chat" path="/chat" element={<RedirectChat />} />

    <Route key="banco-anuncios" path="/banco-de-anuncios" element={<BancoDeAnuncios />} />
    <Route key="banco-lps" path="/banco-de-lps" element={<BancoDeLPs />} />
    <Route key="roteiros-express" path="/roteiros-express" element={<RoteirosExpress />} />

    {/* O dashboard antigo (planilhas) foi removido, então este é O dashboard —
        não precisa mais do sufixo "-teste" que marcava a convivência dos dois. */}
    <Route key="dashboard" path="/dashboard" element={<DashboardApiTeste />} />
    <Route key="funil" path="/funil" element={<FunilCanvas />} />
    <Route key="calculadora-roi" path="/calculadora-roi" element={<CalculadoraROI />} />
    <Route key="site-plataforma" path="/site-plataforma" element={<SitePlataforma />} />
    <Route key="ferramenta-precificacao" path="/ferramenta-precificacao" element={<FerramentaPrecificacao />} />
    <Route key="dashboard-comercial" path="/dashboard-comercial" element={<DashboardComercial />} />
    <Route key="ads-roadmap" path="/ads-roadmap" element={<AdsRoadmap />} />
    <Route key="testes-ab" path="/testes-ab" element={<TestesAB />} />
    <Route key="testes-ab-detalhe" path="/testes-ab/:id" element={<TestesAB />} />
    <Route key="relatorio-squads" path="/relatorio-squads" element={<RequireSquadsAccess><SquadsReport /></RequireSquadsAccess>} />

    <Route key="usuarios" path="/usuarios" element={<RequireAdmin><UserManagement /></RequireAdmin>} />

    {/* Contratação: dados pessoais de candidatos, só admin (RLS igual). */}
    <Route key="contratacao" path="/contratacao" element={<RequireAdmin><Contratacao /></RequireAdmin>} />
    <Route key="contratacao-cargo" path="/contratacao/:cargo" element={<RequireAdmin><Contratacao /></RequireAdmin>} />
    <Route key="contratacao-nova" path="/contratacao/:cargo/nova" element={<RequireAdmin><Contratacao view="nova" /></RequireAdmin>} />
    <Route key="contratacao-entrevista" path="/contratacao/:cargo/entrevista/:id" element={<RequireAdmin><Contratacao view="entrevista" /></RequireAdmin>} />
    <Route key="contratacao-talentos" path="/contratacao/:cargo/talentos" element={<RequireAdmin><Contratacao view="talentos" /></RequireAdmin>} />
    <Route key="contratacao-candidato" path="/contratacao/:cargo/candidato/:id" element={<RequireAdmin><Contratacao view="candidato" /></RequireAdmin>} />

    {/* O segmento de seção é opcional, mas o `?` do path saiu no react-router
        v6 — por isso as duas declarações. Sem seção = hub. */}
    <Route key="cliente" path="/cliente/:id" element={<ProjectDetail />} />
    <Route key="cliente-secao" path="/cliente/:id/:secao" element={<ProjectDetail />} />
  </Route>,

  // Fora do shell: o onboarding é um fluxo focado, com navegação própria.
  <Route key="cliente-novo" path="/cliente/novo" element={<RequireAuth><NewOnboarding /></RequireAuth>} />,
  // Revisão interna de copy (antes do cliente): a tela do link do cliente, com login.
  <Route key="revisao-copy" path="/revisao-copy/:token" element={<RequireAuth><RevisaoCopyInterna /></RequireAuth>} />,

  // ── Legado ───────────────────────────────────────────────
  // Paths internos renomeados não precisam de redirect (ninguém guarda esses
  // links) — exceto os que podem estar gravados na coluna `link` das
  // notificações, de onde o NotificationCenter navega sem passar por nós.
  <Route key="legado-projeto" path="/project/:id" element={<RedirectProjetoLegado />} />,
  <Route key="legado-projeto-secao" path="/project/:id/:secao" element={<RedirectProjetoLegado />} />,
  <Route key="legado-dashboard" path="/dashboard-teste" element={<RedirectComQuery to="/dashboard" />} />,

  ...(import.meta.env.DEV
    ? [
        <Route key="dev-hub" path="/dev/hub" element={<DevHub />} />,
        <Route key="dev-design" path="/dev/design" element={<DevDesign />} />,
        <Route key="dev-inicial" path="/dev/inicial" element={<DevInicial />} />,
        <Route key="dev-otimizacoes" path="/dev/otimizacoes" element={<DevOtimizacoes />} />,
        <Route key="dev-colaboradores" path="/dev/colaboradores" element={<DevColaboradores />} />,
        <Route key="dev-colaboradores-pessoa" path="/dev/colaboradores/:id" element={<DevColaboradores />} />,
        <Route key="dev-agenda" path="/dev/agenda" element={<DevAgenda />} />,
        <Route key="dev-editor" path="/dev/editor" element={<DevEditor />} />,
        <Route key="dev-lista" path="/dev/lista" element={<DevLista />} />,
        <Route key="dev-templates" path="/dev/templates" element={<DevTemplates />} />,
        <Route key="dev-cascata" path="/dev/cascata" element={<DevCascata />} />,
        <Route key="dev-sincronizacao" path="/dev/sincronizacao" element={<DevSincronizacao />} />,
        <Route key="dev-resultados" path="/dev/resultados" element={<DevResultados />} />,
        <Route key="dev-planejador" path="/dev/planejador" element={<DevPlanejador />} />,
        <Route key="dev-gantt" path="/dev/gantt" element={<DevGantt />} />,
        <Route key="dev-testes-ab" path="/dev/testes-ab" element={<DevTestesAB />} />,
        <Route key="dev-testes-ab-detalhe" path="/dev/testes-ab/:id" element={<DevTestesAB />} />,
        <Route key="dev-horas" path="/dev/horas" element={<DevHoras />} />,
        <Route key="dev-orcamento-unidades" path="/dev/orcamento-unidades" element={<DevOrcamentoUnidades />} />,
      ]
    : []),

  <Route key="catch-all" path="*" element={<Navigate to="/" replace />} />,
]
