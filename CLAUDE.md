# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Instalar dependências
npm install

# Desenvolvimento local — apenas frontend (sem /api/*)
npm run dev   # porta 5173

# Desenvolvimento local — frontend + funções /api (IA, links públicos, gestão de usuários): os dois juntos
vercel dev --listen 3000   # só para a /api; abrir o app por aqui trava (ver abaixo)
npm run dev:api            # porta 5173, abra esta: manda /api para a 3000

# Build para produção
npm run build

# Preview do build
npm run preview

# Linting e formatação
npm run lint       # ESLint em src/ (0 errors esperados; warnings são informativos); dá erro em cor fixa e texto fora da escala
npm run lint:fix   # ESLint com autocorreção automática
npm run format     # Prettier em src/
```

Não há testes automatizados além dos self-checks `scripts/*.check.mjs` (regras puras; o GitHub Actions roda todos no PR desde
18/12/2026, junto com o lint). Regra nova sensível (auth, dinheiro, datas, sincronização) ganha um check. ESLint 9 (flat config) +
Prettier estão configurados — ver `eslint.config.js` e `.prettierrc`.

## VertaTask

Lista VertaTask: ac0ffd08-7b6f-4554-8196-f4bdb23e7066 (Revenue Lab › Geral; no ClickUp, 901305801336)

## Variáveis de ambiente

Crie um `.env` a partir de `.env.example`:

```
SUPABASE_URL=...
SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...   # apenas para api/admin-users.js
ANTHROPIC_API_KEY=sk-ant-...    # lida apenas pelo servidor (api/anthropic.js)
```

- `SUPABASE_URL` e `SUPABASE_ANON_KEY` são expostas ao browser via `define` no `vite.config.js`
- `SUPABASE_SERVICE_ROLE_KEY` e `ANTHROPIC_API_KEY` ficam exclusivamente no servidor — nunca usar prefixo `VITE_`

## Regra: todo texto de tela nasce em português e inglês

Vale para tela, componente, toast, modal, PDF, mensagem de erro e função `/api` novos, **e para todo texto
que você mexer numa tela já existente**: não deixe português cravado no JSX. Como fazer está em "Idioma (i18n)",
mais abaixo; o resumo:

- Texto vai no dicionário `src/i18n/locales/pt/<namespace>.js` **e** em `locales/en/<namespace>.js`, na mesma
  mudança. Na tela, `const { t, locale } = useI18n()` e `t('<namespace>.<chave>')`. Tela nova = namespace novo.
  No viewer do Dashboard de Tráfego o mecanismo é outro (`tt()` + `public/dash-teste/vendor/i18n/`, ver "Idioma").
  No viewer do Dashboard de Tráfego é outro mecanismo (`tt()` + `public/dash-teste/vendor/i18n/`, ver "Idioma").
- Data, número e moeda pelo `locale` do hook ou por `fmtCurrency`/`fmtNum`/`fmtDate`, nunca `'pt-BR'` cravado.
- Valor gravado no banco, comparado ou enviado ao ClickUp **não se traduz**: guarde o valor em português e
  traduza só o rótulo (`rotulo*` de `src/lib/constants.js` e de `src/lib/tarefas.js`).
- Função `/api` nova: mensagem para a pessoa com `msg(req, { pt, en })` de `api/_http.js`. Rota pública nova vai
  dentro de `<PaginaPublica>` em `publicRoutes.jsx`. Saída de IA: `instrucaoDeIdioma()` só se nada lê rótulos dela por regex.
- Antes de terminar: `node scripts/i18n_inventario.mjs <arquivos alterados>` deve voltar 0 (ou só falsos positivos), e
  a tela tem que ser conferida nos dois idiomas (PT | EN no menu do avatar). Arquivo novo entra em `docs/i18n-checklist.md`.
- Exceção: o que ainda está pendente no checklist (onda 7). Se mexer num desses, traduza o trecho que tocou.

## Arquitetura

### Roteamento — `src/routes/`

`App.jsx` só compõe: `AppProvider` + `BrowserRouter` + `<Suspense>` + os dois grupos
de rotas. As rotas em si vivem em `src/routes/`:

| Arquivo | Conteúdo |
|---|---|
| `guards.jsx` | `RequireAuth`, `RequireAdmin`, `RequireSquadsAccess`, `RedirectIfAuthed` |
| `appRoutes.jsx` | rotas internas (exigem login) |
| `publicRoutes.jsx` | rotas públicas — **nenhuma pode ser renomeada**, os links já estão com clientes |
| `legacyRedirects.jsx` | `/project/:id` e `/dashboard-teste`, preservando params e querystring |
| `AppLayout.jsx` | shell com a `AppSidebar` + `<Outlet>` |
| `paths.js` | helpers só para paths **com parâmetro** (`cliente(id, secao)`, `aprovacao(token)`…) |

Toda página é `lazy()` + um `<Suspense fallback={<RouteFallback/>}>` por grupo. Abrir
`/login` baixa ~125 kB gzip (entry + react-vendor + supabase + a rota), contra 899 kB
de chunk único antes do split. `vite.config.js` isola só `react-vendor` e `supabase`
em `manualChunks` — forçar um chunk de markdown o puxa para o grafo de entrada.

**Rotas internas** — podem ser renomeadas à vontade, *exceto* as que podem estar
gravadas na coluna `link` de `notifications` (o botão "Abrir tarefa" da notificação no Google Chat
abre esse link direto); essas ganham redirect em `legacyRedirects.jsx`.

| Rota | Página | Observação |
|---|---|---|
| `/` | `Inicial` | página inicial de todo mundo desde 2026-11-27 (1º item da sidebar; login cai aqui): pendências do dia num bento escuro, ver "Página Inicial". `/?lista=` e `/?visao=` antigos vão para `/clientes` (`RaizOuClientesLegado`); `/inicial` redireciona para `/` |
| `/colaboradores` `/colaboradores/:id` | `Colaboradores` | visualização "Colaboradores" da Inicial (seletor `VisoesInicial` no cabeçalho; sem item próprio na sidebar, que mantém "Inicial" aceso): carga do time, daily por pessoa e produtividade, ver "Colaboradores" |
| `/clientes` | `Dashboard` | lista de clientes; o filtro mora na URL (`/clientes?lista=novos\|churn`); `/clientes?visao=crescimento[&mes=yyyy-mm&aba=novos\|churn]` troca a lista pela tela de crescimento da base (`CrescimentoView`) |
| `/cliente/novo` | `NewOnboarding` | criação de projeto |
| `/cliente/:id/:secao?` | `ProjectDetail` → `ClientProfile` | sem seção = hub |
| `/tarefas` `/atividades` `/atividades-15min` | — | operação (`/chat` só redireciona para `/tarefas`) |
| `/banco-de-anuncios` `/banco-de-lps` `/roteiros-express` | — | biblioteca |
| `/dashboard` `/funil` `/ads-roadmap` `/relatorio-squads` | — | dados; `/relatorio-squads` é allowlist |
| `/usuarios` | `UserManagement` | admin only |
| `/login` | `Login` | Supabase Auth (email/senha + Google OAuth) |

As páginas com sidebar são filhas de `<Route element={<AppLayout/>}>`; nenhuma monta a
`AppSidebar` por conta própria. `/cliente/:id` entrou no shell (a sidebar fica visível na
página do cliente) e não tem barra superior desde 2026-10-26: o "Voltar" divide a linha com o "Modo Apresentação" e o "Compartilhar" (só ícone) no topo da coluna esquerda (no mobile, voltar e menu ficam na barra do `ClientProfile`). Só
`/cliente/novo` fica de fora — é um fluxo focado.

**Título da aba e favicon (2026-12-17, pedido do Matheus):** `useTituloAba(partes, { contador })` (`src/hooks/useTituloAba.js`, regras em `src/lib/tituloAba.js`, self-check `node scripts/titulo_aba.check.mjs`): partes juntadas por " · ", cada uma com até 18 caracteres, cliente por `nomeCurto` (sem LTDA, até 2 palavras), `(n) ` na frente só onde há ação (Otimizações pendentes, Intake), sem "Verta" no fim. O `AppLayout` põe o rótulo do item do menu (`chaveDaRota` da `AppSidebar`); a página que sabe mais passa por cima: Clientes · Churn, cliente · seção, VertaTask (tarefa aberta, pasta · lista, Minhas), Colaboradores e a conta aberta no Dashboard de Tráfego (o viewer avisa por `postMessage` `dash-conta` no `saveNav`). Sem nada, "Verta". Rótulos curtos no dicionário `tituloAba`. O VertaTask (`/tarefas` e `/vertatask/*`) troca o favicon para `public/vertatask-icone.svg` com `useFavicon`; o ícone do VertaTask é `public/vertatask-icone.svg` (marca) e `VertaTaskIcon` (traço, no menu).

**Convenções do escuro no dashboard** (nasceram de uma auditoria de contraste):
`--dt-on-fill` é o texto sobre controle preenchido — era `rgb(var(--rl-card))`, que no
claro calha de ser branco mas no escuro vira a cor do card e some. `--dt-tint-08/10/12`
é o alfa da "tinta" das pílulas (texto colorido sobre fundo do mesmo tom): no escuro a
tinta aproxima fundo e texto, então cai de 0.08/0.10/0.12 para 0.05/0.06/0.07. São três
tokens, um por valor original, para o claro continuar idêntico.

⚠️ **Largura na página do cliente (resolvido em 2026-10-08):** o contêiner do `ProjectDetail`
é item de um flex em coluna e, sem `min-w-0 w-full`, crescia até a largura mínima das colunas e
estourava a tela. Mantenha o `min-w-0`. Desde 2026-10-26 ele não tem mais `max-w-[1800px]`: a página
ocupa a tela toda em monitores grandes. A coluna esquerda do `ClientProfile` tem 340px entre `xl` e
`2xl`, 380px acima e 420px a partir de 2200px; a central ocupa o resto.

#### Página Inicial (`/`, 2026-11-27)

Página de entrada da operação, no bento da referência `cool-dashboard` do Banco de referências, sobre o
navy da Verta (`#020027`, com brilho do azul `#2A25F0` no alto; pedido do Matheus em 27/11). Cartões
vermelho/verde/azul/amarelo e brancos limpos; cada branco tem a cor do assunto só no ícone e no rótulo (`acento`
do `Bloco`, mapa `ACENTOS`). Tudo por token `rl-*`; no escuro os brancos viram o cartão do app. As peças do bento
(fundo, cartão, `Segmento`, `InfoRegra`, `Esqueleto`) são de `src/components/Inicial/bento.jsx`, usadas também em
Colaboradores. Ordem: fundo sem
conversão, acima do CPL e podem escalar no topo (3 colunas só a partir de 1440 px, abaixo 2 com o verde na linha
inteira), depois tendência, criativos e LP, alterações e pace. Tela em `src/pages/Inicial.jsx`, dados em
`src/hooks/useInicial.js` (lê direto do Supabase com o token do usuário), regras puras em `src/lib/inicial.js`.
Toda janela termina **ontem** (o dia de hoje é parcial e faria quase toda conta parecer sem conversão).

- **Tendência dos últimos 3 dias** (tabela no topo, filtro Todas / Queda / Alta): por canal + conta, todas as
  campanhas, a mesma "Tend. 3d" do Dashboard (`buildStats`): 3 últimos dias fechados contra os 3 anteriores; Queda =
  caindo dia após dia ou -25% ou mais, Alta = +20% ou mais. Colunas: conversões 3d (com as 3 barrinhas), CPL 3d em
  vermelho/verde contra o CPL alvo, tendência e previsão do mês (conversões do mês até ontem + média dos 3 dias ×
  dias que faltam). `tendencia3d` em `src/lib/inicial.js`: mudou a regra no Dashboard, mude aqui.
- **Fundo sem conversão** (cartão vermelho; 3 dias / 2 dias / ontem): por canal + conta, campanhas com `FUNDO`/`BOFU` no nome
  (`ehFundo`) com 0 conversões na janela. Entram as que gastaram e as **paradas** (desde 07/12/2026, pedido do
  Matheus): fundo com gasto nos últimos `DIAS_PARADA` (14) dias e menos de `GASTO_MIN_NO_AR` (R$ 1) na janela
  (pausado, sem saldo, cartão, reprovação), com a pílula "Parou" e o último dia de gasto, no topo da lista. Antes a
  conta parada sumia do quadro e só aparecia no pace. Clique abre a conta no Dashboard.
- **Acima do CPL alvo / Podem escalar** (7 dias / 14 dias / mês): por projeto, somando as contas vinculadas e
  tirando as campanhas de topo (`classifyFunnel`), contra o `cpl_target` da Calculadora de ROI. Escalar exige
  CPL abaixo da meta e pelo menos `MIN_CONV_ESCALA` (3) conversões; a linha mostra o pace do projeto.
- **Precisam de criativos:** as sugestões pendentes do playbook do tipo "Subir Criativo" (CTR baixo, saturação,
  poucos criativos no fundo, gancho fraco no topo, trocar o último anúncio do conjunto), lidas pelo mesmo
  `useSugestoesGlobais` da Central de Otimizações (20 dias por anúncio, cache local compartilhado). O componente
  `CriativosAoVivo` carrega à parte para não segurar os outros blocos.
- **Testar landing page** (7 dias / 14 dias / mês): por canal + conta, sem topo, taxa abaixo de `TAXA_LP_MIN` (5%)
  com pelo menos `MIN_VISITAS_LP` (100) visitas. Meta = conversões ÷ visualizações da página de destino (só
  campanhas com visualização de página, então WhatsApp e formulário ficam de fora); Google = conversões ÷ cliques.
  Não há URL da página nos dados, por isso a linha cita a campanha com mais visitas abaixo de 5%.
- **Alterações nas contas:** `projeto_sugestoes` com `execucao_status = 'executada'` (30 dias), com o texto do
  `execucao_log.agente.acoes`; filtro Agentes/Todos e Hoje/7/30 dias; botão para a aba Aprovar das Otimizações.
- **Pace:** orçamento = Planejamento de Campanhas (1ª conta) quando o período dele vale hoje, senão a
  Calculadora de ROI como orçamento do mês (mesma ordem da rotina de Checagem de orçamento). Previsto =
  gasto até ontem + média dos últimos 3 dias × dias restantes; abaixo de 90% ou acima de 110% do orçamento
  entra no quadrante. Projeto sem conta vinculada visível fica de fora.
- Todo bloco tem o ícone "i" (`InfoRegra`) com o que mostra, como calculamos e o que fazer, escrito para leigo
  (`inicial.ajuda.*` no dicionário); no de criativos, os cinco motivos. A caixa anda para a esquerda o necessário para caber na tela (no celular mede pela área visível).
- Conta oculta (`dashboard_accounts.hidden`) e projeto em churn não entram em nenhum quadrante.
- **Quem não é admin vê só os clientes dos seus squads** (14/12/2026, pedido do Matheus): o `dash_daily`, o
  `projeto_sugestoes` e as views de contas e metas são abertos a todo logado, então a tela filtra pelo `projects` do
  `AppContext` (`restrito` em `linhasValidas`, `visivel` na página): contas de outro squad ou sem cliente vinculado,
  alterações, criativos e o contador de críticas. O pace já só via os projetos da pessoa. É filtro de tela, não RLS.
- **Filtro por squad** (21/12/2026, pedido do Matheus): pílulas no cabeçalho (Todos, um por squad com cliente ativo
  na lista de quem está logado, e "Sem squad" se houver cliente sem). Usa o mesmo caminho do filtro acima (`doSquad`
  no lugar de `projetos` em `linhasValidas`, no orçamento do pace e no `visivel`), então vale para todos os blocos.
  Conta sem cliente vinculado só aparece em "Todos". Escolha em `localStorage['inicial.squad']`; só aparece com 2+
  opções. A fixture do `/dev/inicial` aceita `squadsDev` (sem login o AppContext não lê `squads`).
- Sem login: `/dev/inicial` (só em DEV) lê a fixture gitignored `src/dev/fixtures/inicial.json`, no formato de
  `dados` do hook (`planoDe`/`roiDe` como listas de pares, `projetosDev` e `criativosDev` = sugestões pendentes).

#### Colaboradores (`/colaboradores`, 2026-12-05)

**Desde 2026-12-06 é uma visualização da Inicial**, não um item do menu (pedido do Matheus): o cabeçalho das duas
telas mostra o seletor `src/components/Inicial/VisoesInicial.jsx` (Resultados em `/`, Colaboradores em
`/colaboradores`), com o mesmo rótulo e título ("Visão do dia" / "Inicial"). Cada visualização continua sendo uma rota
com a sua leitura de dados (o `/?visao=` não serve: é dos links antigos de clientes). Na sidebar, o item "Inicial" tem
`tambem: ['/colaboradores']` e fica aceso nas duas (`itemAtivo` em `AppSidebar.jsx`). Visualização nova da Inicial:
um item em `VISOES`, a rota em `appRoutes.jsx` e o path em `tambem`. No perfil da pessoa o seletor some; o botão
"Colaboradores" volta para a visão do time.

Painel do time, no mesmo bento da Inicial (navy da Verta, cartões brancos e coloridos). Serve para três coisas:
enxergar a carga de cada pessoa e do time, rodar a daily mais rápido e o gestor acompanhar a produtividade.
Somente leitura: clicar numa tarefa abre ela no VertaTask (`/tarefas?tarefa=`) em outra aba.

- **Arquivos:** tela `src/pages/Colaboradores.jsx` (cabeçalho, erro, esqueleto, teclado), `src/components/Colaboradores/`
  (`VisaoTime`, `PerfilColaborador`, `pecas`), dados em `src/hooks/useColaboradores.js`, regras puras em
  `src/lib/colaboradores.js`, textos no namespace `colaboradores`.
- **Duas fontes, as do VertaTask:** a carga em horas (ocupação de 10 dias úteis, saúde, dia a dia, próximo dia com
  folga) vem do motor do Atividades (`useCargaTime`, mesma regra e mesma config), então bate com a aba Atividades. As
  tarefas são lidas direto de `tarefas_itens` com o token de quem está logado, só com responsável, sem arquivada e sem
  lista pessoal (`privada_de is null`); o cliente da tarefa é lista → pasta → projeto (`mapaDeClientes`), e lista
  pessoal, lista ou pasta arquivada ficam de fora. Mudança em `tarefas_itens` relê em ~4 s (canal
  `assinarTarefasItens`), sem indicador.
- **Leitura em duas partes** (para a tela pintar cedo): `lerAbertas` (abertas + listas + pastas, o que a daily
  precisa) libera a tela (`pronto`); `lerConcluidas` sai junto e chega depois (`entregasProntas`): as concluídas dos
  últimos `DIAS_LEITURA` (60) dias vêm sem título (`COLS_CONCLUIDA`, só o que entra na conta) e as do último dia útil
  para cá vêm inteiras (`recentes`, o bloco "Entregue"). Enquanto a segunda parte não chega, os números de entrega
  mostram o `Pulso`. Coluna nova na tela de produtividade precisa entrar em `COLS_CONCLUIDA`.
- **Visão do time:** quatro cartões (ocupação do time com os 10 dias, em atraso, vencem hoje, entregas do período com a
  variação), um cartão por pessoa (saúde, ocupação, atrasadas / hoje / próximos 7 dias, entregas e % no prazo), a tabela
  de produtividade (7, 14 ou 30 dias, guardado em `localStorage['colaboradores.dias']`) e a carga por cliente.
  "Finalizadas hoje" (2026-12-08) no cartão de cada pessoa: as `recentes` com conclusão hoje (dia de São Paulo), até 3
  com o cliente e "+N tarefas" (`finalizadasHojePorPessoa`); o selo ao lado de "Pessoas" soma o time contando cada
  tarefa uma vez, sem o perfil "Cliente". Sai da segunda leitura, sem consulta nova.
- **Perfil (`/colaboradores/:id`), a tela da daily:** Em atraso, Para hoje e Próximos (7 dias ou tudo) lado a lado,
  cada coluna agrupada por cliente; chips de cliente filtram tudo; "Entregue" = concluídas desde o último dia útil;
  "Sem data" fechado por padrão. Setas no topo e as teclas ← → passam para a pessoa anterior / próxima em ordem
  alfabética (não muda no meio da reunião); Esc volta ao time.
- **Produtividade** (`produtividade`): entregas = concluídas com a pessoa como responsável (tarefa de duas pessoas conta
  para as duas; no total do time, uma vez), contra o período anterior de mesmo tamanho; horas pela regra do motor
  (estimativa > tipo > dificuldade > padrão, `horasDaNova`); no prazo = concluída até o dia do vencimento, só entre as
  que tinham vencimento; ciclo = mediana de dias entre criar e concluir; 8 janelas de 7 dias terminando hoje.
- **"Em atraso" aqui é toda tarefa vencida**, inclusive as vencidas há mais de 14 dias que o motor chama de zumbi e tira
  da conta de horas. Por isso o número é atrasadas + zumbis do Atividades.
- **Perfil "Cliente"** (`ehExterno`, pelo nome): recebe as tarefas que esperam o cliente. Aparece no fim, abre como
  perfil, mas não entra nos cartões do topo, no ranking nem na carga por cliente.
- **Reuniões do Google Agenda (21/12/2026, migrations 186 e 187, pedido do Matheus):** o cartão de cada pessoa tem a linha
  "N reuniões · 2h15 · próxima às 14:00" (`ResumoReunioes`) e o perfil, o bloco "Reuniões de hoje" (`CartaoReunioes`, fora do
  filtro por cliente). Em **Minhas tarefas** do VertaTask havia a faixa `FaixaReunioes`, que saiu em 22/12/2026 (pedido do
  Matheus): lá as reuniões aparecem como tarefas (abaixo), e abrir Minhas tarefas ou a Lista pessoal só pede a leitura nova. Tudo em `src/components/Agenda/Reunioes.jsx`, dados em `src/hooks/useAgenda.js`, regras puras em
  `src/lib/agenda.js` e `api/_agenda.js` (self-check `node scripts/agenda.check.mjs`), textos no namespace `agenda`.
  **De onde vem:** `api/agenda.js` (edge) lê a agenda principal de cada perfil ativo com `google_chat_id` pela conta de serviço
  do `GCHAT_SA_KEY` agindo como a pessoa (a mesma delegação da busca do Meet, `tokenDe`/`ESCOPOS_MEET` de `api/_meet.js`, que
  já tem `calendar.events.readonly` aprovado no Admin Console; nada novo para aprovar). Janela: hoje e os 7 dias seguintes, em
  São Paulo, regravada a cada leitura em `agenda_reunioes` (o que sumiu da agenda some daqui); dia que passou é apagado. A
  última leitura de cada pessoa fica em `agenda_sync` (hora, ok, erro), que a tela mostra. Quem chama: o pg_cron `agenda-sync`
  (migration 187, a cada 15 min das 7h às 20h de São Paulo, de segunda a sábado, com o `cron_secret` do Vault) e a própria tela
  ao abrir (`POST`, que pula quem foi lido há menos de 10 min). **Entra:** evento com horário (dia inteiro não), não cancelado,
  não recusado pela pessoa, fora dos tipos local de trabalho, fora do escritório, tempo de foco e aniversário; evento sem
  convidados também entra (ocupa o horário). **Particular ou confidencial** entra sem título, local nem links (`privado`): o time
  vê "Ocupado", inclusive a própria pessoa. `externo` = algum convidado de fora dos domínios do time. Clicar abre a chamada (Meet
  ou o vídeo do evento) até ela acabar, depois o evento na agenda. Leitura liberada a todo logado não restrito (RLS); o restrito
  não vê nada (políticas da 142). As horas de reunião **ainda não descontam** a capacidade do motor do Atividades.
  **Reunião vira tarefa (22/12/2026, migration 188, pedido do Matheus):** depois de cada leitura boa, `api/_agenda.js` chama a RPC
  `agenda_tarefas_sincronizar(pessoa, de, ate)`, que põe cada reunião da janela como tarefa na **Lista pessoal** da pessoa (cria a
  lista se não houver): status "a fazer", início e fim da reunião com hora, estimativa = duração, tipo "Reunião", links da chamada e
  do evento na descrição, `criador_nome` "Google Agenda". Por ser lista pessoal, só a pessoa vê, não vai ao ClickUp e não entra na
  carga do time nem em Colaboradores; gravada pela chave de serviço, não gera histórico nem notificação. O vínculo fica em
  `agenda_tarefas` (só a chave de serviço): reunião que mudou atualiza título, descrição e datas (só quando a reunião muda, então a
  edição da pessoa fica até lá); reunião que sumiu arquiva a tarefa aberta (volta se a reunião voltar); reunião que acabou conclui a
  tarefa uma vez (reabrir à mão não é desfeito); tarefa apagada pela pessoa não volta.
- Visível para todo usuário não restrito, como a aba Atividades. Para limitar a admin, basta `gate` no item da sidebar
  e `RequireAdmin` nas duas rotas.
- Sem login: `/dev/colaboradores` (só em DEV) busca por URL duas fixtures gitignored de `src/dev/fixtures/`:
  `colaboradores.json` (formato de `lerAbertas` mais `config`, `membrosDev`, `squadsDev`, `projetosDev` e `cargaDev` =
  resposta do motor por pessoa) e `colaboradores-concluidas.json` (`{ concluidas, recentes }`).
- Velocidade (Lighthouse mobile com o `psi-config.js`, build de produção com as rotas `/dev/*` ligadas, dados reais e
  gzip, 06/12/2026): visão do time 76, perfil 76 (LCP ~7 s simulado); sem login a rota cai no `/login`, 95. O teto de
  qualquer rota interna hoje é ~80: uma rota `/dev/*` que pinta só um parágrafo marca 80 (LCP 5,3 s) porque o pacote
  de entrada do app tem 1,1 MB (380 kB gzip, os dicionários pt/en inteiros entram nele). Passar de 90 depende de
  reduzir esse pacote, não desta tela.

#### Deep-link das seções do cliente

`/cliente/:id/:secao` abre direto numa seção. `src/lib/clientSections.js` traduz
`id da seção ↔ slug da URL` — **os ids não podem ser renomeados**: os que aparecem em
`portalModules.js` são chaves de `project_shares.permissions` (jsonb, lido por
`api/portal.js`), e renomear um revoga em silêncio a permissão de um cliente. O slug
existe para deixar a URL legível sem tocar no id.

`ClientProfile` recebe `section` + `onSectionChange` de `ProjectDetail`; sem essas props
cai em estado local, que é o que mantém o `/dev/hub` funcionando fora de rota. Slug
desconhecido redireciona pro hub. Ressalva: `pendingTool` (abrir uma tool específica de
Ferramentas vindo da Jornada) continua em estado local — refresh volta pra lista.

### Estado global — `AppContext`

Todo o estado da aplicação vive em `src/context/AppContext.jsx`. Ele expõe:

- `user` / `login` / `logout` / `loginWithGoogle` — autenticação via Supabase Auth; sessão gerenciada por JWT (Supabase). **Supabase é obrigatório** — não há fallback mock.
- `loadingAuth` — `true` até `getSession()` resolver; `RequireAuth` e `RequireAdmin` retornam `null` enquanto `true`, evitando redirect prematuro no callback OAuth (PKCE flow)
- `authError` — string de erro de autenticação; setada quando `SIGNED_IN` ocorre para um usuário sem perfil em `profiles`
- `projects` / `addProject` / `updateProject` / `deleteProject` — CRUD de projetos
- `squads` / `addSquad` / `updateSquad` / `deleteSquad` — CRUD de equipes (tabela `squads`)
- `teamMembers` — array de perfis do time com `disabled=false`, buscado da tabela `profiles`
- `loadingProjects` / `isSupabaseReady` — estado de sincronização com a nuvem

### Persistência e sincronização

- **Carga em duas fases (2026-10-28):** a carga inicial (`sbFetchLista`) traz só as colunas leves de
  `projects_v2` (`LISTA_COLS`), sem tabelas filhas: 108 kB em ~0,4 s, contra 8,8 MB em ~7 s quando tudo vinha de
  uma vez. As colunas pesadas (debriefing, kickoff, promessa, copy_aprovacoes, links…) e as tabelas filhas chegam
  por `carregarDetalhe(id)` (`sbFetchDetalhe`, ~0,7 s), chamado pelo `ProjectDetail`, que só monta o
  `ClientProfile` quando o projeto tem `_completo` (salvar a partir de um projeto incompleto apagaria o que não
  veio). Fora da página do cliente, nenhuma tela lê campos pesados; **coluna nova que a home ou outra lista precise
  ler entra em `LISTA_COLS`**. Projeto criado por `addProject` já nasce completo.
- **Cache local:** só a lista leve fica em `localStorage` (`rl_projects_lista_v1`, `aliviar()` tira as chaves de
  `CHAVES_DETALHE`); a home desenha o cache enquanto a nuvem responde. A chave antiga `rl_projects_v2` (o projeto
  inteiro, que passava da cota do navegador e não gravava) é apagada ao carregar.
- **Debounce:** `updateProject` tem debounce de 1s por `id` antes de escrever no Supabase (via `upsertTimers` ref).
  Desde 04/12/2026 (auditoria) os patches do intervalo são **acumulados** (`patchesPendentes`; antes só o último ia
  para o banco), as gravações de um projeto vão **uma de cada vez** (`filaGravacao`) e item novo de lista filha
  ganha id antes de entrar no estado (`comIds`). Falha ou conflito ao gravar aparece num aviso vermelho em qualquer
  tela (`avisoGravacao`, desenhado no `AppLayout`; textos `comum.gravacaoErro`/`gravacaoConflito`).
- **Tabelas filhas em lista** (personas, ofertas, criativos, google_ads, landing_pages, produtos, attachments): `gravarLista`
  grava **só os itens que mudaram desde a versão de onde a edição partiu** (`basePendente`; regra pura `mudancasDaLista` em
  `src/lib/gravarLista.js`, self-check `node scripts/gravar_lista.check.mjs`) e apaga só os ids que saíram dela. Até 18/12/2026
  ia a lista inteira, e a cópia velha de um item que um colega editou nesse meio tempo voltava por cima da edição dele
  (as tabelas filhas não têm realtime). Item novo ganha `created_at` na ordem do array; item alterado mantém o seu.
  Era delete de tudo + insert da cópia local, que apagava o que um colega criou depois de esta aba abrir e, com o
  insert falhando, deixava o projeto sem nada. `created_at` segue a ordem do array e a leitura ordena por ele.
  `campaign_plans` regrava a linha mais recente e só depois apaga as outras.
- **Central x link do cliente:** patch com `debriefing`, `lp_central`, `copy_aprovacoes` ou `crm_data` (`JSONB_CONCORRENTES`; o
  CRM entrou em 18/12/2026, e o `/crm/:token` do cliente também só grava na versão lida, senão relê e avisa) só
  grava se a linha ainda estiver no `updated_at` que a aba conhece (`maisNova(versoes, base)`); senão grava o resto do
  patch, fica com o JSONB do banco e avisa para refazer. As funções de aprovação (`anuncios-aprovacao`,
  `copy-aprovacao`) fazem o mesmo com `patchProjetoNaVersao` de `api/_http.js` e, no conflito, releem e decidem de novo.
- **Realtime x escrita local (18/12/2026):** o `UPDATE` aplica a linha do evento e põe por cima o que esta aba ainda não gravou
  (`patchesPendentes`), então o eco da leva anterior não devolve o campo ao texto velho enquanto a pessoa digita, e os eventos
  dos outros clientes nunca são descartados (até 18/12 `pendingWrites > 0` jogava todos fora). Evento com `errors` (linha acima de
  1 MB: o Supabase manda só os campos pequenos) é ignorado, senão zeraria `debriefing` e `links`. O `INSERT` pula id que já está no
  estado (eco do `addProject`). Fechar a aba com patch no debounce ou gravação em curso pergunta antes (`beforeunload`).
- **Realtime granular:** listener em `projects_v2` usa handlers separados por evento (`INSERT`/`UPDATE`/`DELETE`), atualizando apenas o registro afetado no state local. No `UPDATE` as chaves montadas das tabelas filhas (`CHAVES_RELACAO`) e o `_completo` ficam como estavam. Mudanças em tabelas filhas (personas, criativos, etc.) **não** disparam realtime — são refletidas apenas via escrita local imediata.
- **Aliases camelCase:** `assembleProject()` em AppContext expõe tanto os campos snake_case do DB quanto aliases camelCase (ex: `company_name` + `companyName`) para compatibilidade com os componentes existentes.

### Jornada de onboarding (`ProjectDetail`)

O onboarding segue 3 etapas obrigatórias em sequência, controladas por `completedSteps[]` dentro do projeto:

1. `roi` → `ROICalculator` — salva `roiCalc` + `roiResult`
2. `strategy` → `PersonaCreator` — salva `personas` (gerado via IA)
3. `oferta` → `OfertaMatadora` — salva `ofertaData` (gerado via IA)

Quando as 3 estão completas (`allDone`), a página renderiza diretamente `ClientProfile` (perfil consolidado). Etapas são desbloqueadas sequencialmente — a anterior precisa estar em `completedSteps` para habilitar a próxima.

### IA (Claude API)

- `src/lib/claude.js` — `streamClaude()` faz POST para `/api/anthropic` com SSE streaming; obtém o `access_token` da sessão Supabase e envia no header `Authorization: Bearer <token>`
- `api/anthropic.js` — Vercel Edge Function; valida o JWT do caller via `/auth/v1/user` do Supabase antes de prosseguir (retorna 401 se inválido); lê `process.env.ANTHROPIC_API_KEY` e faz proxy para `api.anthropic.com`; sanitiza o payload para aceitar apenas os campos esperados pela Anthropic API
- Contexto enviado à IA: texto + PDFs como blocos nativos `{ type: 'document' }` + imagens como `{ type: 'image' }` — ver `src/lib/buildContext.js`
- Renderização de output da IA: `react-markdown` + `rehype-sanitize` (sem `dangerouslySetInnerHTML`)
- Em desenvolvimento local, rode `vercel dev --listen 3000` e `npm run dev:api` e abra a porta 5173; o Vite puro (`npm run dev`) não serve `/api/*` e a IA não funcionará. **Não abra o app pela 3000** (medido em 18/12/2026, CLI 65 a 69): a cada pedido, até de um `.js`, o `vercel dev` relê o `vercel.json`, varre o projeto e recalcula as ~95 funções (~450 ms de processador), e o app pede ~1.200 arquivos ao abrir, então fica minutos a 100% com a tela em branco. O `dev:api` liga o `proxy` do `vite.config.js` (`API_PROXY`) só para `/api`. A pasta `.claude` (worktrees das sessões, ~30 mil arquivos) fica fora do vigia do Vite e do `.vercelignore`.

### Funções `/api/*` — helpers compartilhados (`api/_http.js`)

**Limite da Vercel:** o plano Hobby aceita 12 funções Node por deploy; as com `runtime: 'edge'` não contam (conferido em
15/12/2026: deploy com 12 Node e ~50 edge passou). São 8 Node: `ata-ia`, `atividades`, `calls-analise-public`,
`calls-metodologia`, `clarity`, `ext`, `tarefas-push` e `tarefas-sync` (o `clickup-webhook` saiu em 22/12/2026). Função nova nasce edge, salvo se
precisar de módulo do Node ou demorar mais de 25 s para começar a responder. A `clickup-proxy` foi apagada em 15/12/2026: a
aba Atividades do Dashboard de Tráfego lê as tarefas do VertaTask direto do Supabase (pasta ativa do projeto da conta,
todas as listas não arquivadas, cada tarefa abre em `/tarefas?tarefa=`).

Toda função importa de `./_http.js` em vez de redefinir: `json`/`jsonCors`/`jsonErr` (resposta
JSON; `jsonCors` para endpoints públicos, `NO_STORE` quando não pode ir pra CDN), `preflight()`
(OPTIONS), `getUser(req, apikey?)` (valida o JWT do Supabase e devolve `{ ok, jwt, user }` ou
`{ ok: false, message }`), `bearer(req)`, `sb(path, opts)` (PostgREST com a chave de serviço —
`prefer` padrão `return=representation`, `range`, `headers`), `patchProjetoNaVersao(projeto, patch)` (PATCH em
`projects_v2` só se o `updated_at` lido não mudou: `'ok' | 'conflito' | 'erro'`; quem lê um JSONB inteiro, muda
um item e regrava usa este) e `hmacHex`. Funciona no runtime
edge e no Node. No front, `src/lib/api.js` (`apiFetch`, `sessionToken`) é o único lugar que
monta o `Authorization: Bearer` das chamadas a `/api/*`.

### Supabase — Schema normalizado

`src/lib/supabase.js` — retorna `null` se as env vars não estiverem definidas. Exporta também helpers de Storage: `uploadFile`, `deleteFile`, `getSignedUrl`.

#### Tabela principal

- **`projects_v2`** — projetos com schema normalizado; UUID PK gerado via `crypto.randomUUID()` no browser antes do INSERT. Contém campos da empresa, contrato, equipe e serviços. Inclui `dashboard_url` (TEXT nullable) para link do Looker Studio editável inline no `ClientProfile`.
  - RLS admins: acessam todos os projetos — lido de `auth.jwt()->'app_metadata'->>'role' = 'admin'`
  - **Importante:** a role usa `app_metadata` (não `user_metadata`, que o próprio usuário escreve com `supabase.auth.updateUser`), para impedir autopromoção; `enrichUser()` no frontend também lê de `app_metadata.role`. As migrations `021`/`022` fizeram a troca só no repositório: até 09/11/2026 o banco ainda tinha 21 policies de admin lendo `user_metadata` (`projects_v2` e filhas, `produtos`, `squads`, `profiles_admin_write` e 4 do Storage). A `131` refez todas com `using` + `with check` em `app_metadata` e falha se sobrar alguma; **policy nova de admin usa `auth.jwt() -> 'app_metadata' ->> 'role'`**. Conferir: `select * from pg_policies where qual ilike '%user_metadata%' or with_check ilike '%user_metadata%'` (tem que voltar vazio).
  - RLS members — **acesso via squad** (migration `020`); role renomeada de `account` para `member` na migration `023`:
    - SELECT/UPDATE/DELETE/INSERT: via `is_squad_member(squad)` — função já existente no banco
    - INSERT também requer: `account_id = auth.uid()` (registra o autor)
    - Projetos sem squad atribuído (`squad IS NULL`) ficam invisíveis para members
  - `account_id` é apenas registro do criador — não controla mais o acesso de leitura/edição
- **`profiles`** — espelha os metadados do Auth; usada para listar membros do time no Dashboard e pela gestão de usuários
  - `foto_url` (migration 123): foto do ClickUp (`profilePicture` de `GET /team`, cruzada por `clickup_user_id`),
    regravada pela rodada diária do cron (`api/_clickup_fotos.js`; na hora: `node scripts/atualizar_fotos_clickup.mjs`).
    Desde 22/12/2026 a foto do Google vale mais: todo evento do add-on do Chat grava `chat.user.avatarUrl` (`fotoDoGoogle`,
    sem a silhueta padrão) e a rotina do ClickUp não troca uma foto do Google. Self-check `node scripts/fotos_perfil.check.mjs`.
  - **Sem o token do ClickUp (22/12/2026):** `api/tarefas-push.js` e `api/tarefas-sync.js` deixaram de responder 500 sem
    `CLICKUP_API_TOKEN`: o push só não esvazia a fila, e o sync (inclusive o cron diário) roda só a recorrência agendada, as
    notificações e os cards do Chat (`semClickup: true`). Desligar o ClickUp não para essas rotinas.
    `avatar` continua sendo as iniciais. O `Avatar` do VertaTask (`pessoaDoPerfil`/`pessoaExtra` em `src/lib/tarefas.js`),
    o `PessoaAvatar` (`src/components/UI/`) e os do Atividades mostram a foto e voltam às iniciais sem ela ou se a imagem falhar;
    `responsaveis_extra[].foto` vem da tarefa na sincronização.
  - RLS: leitura para qualquer autenticado (`profiles_select`); admins (`app_metadata.role = 'admin'`, migration 131) escrevem qualquer perfil (`profiles_admin_write`, `profiles_admin_insert`); cada usuário só escreve o próprio (`profiles_upsert`). Testado em 09/11/2026 com membro que pôs `role: 'admin'` no `user_metadata`: edita o próprio perfil, não edita o de mais ninguém e só vê os projetos dos seus squads. ⚠️ `profiles_upsert` ainda deixa a pessoa trocar `role`/`disabled` da própria linha; hoje nenhuma policy nem a API confia em `profiles.role` para autorizar, então não confie nela
- **`squads`** — entidades de equipe gerenciáveis; `members` é JSONB array `[{ profile_id, role }]`; `projects_v2.squad` referencia por UUID com `ON DELETE SET NULL`
  - RLS: leitura para qualquer autenticado; escrita apenas para admins

#### Tabelas filhas (FK `project_id → projects_v2(id) ON DELETE CASCADE`)

| Tabela | Cardinalidade | Chave patch no AppContext |
|---|---|---|
| `roi_calculators` | N por projeto | `roiCalc` + `roiResult` |
| `personas` | N por projeto | `personas` (array — upsert por id, `gravarLista`) |
| `ofertas` | 1 por projeto | `ofertaData` |
| `campaign_plans` | 1 por projeto (upsert da mais recente, apaga as outras) | `campaignPlan` |
| `resultados` | N por projeto | `resultados[0]?.data ?? {}` — coluna JSONB `data` adicionada na migration `017`; formato legado `{modelo, b2b, b2c}` preservado; colunas flat (leads, mql…) reservadas para Phase 5 |
| `criativos` | N por projeto | `creatives` (array — upsert por id, `gravarLista`) |
| `google_ads` | N por projeto | `googleAds` (array — upsert por id, `gravarLista`); entrada com `isDraft=true` persiste rascunho de configuração |
| `landing_pages` | N por projeto | `landingPages` (array — upsert por id, `gravarLista`) |
| `banco_midia` | 1:1 com projeto | `brandFotos` / `brandVideos` / `brandKit` |
| `estrategia` | 1:1 com projeto | `estrategia` |
| `estrategia_v2` | 1:1 com projeto | `estrategiaV2` |
| `attachments` | N por projeto | `attachments` (array — upsert por id, `gravarLista`) |
| `produtos` | N por projeto | `produtos` (array — `{ id, nome, tipo, answers }`) — tabela gerenciada pelo `ProdutoServicoModule` |

**Funil de e-commerce na Calculadora de ROI (2026-12-10, migrations 166 e 168, pedido do Matheus para a Bio Cosméticos):**
`roi_calculators.funil` = `leads` (padrão, Lead → MQL → SQL → Venda) ou `ecommerce` (Clique → Checkout iniciado → Pagamento
adicionado → Compra, taxas em `taxa_clique_checkout`/`taxa_checkout_pagamento`/`taxa_pagamento_compra`, camelCase
`taxaClique2Checkout`/`taxaCheckout2Pagamento`/`taxaPagamento2Compra`). **O carrinho saiu do funil na 168:** o "Adições ao
carrinho" do Meta conta cada item adicionado (Clique → Carrinho passava de 300% na Bio); as colunas antigas
(`taxa_clique_carrinho`…, `carrinho_target`, `cpc_target`, `checkout_target`) ficam na tabela e na view só para não quebrar
viewer em cache, o código não lê mais. Pagamento = evento AddPaymentInfo, coluna "Adições de informações de pagamento" do
coletor (`dashboard-api`, desde 10/12/2026). O seletor fica no card de taxas do `ROICalculator`; a conta é
`calcularResultadoRoi` (`funil: 'ecommerce'` no resultado, com `cpa` = mídia ÷ compras, `cpc`, `custoPorCheckout`,
`custoPorPagamento`). Na view `cpl_targets_public` o projeto e-commerce fica **sem `cpl_target` e `mql_target`** (as campanhas de
conversa/lead da conta não são julgadas por meta de compra) e ganha `cpa_target` (= `cac_target`), `cpc2_target`,
`checkout2_target`, `pagamento_target` e as taxas; mudou a conta num lado, mude no outro. No viewer, `ecomMetas` da conta: a
visão E-commerce do quadrante Performance abre por padrão e cada tile mostra a meta (verde/vermelho, `alvoTileHTML`): checkouts,
pagamentos, custo de cada um e as três taxas (Clique→Checkout, Checkout→Pagamento, Pagamento→Compra). A aba Parâmetros mostra o funil. **Na lista de contas (migration 167)** a linha Meta da conta e-commerce
conta só as **compras** (`Número de vendas`; `cfgFor` passa `convKeysDe` e `valorKey` ao `buildStats`), então Conv., CPL
(= custo por compra), Tx. Conv., Tend. 3d, Conversões ontem e o status são de compras; a célula mostra o valor das compras
embaixo e o Alvo compara o custo por compra com o CPA (Google e total: CPA sem comparar). O `dash_daily` ganhou `vendas` e
`valor_vendas` (= ROAS de vendas × investido, linha a linha; o coletor não traz o valor da compra). A rodada do coletor
preenche só os últimos 8 dias: projeto que vira e-commerce precisa de
`select dash_daily_preencher_vendas('<conta Meta>')` para o histórico. A chave do rollup no cache local virou `rollup@2`. Resumo do cliente, portal e PDFs
da calculadora também trocam o funil.
**Sem a etapa de pagamento (2026-12-21, migration 183, pedido do Matheus para a Agência Fábulla):** pixel que não manda o
AddPaymentInfo (a Fábulla tem 0 eventos; checkout e compra chegam) usa o seletor "Etapa de pagamento: Com | Sem" do card de taxas.
`roi_calculators.etapa_pagamento` (padrão `true`, camelCase `etapaPagamento`, helper `temEtapaPagamento`); com `false` o funil é
Clique → Checkout → Compra e a última taxa fica em `taxa_checkout_compra` (`taxaCheckout2Compra`, coluna do funil antigo da 166).
O resultado leva `etapaPagamento` e `pagamentosNecessarios`/`custoPorPagamento` nulos; a view devolve `etapa_pagamento` (nulo fora
do e-commerce), `pagamento_target` e as duas taxas de pagamento nulos, e `checkout2_target`/`cpc2_target` do funil de 3 etapas.
No viewer, `ecomMetas.semPagamento` troca os tiles de pagamento por Checkout→Compra (`checkoutToPurchase`, meta
`checkoutCompra`) e tira o pagamento da aba Parâmetros. Resumo, portal e PDFs escondem o pagamento quando `etapaPagamento === false`.
Fábulla gravada com 12,1% e 38,3% (média das campanhas de vendas do Meta de 22/09 a 21/12/2026) e histórico de compras preenchido.

**Orçamento do mês sincronizado (2026-11-14, `src/lib/orcamentoSync.js`):** o "Orçamento Total do Mês" da 1ª conta
do `campaign_plans` e o `media_orcamento` do 1º cenário da Calculadora de ROI são o mesmo número. `updateProject`
passa todo patch por `sincronizarOrcamento(projetoAntes, patch)`: mudou o orçamento de um lado (valor > 0 e
diferente do anterior), o mesmo patch leva `campaignPlan` ou `roiCalc` + `roiResult` + `roiCenarios[0]` para o
outro. Editar outro campo não sincroniza, então projeto já divergente fica assim até mexerem no orçamento. Plano
novo nasce com o orçamento do ROI e calculadora nova com o do plano. Escrita direta no banco (scripts, rotinas)
não passa por aqui: grave nos dois. A conta do resultado do ROI é `calcularResultadoRoi` (usada pelo `ROICalculator`).

#### `addProject` — ID externo

`addProject(data)` aceita `data.id` se fornecido; caso contrário gera um `crypto.randomUUID()` internamente. Isso permite que `NewOnboarding` gere o UUID antes de fazer o upload dos arquivos para o Storage, garantindo que o path `{projectId}/arquivo.ext` seja consistente com o projeto criado.

#### Padrão `answers` JSONB

Várias tabelas filhas (`ofertas`, `campaign_plans`, `criativos`, `google_ads`) armazenam o formulário do componente em uma coluna JSONB `answers` e o output da IA em `generated_content`. `assembleProject()` faz o merge: se `answers` for um objeto, espalha seus campos no nível raiz do objeto montado; caso contrário (row já flat), usa a row diretamente. Isso mantém compatibilidade com objetos gerados antes e depois da normalização.

#### Roteamento de patches em `updateProject`

`sbUpdateProjectV2(id, patch)` inspeciona as chaves do patch e roteia cada uma para a tabela correta. Campos de `projects_v2` são mapeados via `PROJECT_FIELD_MAP` (aceita tanto camelCase quanto snake_case). Campos não reconhecidos são ignorados silenciosamente (ex: `progress`, que é derivado de `completedSteps`).

#### Supabase Storage — buckets

| Bucket | Acesso | Uso |
|---|---|---|
| `project-docs` | privado | `raio_x` e `sla` do onboarding — path salvo em `raio_x_file_url` / `sla_file_url`; visualização via URL assinada em `ClientProfile` |
| `brand-media` | privado | fotos e vídeos do banco de mídia (pendente Phase 5) |
| `brand-logos` | privado | logotipo da marca |
| `attachments` | privado | uploads avulsos do `AnexosModule` (base64 ainda; pendente Phase 5) |

Path convention: `{projectId}/{filename}`. Storage policies espelham as RLS das tabelas filhas.

### Autenticação (Supabase Auth)

- `login(email, password)` → `supabase.auth.signInWithPassword()`
- `loginWithGoogle()` → `supabase.auth.signInWithOAuth({ provider: 'google' })` — redireciona e volta com sessão
- `logout()` → `supabase.auth.signOut()`
- Sessão restaurada no mount via `getSession()` e mantida em sync via `onAuthStateChange()`
- Nome, avatar e role do usuário vêm de `user_metadata` no Supabase Auth (campo `raw_user_meta_data`)
- `syncProfileIfExists(authUser)` — chamada a cada `SIGNED_IN`; consulta `profiles` por `id`; se não encontrar, faz `signOut()` e seta `authError`; se encontrar, atualiza `name`/`email`/`avatar` (não altera `role`)
- `loadingAuth` previne que `RequireAuth` redirecione antes do PKCE code exchange completar
- Os 6 usuários do time já estão criados no projeto Supabase — não é necessário recriar
- **Configuração ao usar em novo ambiente:**
  - Authentication → Providers → Google: habilitar e configurar Client ID/Secret
  - Supabase → Authentication → Redirect URLs: adicionar URL raiz **e** wildcard (ex: `http://localhost:3000` e `http://localhost:3000/**`)
  - Google Cloud Console → OAuth Client → URIs de redirecionamento: `https://<projeto>.supabase.co/auth/v1/callback`

### ClientProfile — layout e funcionalidades

`src/pages/ClientProfile.jsx` — renderizado quando `allDone` no onboarding. Layout com sidebar de navegação + painel principal:

- **Header:** nome da empresa, squad badge com dropdown de atribuição, botão "Dashboard" que abre `dashboard_url` (Looker Studio) em nova aba; ícone de lápis para editar o URL inline (confirmar com Enter/✓, cancelar com Esc/✕); quando vazio, exibe "Adicionar Dashboard"
- **Módulos:** pelo menu da página (`MenuCliente`, ver "Página do cliente" abaixo)
- **Toast:** notificação bottom-right com `CheckCircle2` verde e auto-dismiss em 2.8s presente em todos os handlers de save

**Dados do cliente (`dados`, redesign de 17/12/2026, pedido do Matheus):** `src/components/DadosCliente/`. Ordem: Escopo
contratado (`EscopoContratado`: uma linha por serviço, agrupada em Mídia paga / Produção / Estratégia e outros; mídia mostra as
contas vinculadas do canal e fica âmbar sem conta; produção mostra a quantidade com o período e fica âmbar sem quantidade),
Contrato (com Raio-X e SLA), Empresa e contatos, Contexto comercial; Observações (salvam sozinhas); na lateral, "Cadastro N de M" com o que falta
e o link do Formulário do cliente (`/client/:token`, questionário de produto e persona). Cada bloco se edita no
lugar (`EditarDados` com `bloco`, que grava só os campos do bloco). **Período do entregável** = `services_data[id].periodo`
(`mes` | `contrato`; sem a chave, landing page é por contrato e o resto por mês, `periodoDe`). Desmarcar um serviço no escopo
apaga as quantidades dele. Regras puras em `src/lib/escopoContratado.js` (self-check `node scripts/escopo_contratado.check.mjs`).
Nesta seção o painel "Informações do projeto" da coluna esquerda some (repetia a página).

**Produto / Serviço (`produtos`) e Personas (`icp`), redesign de 23/12/2026, pedido do Matheus:** as duas telas são a mesma base,
`src/components/Fichas/` (`FichasModulo`: uma ficha aberta por vez, trocada pelo `TrocaItem` do cabeçalho (a lista lateral saiu no mesmo dia), com as abas Briefing | Perfil e Respostas;
`Respostas`: leitura agrupada por assunto, clicar abre a edição; `Leitura`: texto contínuo com índice). `ProdutoServicoModule` e
`PersonaCreator` só têm as perguntas (`QUESTIONS`, lidas também pelo portal), os grupos, o prompt e um `CFG`. Tudo grava sozinho,
sem botão Salvar, e **sempre por `updateProject(id, (projeto) => patch)`**: a função recebe a versão mais nova, então o texto da IA
que chega depois não desfaz o que foi digitado no meio (até 23/12 gerar o briefing apagava e reinseria todos os produtos com ids
novos, soltando as landing pages). "Gerar de novo" só troca o texto quando a pessoa escolhe. O perfil da persona se edita por seção
(`src/lib/perfilPersona.js`, self-check `node scripts/perfil_persona.check.mjs`): o texto gravado mantém o formato que o Criativos
com IA lê por regex ("PRINCIPAIS DORES", "- Dor:", "- Nome:"). Sem login: `/dev/hub?secao=produtos` e `?secao=icp`.

### Lab. Meta Ads (`MetaLabModule`)

- Protocolo de testes em 3 fases sequenciais para campanhas Meta/Facebook, controlado por orçamento diário fixo (R$35/dia padrão):
  - **Fase 01 — Teste de Criativos** (Dias 1–7): testa 11 criativos, seleciona top 3 por CPL ou CTR
  - **Fase 02 — Teste de Públicos** (Dias 8–14): testa 5 públicos (Lookalikes, Interesses, Quentes, Regionais, Demográficos), seleciona top 3
  - **Fase 03 — Teste de Ganchos** (Dias 15–21): com criativo e público campeões
- Tipos de audiência suportados: `remarketing`, `lookalike`, `interesses`
- Persistido via `updateProject(id, { metaLabBudget })` — campo `metaLabBudget` em `projects_v2`
- Sidebar badge de preenchimento: `!!project.metaLabBudget`

### Criar campanha no Meta (`CriarCampanhaModule`, `/cliente/:id/criar-campanha`, 2026-12-10)

Passo a passo dentro do cliente (menu Planejamento, selo beta) que sobe campanha, conjuntos e anúncios no Meta
sem abrir o Gerenciador. Pedido do Matheus em 10/12/2026: "qualquer pessoa consegue criar".

- **Passos:** Objetivo (6: leads na LP, formulário do Meta, WhatsApp, vendas, tráfego, visualização de vídeo, com a
  etapa do funil e o nome do Playbook Nomenclatura, nunca `AF_`) → Ativos (página, Instagram, pixel + evento, formulário,
  WhatsApp, link; puxados da conta vinculada) → Verba e conjuntos (CBO/ABO; **regra do playbook: cada conjunto precisa de
  ≥ 2× o custo ideal por dia**, custo ideal = CPL ou CPA da Calculadora de ROI; topo usa um piso fixo, R$ 20 editável; um
  conjunto por ângulo: Dor, Problema, Solução, Produto, Oferta, Promessa, os que cabem vêm marcados) → Público (Advantage+,
  interesses com busca, públicos da conta, exclusões) → Onde aparece (Advantage+ ou manual) → Região e idade (busca de
  estado/cidade com raio, gênero, estimativa de alcance) → Criativos (link do Drive por conjunto, cada imagem/vídeo vira um
  anúncio `AAAA-MM-DD_Imagem|Video_Angulo[n]`) → Revisão e verba.
- **Quem sobe: o gestor de tráfego do Escritório (desde 10/12/2026, migration 171, pedido do Matheus).** O botão
  principal do último passo é "Enviar para o gestor subir": grava em `campanhas_meta_criadas` uma linha `status =
  'pedido'` com o `plano` (campanha pré-estruturada, `montarPlano` em `src/lib/criarCampanha.js`: conta, nome, verba,
  ativos com os nomes, segmentação, conjuntos com cada anúncio = arquivo do Drive + textos + CTA, e a regra de verba
  usada) e `pedido_por`. No Escritório dos Agentes, o runner cria a cada minuto uma tarefa do `gestor-trafego` por
  pedido novo (`gestor_tarefa_id`), e o agente usa `campanha_pedido_ler` (plano + conferência: `problemas` que o Meta
  recusaria, `avisos` de playbook e copy, pastas do Drive ainda abertas), `campanha_pedido_simular` (valida
  no Meta sem criar), `campanha_pedido_subir` (sobe pausada; **passa pelo cartão de aprovação do Matheus no Escritório**,
  porque criar campanha é "exige aprovação" nos guardrails, e liberar sem cartão é decisão dele) e
  `campanha_pedido_devolver` (status `devolvida` com o motivo em `gestor_nota`). Código em `Escritorio dos Agentes/lib/campanhasMeta.mjs`, que importa `api/_meta_campanha_core.js` do
  clone da main do motor de otimizações (`CAMPANHA_CORE_DIR` troca, para testar uma branch). Travas lá: só o
  `gestor-trafego`, a conta precisa estar vinculada ao cliente em `dashboard_accounts` e fora da lista somente leitura,
  e a troca `pedido → criando` é condicional (um pedido sobe uma vez). O andamento vai para `gestor_log` e `criados`; o
  histórico da tela relê a cada 15 s enquanto houver pedido na fila ou subindo e mostra a nota do gestor. "Prefiro subir
  eu mesmo agora" continua subindo pela tela. **Mudou o formato do `plano`, mude `montarPlano`, `conferirPlano`/
  `executarPlano` e o Escritório juntos.**
- **Núcleo compartilhado `api/_meta_campanha_core.js`:** `graph`, Drive (`listarDrive`, `urlDownloadDrive`), corpos
  (`corpoCampanha`/`corpoConjunto`/`specDoCriativo`), `subirMidia`, `statusVideo`, `criarCampanhaMeta`/`criarConjuntoMeta`/
  `criarAnuncioMeta`, `conferirPlano` e `executarPlano`. Roda no edge e no Node; mensagens em português, e a função da
  tela traduz pelo `codigo` do `ErroCampanha`.
- **Ligar pelo histórico:** campanha `pausada` (subida pelo gestor ou pela tela) ganha "Revisar verba e ligar", que abre o
  mesmo painel de verba da Calculadora de ROI com a verba do plano e liga pela `acao=ativar`.
- **Segurança:** a campanha nasce **PAUSADA** (conjuntos e anúncios ativos dentro, então já passam pela revisão do Meta e
  nada gasta). Ligar é um segundo botão, com caixa de confirmação: `acao=ativar` reduz as campanhas marcadas e liga a nova.
  Só reduz (nunca aumenta), confere que cada id é da conta, e toda escrita confere que a conta está vinculada ao projeto
  (`dashboard_accounts_public` com o JWT de quem chama) e fora da lista somente leitura (`SOMENTE_LEITURA`).
- **Verba pela Calculadora de ROI** (`calcularRemanejamento` em `src/lib/criarCampanha.js`), tudo em valor no cartão como o
  Pace: ideal/dia = (orçamento do mês − gasto no mês) ÷ dias que faltam; rodando hoje = orçamento configurado no Meta
  (todas as contas do cliente, `/api/campaign-budgets`) × (1 + imposto) + Google. O excesso sai das campanhas ativas da
  conta escolhida que estiverem marcadas, proporcional à verba (CBO na campanha, ABO em cada conjunto), piso R$ 6. Se nem
  reduzindo cabe, o botão de ativar fica travado e a tela diz até quanto a campanha nova cabe sem mexer em nada. O Google
  não é alterado.
- **API `api/meta-campanha.js`** (edge): `contexto` (contas do projeto casadas por nome com `me/adaccounts` dos tokens
  `META_TOKEN`/`META_TOKEN_CICAL`/`META_TOKENS_EXTRA`, cache de 5 min; página, Instagram, pixels por último evento, eventos
  usados, formulários tirados dos anúncios da conta (listar os da página pede token de página), WhatsApp dos conjuntos,
  públicos e campanhas ativas com verba), `busca` (interesse/local), `alcance` (`delivery_estimate`), `drive` (lista a pasta
  pelo `embeddedfolderview`, sem chave; link fechado = erro claro), `midia` (imagem: baixa do Drive e manda em base64 para
  `adimages`; vídeo: o Meta baixa direto do Drive por `file_url`, e a tela espera `acao=video` ficar pronto, até 10 min),
  `campanha`, `conjunto`, `anuncio` (UTMs em `url_tags`), `ativar`. Os corpos são `corpoCampanha`/`corpoConjunto`/
  `specDoCriativo` (exportados para teste). Targeting em `montarTargeting` (Advantage+ com `targeting_automation`
  explícito, idade mínima real até 25 e a faixa como `age_range`).
- **Registro:** `campanhas_meta_criadas` (migration 170: escolhas, ids criados, remanejamento, status criando/pausada/ativa/
  erro, quem criou e quem ativou); a tela lista as 8 últimas do cliente com link para o Gerenciador.
- **Testado em 10/12/2026** com a conta Matheus Business (Verta), só leitura e `execution_options=validate_only`: contexto,
  busca, alcance, Drive (pasta com imagens, com vídeos, arquivo não aceito, link fechado) e os corpos de campanha (6
  objetivos × CBO/ABO), conjunto (5 variações) e criativo (site, formulário, WhatsApp) aceitos pelo Meta. Nenhuma campanha
  real criada; a tela não foi aberta no navegador (sem vaga de servidor local na hora).
  O caminho do gestor foi testado no mesmo dia com um pedido de teste da Verta (apagado depois): fila, leitura com a
  conferência (avisou travessão no texto, pastas do Drive ok), simulação aceita pelo Meta, recusa para outro agente, para
  conta de outro cliente e para pedido já devolvido. Nenhuma subida real.

### Central de anúncios (`debriefing`, etapas desde 17/12/2026, pedido do Matheus)

`src/components/Debriefing/DebriefingModule.jsx`. No lugar das abas "Design pronto / Ads para aprovação" e da coluna Status,
uma barra de etapas em três fases: Roteiro (revisão, com o cliente, ajustar), Peça (produzir, pronta, com o cliente,
ajustar) e Veiculação (subir, no ar, encerrados). **A etapa é calculada do anúncio** (`etapaDoAnuncio` em
`src/lib/etapasCentral.js`, self-check `node scripts/etapas_central.check.mjs`): `status` em andamento/finalizado, peça (link,
anexo ou `arquivos`) com `aprovacao`, ou roteiro com `copyAprovacao`; nada novo é gravado. Mudou como uma etapa é lida, mude a
regra lá. A lista mostra só a etapa escolhida (abre na primeira que é a vez do time), agrupada por semana, com nome, gancho do
roteiro (`ganchoDoRoteiro`; na etapa Ajustar, o motivo), a etapa do funil escrita no roteiro (`funilDoRoteiro`; sem ela, o
`funilId`), há quanto tempo está ali (`desdeQuando`) e o próximo passo como botão (revisar, copiar link, enviar a peça ao
cliente, marcar no ar, encerrar). **Revisão é uma etapa só** (18/12/2026, pedido do Matheus): roteiro sem leva e roteiro numa leva
esperando o time. "Revisar" (linha, semana ou seleção) abre `/revisao-copy/<token>` em outra aba; sem leva, cria uma na hora
(`montarEnvioDeLeva`, nome de `nomeSugerido`) e abre depois de 3 s, para a gravação chegar ao banco. O modal de levas
(`CentralAprovacaoModal`: leva com nome próprio, links, apagar) ficou no menu "⋯" › Levas de revisão. Mês, tipo, funil e pasta são filtros (a pasta deixou de ser grupo; renomear pasta saiu).
**Painel do anúncio (fase 2, 18/12/2026):** clicar na linha abre `PainelAnuncio.jsx` (`Modal tipo="lado"`): peça (miniaturas, abre
no `AnexoPreview`), roteiro em leitura separado em Gancho, Mensagem e CTA (`secoesDoRoteiro`: começa no primeiro rótulo GANCHO e
ignora linha do cabeçalho com dois rótulos, como "**Mensagem:** Prova · **Gancho:** Dilema"; conferido em 18/12 com os 2.376
roteiros: 2.219 separados), "Ver o roteiro inteiro" (com o texto original quando o cliente editou), "Editar roteiro" no
`MarkdownEditor` (só fora de leva: o texto numa leva muda pela revisão), andamento (`andamentoDoAnuncio`, só o que ficou gravado) e o
próximo passo no rodapé. **Edição no painel (18/12/2026, pedido do Matheus):** o formulário `DebriefingAdModal` saiu; nome
(com "Sugerir") e tipo ficam no topo, a peça é uma área só (soltar arquivos, escolher ou colar o link do Drive, formato por arquivo,
ordem no carrossel) e Detalhes juntam pasta, data, campanha, tipo de funil e "Destino e briefing" (a `observacao`, onde o agente
escreve o destino). Cada bloco grava sozinho (`updateAd` aceita função do anúncio atual e lê a Central por ref, porque o upload
demora). Peça nova num anúncio com a peça reprovada vira a versão seguinte (`novaVersao`: a atual vai para `versionHistory` e a
aprovação zera; o botão "Criar versão 2" nunca tinha sido usado). O status deixou de ser escolhido à mão: anda pelos botões do
próximo passo, e "Voltar para …" no andamento desfaz um passo (`voltaDaEtapa`: encerrado → no ar → subir; peça com o cliente ou aprovada → pronta, apagando o envio ou a aprovação; roteiro numa leva → Revisão, tirando-o da leva, e a leva vazia some). Roteiro aprovado ou reprovado e peça reprovada não voltam; o resultado do encerrado é opcional. "Novo anúncio" (`NovoAnuncioModal`)
pede tipo, nome e se começa pelo roteiro (status `rascunho`, etapa Revisão, abre com o editor) ou pela peça. Tipos, campanhas e o
nome sugerido ficaram em `anuncioDados.js`. O aviso flutuante `PendingAdsBanner`
conta a etapa "Subir" e some dentro da Central. Números de 17/12/2026: 2.702 anúncios em 51 clientes, 2.311 roteiros sem peça.

### Central de LPs (`lpcentral`, páginas com tráfego desde 18/12/2026, pedido do Matheus)

`src/components/LPCentral/LPCentralModule.jsx`. **Toda página que recebeu anúncio nos últimos `DIAS_JANELA` (90) dias entra na
lista sozinha, calculada na hora**: nada é gravado até alguém editar (a Nomus tem 805 páginas no Google por causa da PMax, e a
Central tinha 5 LPs cadastradas em 3 clientes). Fontes, pelo `useLpsTrafego(projectId)`: Google = canal `google_pages` do
`/api/dash-data`; Meta = linhas de anúncio com clique no link + o link do criativo por `/api/meta-pages` (uma chamada por
abertura, até 600 anúncios; o maior cliente tem 136). Contas ocultas ficam de fora; um canal que falha não esconde o outro.
Regras puras em `src/lib/lpsTrafego.js` (self-check `node scripts/lps_trafego.check.mjs`): mesma página = domínio + caminho, sem
www, query nem barra no fim (`chaveDaPagina`, a regra do `paginaDoLink` do viewer; mudou um, mude o outro); WhatsApp, Instagram
e Facebook não são página. O cadastro (`lp_central.lps[]`) casa com o tráfego pela chave. **A etapa é calculada**
(`etapaDaLp`), e o tráfego manda: No ar = tráfego nos últimos 7 dias; Paradas = tráfego na janela e parou, ou status
`desativada`; sem tráfego, Em produção → Com o cliente → Ajustar pela aprovação, e Pronta = aprovada ou status `no_ar`. Tela no
modelo da Central de anúncios: barra de etapas, lista por gasto com o próximo passo e `PainelLp.jsx` (`Modal tipo="lado"`:
tráfego por canal, nome, link, funil, status, observação e aprovação, cada campo grava ao sair). Editar uma página que só existia
pelo tráfego a grava no cadastro (`origem: 'trafego'`), e aí ela aparece no portal de quem tem o módulo. "Nova landing page" segue
no `LPCentralModal`. Página que saiu da janela de 90 dias e nunca foi editada some da lista. Sem login:
`/dev/hub?secao=lpcentral` (`window.__DEV_HUB.lpsTrafego`). Não testado com dados reais logado.

### Aprovação de copy pelo cliente (`/aprovacao-copy/:token`)

Ponte entre "Criativos com IA" e a Central de anúncios (`DebriefingModule`). Formato dos
objetos vive em `src/lib/copyLevas.js` (única fonte da verdade). Fluxo:

1. O gestor escolhe criativos de uma geração no `CopyAprovacaoModal` e cria uma **leva**
   com token próprio (`projects_v2.copy_aprovacoes.levas[]`, migration 077). No mesmo patch,
   cada copy vira um anúncio rascunho em `debriefing.ads[]` com `copyAprovacao.status =
   'pendente'` (etapa Roteiro › Com o cliente).
2. O cliente decide no link, sem login (`src/pages/AprovacaoCopyPublico.jsx` →
   `api/copy-aprovacao.js`, edge, chave de serviço). Cada item aceita **uma** decisão (409 na
   segunda). Reprovar exige `motivo` + `sugestao`.
3. **Aprovar com alterações:** o cliente edita o texto no link e aprova (`decision:
   'aprovado'` + `conteudo` diferente do enviado). O texto dele vira a copy do item e do
   anúncio; o original fica em `item.conteudoOriginal` / `copyAprovacao.copyOriginal`, e
   `aprovacao.editado = true` acende o selo "c/ alterações" no modal da leva, na Central e
   no modal do anúncio. Texto igual ao enviado = aprovação simples; vazio = 400.
4. Aprovado → anúncio em `aprovado_edicao` (fila do designer). Reprovado → volta a
   `rascunho` com motivo/sugestão à vista. Reenvio reaproveita o mesmo anúncio; copy já
   aprovada nunca é reescrita pelo reenvio.
5. **Revisão interna (levas da Central, 2026-11-03):** na etapa Roteiro › Revisão da Central, as
   copies sem peça vão numa leva com `revisaoInterna: true` ("Revisar" da linha, da semana ou da
   seleção, ou o modal `CentralAprovacaoModal` no menu "⋯"). Antes do cliente, alguém do time
   decide cada texto em `/revisao-copy/:token` (mesmo token da leva, `RequireAuth`; a página é a
   `AprovacaoCopyPublico` com `modo="interno"` e a API exige JWT de perfil ativo em `profiles`).
   Aprovar libera no link do cliente (o anúncio passa de `copyAprovacao.status = 'revisao'` para
   `'pendente'`, com `revisao.por`); editar e liberar troca o texto antes de o cliente ver
   (`copyAntesDaRevisao`); reprovar pede só o motivo e deixa `'reprovado_interno'`, que pode ir numa
   leva nova. O GET do cliente só devolve itens com `revisao.status = 'aprovado'` (mais `emRevisao`
   para o aviso) e o POST dele recusa o resto com 403. Levas sem `revisaoInterna` (as antigas e as do
   Criativos com IA) continuam indo direto pro cliente. Copy sem peça nunca vai pro `/aprovacao/:token`. Helpers em `copyLevas.js`: `podeIrPraRevisao`,
   `copyEmLeva`, `resumoDaLeva`, `linkDaRevisao`.
6. **O cliente não vê o cabeçalho do roteiro (2026-11-03):** a copy dos roteiros da Central começa com
   material do time (`# ROT08 · Fundo · Gancho: … · Mensagem: …`, Quem, Quando e a tabela de O quê). O GET
   do cliente corta tudo antes do rótulo `GANCHO` (`copyParaCliente` em `src/lib/copyParaCliente.js`,
   também importado pela API), o que vale para o texto na tela, o Copiar e o PDF. O "Editar e aprovar" do
   cliente compara com esse texto e grava o cabeçalho de volta na frente (`juntarCopy`), então a copy do
   anúncio continua inteira. Copy sem o rótulo (estáticos) passa como está. Na revisão interna o cabeçalho
   aparece num quadro "Só o time vê".

Não confundir com `/aprovacao/:token` (`api/anuncios-aprovacao.js`): lá o cliente aprova a
**peça pronta** e landing pages, usando o `client_share_token` do projeto.

### Ata de reunião pela IA e busca do Meet (2026-12-14, migrations 176 a 179)

Ata simplificada: Resumo, Decisões, Atenção e Próximos passos (`next_actions`: `lado` agencia | cliente, `responsaveis`
ids do time, `owner` em texto, `due_date`, `tarefa_id`), mais o retrato dos números (`template.retrato`,
`src/lib/retratoAta.js`). Seções antigas só aparecem nas atas que as preencheram.
- **IA:** `api/_ata_ia.js` (prompt, schema, `paraAta`; `claude-sonnet-5-5` por `claudeJson`, ~6 s) e `api/ata-ia.js`
  (`gerar`, `pendentes`, `vincular`, `ignorar`). No editor, "Preencher com IA" recebe a transcrição colada ou em arquivo,
  preenche só o vazio e soma os passos; ao salvar grava a transcrição em `meeting_transcricoes` (nunca em
  `meeting_minutes`: o portal lê `select=*`). `ia.mudancas` = o que conferir no cadastro (a IA não grava nada).
  Desde 16/12/2026 cada passo traz também descrição, tipo, departamento, prioridade (só se dita) e subtarefas (só se listadas), em `tarefa`. Sem
  ninguém citado, o responsável é quem o squad pôs no departamento (`pessoaDoDepartamento` em `src/lib/tiposTarefa.js`, sem imports, usado também
  pela `/api`); nome citado e não reconhecido fica vazio. Vencimento não dito nunca é chutado.
- **Transferir para outro cliente (2026-12-16, pedido do Matheus):** link ao lado do nome do cliente na ata (`TransferirAta.jsx`) → ação `transferir`
  de `api/ata-ia.js` (`api/_ata_transferir.js`; basta acesso à ata: o destino pode ser de outro squad, e por isso a lista vem da ação `clientes`; sem acesso a ele a pessoa é avisada de que deixa de ver a ata). Vão junto a transcrição e a linha de `meet_reunioes`; o
  retrato é refeito, o `share_token` é zerado (o link podia estar com o cliente errado), os rascunhos perdem lista, status e relações, e o
  responsável que era só o do squad antigo vira o do novo. Tarefa já criada continua no cliente antigo. O domínio aprendido passa para o cliente
  novo (`ajustarDominios`). Salvar numa aba antiga não traz a ata de volta (`gravar` confere o `project_id`).
- **Ata de mais de um projeto (2026-12-16, migration 179, pedido do Matheus):** stakeholder com vários projetos numa reunião só. É **uma** ata:
  `project_id` é o principal (retrato dos números, portal) e `outros_projetos uuid[]` os demais; aparece em Reuniões de todos, só para o time
  (RLS `ata_do_meu_squad`: basta ser do squad de um deles, e a transcrição segue a ata). Consulta de atas por cliente usa
  `or=(project_id.eq.X,outros_projetos.cs.{X})`; **no portal, só `project_id`**. "Também é de outro projeto" na ata (`ProjetosDaAta.jsx`) → ação
  `projetos`. Com mais de um projeto, cada próximo passo ganha a coluna Projeto, que só troca a lista (`tarefa.lista_id`): é a lista que diz
  para qual projeto a tarefa vai, e a de um projeto tirado da ata volta para a Geral do principal (`tarefaDoPasso` com `listas`).
- **De qual cliente é a reunião** (`clientesDaReuniao` em `api/_meet.js`): os projetos citados no título, na ordem (dois = ata dos dois; o nome vale
  sem o parêntese e sem LTDA); sem nenhum, o domínio do convidado, se for de um projeto só. `meet_dominios` aceita vários projetos por domínio:
  o grupo do stakeholder, que sem título claro vira `sem_cliente` e a pessoa marca os projetos na tela. Quem ensina é a escolha na tela
  (`ajustarDominios`): domínio só de clientes de fora da mudança, ou de algum que a pessoa não gere, não é mexido.
- **Tela (2026-12-15, pedido do Matheus):** a lista é uma tabela (`src/components/Atas/AtasTabela.jsx`: data, reunião, participantes,
  links, tarefas aprovadas), da mais recente para a mais antiga; clicar abre a ata, que já é editável (`MinuteEditor`, não há mais tela só de
  leitura). Os campos travam enquanto grava e sair com mudança não salva pergunta antes.
- **Sem assinaturas (2026-12-15):** saíram as três assinaturas, as ciências do cliente e a trava de edição; `/ata/:token` é só leitura e
  `api/meeting-minute.js` só responde GET. `internal_signatures`, `client_signature` e `client_acknowledgements` ficaram no banco, sem uso.
- **Sem status (2026-12-16, pedido do Matheus):** a ata da IA nasce igual às outras: aparece na hora no portal de quem tem o módulo `atas` e pode
  ser compartilhada. O link público continua só existindo depois do "Compartilhar". A coluna `status` ficou no banco, sem uso.
- **Layout da ata (2026-12-15, pedido do Matheus):** uma coluna só: título, data, pessoas e links; Resumo, Decisões e Atenção; "Conferir no
  cadastro"; anotações do Gemini; números; Próximos passos. "Preencher com IA" e "Transcrição" são botões da barra do topo e abrem em `Modal`
  (montados fora da barra: o `backdrop-blur` dela prenderia a janela). Os textos leem como página e viram campo ao passar o mouse
  (`TEXTO_LIVRE`, altura por `field-sizing`).
- **Próximo passo = rascunho de tarefa** (`src/components/Atas/TarefasDaAta.jsx`, 2026-12-15, pedido do Matheus): a mesma `ListaView`
  do VertaTask e, ao clicar, o mesmo painel lateral da tarefa nova (`NovaTarefaPanel` com `onMudar`: mostra também a
  dificuldade). O passo guarda `title`/`owner`/`due_date`/`lado`/`responsaveis`, que o cliente lê, e **todo o resto em `tarefa`**, que é
  interno: `passosPublicos` (`api/_ata_publica.js`) tira essa chave do link público e do portal. Ida e volta em `tarefaDoPasso` e
  `editarPasso` (`src/lib/atasTarefas.js`); campo novo da tarefa entra em `tarefa`, nunca solto no passo. Anexos, comentários e timer só
  existem depois de criada, como na tarefa nova do VertaTask.
- **Aprovar** (linha, painel, "Aprovar selecionadas" ou "Aprovar todas", que pula os `done` das atas antigas): sem
  nome, responsável ou vencimento (`camposFaltando`) nada é criado, nem as completas do grupo, e um aviso lista o que falta em cada uma.
  Salvar a ata com passo incompleto continua liberado. `criarTarefasDaAta` grava o que está na tela e cria a tarefa (com subtarefas e relações)
  pelo `criarTarefa` do `useTarefas`, na lista escolhida (padrão: Geral), com a descrição terminando no link da ata. Passo do cliente
  já vem com o usuário Cliente de responsável. Passo com `tarefa_id` fica só para leitura, com o link para o VertaTask.
- **Anotações do Gemini na íntegra, sem IA** (16/12/2026, pedido do Matheus): havendo anotações, a ata é elas, mesmo com transcrição
  (`api/_ata_anotacoes.js`, puro): texto em Resumo, seção Decisões no campo dela e cada "Próximas etapas" vira um próximo passo com o texto e
  o responsável do documento, sem vencimento (o Gemini não dá data). Nome que não é do time = passo do cliente; o time é reconhecido pelo nome
  do perfil ou do e-mail. A IA só escreve a ata de reunião que tem apenas transcrição. `ia.fonte` = `anotacoes` | `transcricao`.
- **Histórico** (`GET /api/ata-ia?historico=listar&dias=365`, depois `?historico=gerar` até `aguardando` zerar, uma chamada por vez, com o
  `CRON_SECRET`): reuniões encerradas há mais de 48 h, que a busca de 10 min não olha. Até 30 dias pela Meet API; antes disso, pelos documentos
  anexados ao evento da Agenda de quem organizou (`conferencia` = `agenda/<id do evento>`). Não manda mensagem no Google Chat. Entre listar e
  gerar, confira os clientes em `meet_reunioes` e ensine os domínios em `meet_dominios`.
- **Busca do Meet** (`api/_meet.js`, `api/_meet_varrer.js`, a cada 10 min pelo pg_cron da 177, que chama `GET /api/ata-ia`;
  o plano Hobby só aceita **12 funções Node** por deploy e hoje são 9; as edge não contam): a conta de serviço do
  `GCHAT_SA_KEY` age como cada pessoa com `google_chat_id` (delegação para o domínio, escopos `ESCOPOS_MEET`, só leitura),
  lista as reuniões que ela organizou, espera a transcrição ficar `FILE_GENERATED` (sem transcrição, usa as anotações do Gemini,
  `smartNotes` + Docs API com token e escopo próprios, `ESCOPO_ANOTACOES` = `documents.readonly`, porque o `drive.meet.readonly` dá 403 nesses
  documentos; sem acesso = `sem_transcricao` com `erro` `anotacoes_sem_acesso`), guarda os links (vídeo em `recording_url`, documentos em
  `ia.documentos`, só para o time) e o texto das anotações (`meeting_transcricoes.anotacoes`, migration 178),
  esperando até 2 h se a gravação ou as anotações ainda estão sendo geradas (`completarLinks` preenche os links das atas das últimas 48 h que não têm), acha o cliente (título do
  evento, senão o domínio aprendido em `meet_dominios`; ver acima) e cria a ata, avisando no **grupo do
  cliente no Google Chat** (16/12/2026, pedido do Matheus; `grupoDoCliente` em `api/_meet.js`: o grupo vinculado em Cliente › Links, e só sem vínculo o nome do grupo pela regra do título,
  entre os grupos em que o app está, e só sem nenhum o espaço de `gworkspace_espacos`, se o nome dele não for de outro cliente; ata de vários projetos avisa o grupo de cada um) com o link
  `/cliente/:id/atas?ata=`. Grupo que aceita gente de fora não recebe (o card traz o "Conferir no cadastro"); sem grupo interno único, ou se o envio
  falhar, vai por mensagem direta ao Account Manager do squad (sem AM, o organizador). O título vale
  também pelo nome curto ("Empório Kids", "TudoMed"; palavras genéricas em `ANTES`/`DEPOIS` de `api/_meet.js`, 16/12/2026), menos nome de
  gente do time. Sem cliente e com alguém de fora (convidado, ou que entrou na chamada: `genteDeFora`), ou título que cita o cliente numa conversa
  só do time (a ata iria para o portal dele) = `sem_cliente`, listado no módulo de atas ("É deste cliente" gera a ata e aprende o domínio); só quem organizou a reunião, ou admin, vê, liga e descarta. A Meet API apaga a
  transcrição 30 dias depois da reunião. `meet_reunioes`/`meet_dominios` só com a chave de serviço.
- Self-check: `node scripts/ata_ia.check.mjs` e `node scripts/atas_tarefas.check.mjs`.

### Roteiros de vídeo do Criativos com IA (habilidade, 2026-11-03)

O formato Vídeo do `CriativosModule` não tem mais funil, nível de consciência, ângulos nem quantidade: a
tela é uma só, com produto, persona e oferta (`project.ofertas`; vazio = a principal, `NO_CONTEXT` = sem
oferta, que zera `ofertaData` no `scopedProject`). O system prompt é a habilidade
`criador-de-roteiro-de-video` inteira, em `src/lib/roteiroVideoHabilidade.js` (`HABILIDADE_ROTEIRO_VIDEO`,
**cópia fiel** de `Processos Internos/Skills/criador-de-roteiro-de-video/SKILL.md`: mudou lá, copie aqui),
mais o formato que a tela lê (`FORMATO_ROTEIRO_VIDEO`) e as regras de escrita (`REGRAS_ROTEIRO_VIDEO`). A
saída tem `# ESTUDO DO PÚBLICO`, 10 roteiros (`## ROTEIRO N: tema | Gancho: X | Mensagem: Y | Etapa`, na
ordem 3 topo, 3 meio, 2 fundo, 2 remarketing, com Quem, Quando, tabela de O quê, `**GANCHO:**`,
`**MENSAGEM:**`, `**CTA:**`) e `# TABELA DO LABORATÓRIO`. `DIVISA_DE_BLOCO` (em `CreativeResultBlock`,
usada também por `ResultBlock`; o PDF de vídeo tem a mesma divisa) separa o estudo e a tabela dos cards:
sem ela a tabela grudava no último roteiro e o card sumia. `extrasDoConteudo` mostra os dois blocos
recolhíveis em volta dos cards. O cliente vê cada roteiro só a partir do `GANCHO` (`copyParaCliente`).
Modelo `MODELO_ROTEIRO_VIDEO` = `claude-opus-5-5` (64 mil de `max_tokens`, ~3 min): no teste com o mesmo
prompt e contexto, o `claude-sonnet-4-5` errou ordem, tipo de gancho e tamanho em 9 dos 10 roteiros. O
estático segue com o wizard e o `claude-sonnet-4-5`. A ferramenta pública do cliente
(`CriativosPublico` / `api/criativos-public.js`) ainda usa o fluxo antigo de vídeo.

### Google Ads (`GoogleAdsModule`)

- Entrada via **grupos de palavras-chave** — cada grupo tem `nome` editável e tabela com colunas: palavra-chave, buscas/mês e concorrência (Baixo/Médio/Alto com badge colorido)
- **Salvar configurações** persiste rascunho (`isDraft: true`) em `google_ads` sem gerar campanha; rascunho é restaurado automaticamente ao reabrir o módulo
- `AdsHistory` filtra entradas com `isDraft=true` do histórico de gerações
- A IA recebe os grupos formatados como tabela Markdown por grupo para geração mais precisa

### Draft de onboarding

`NewOnboarding` persiste rascunho em `localStorage` sob a chave `rl_new_onboarding_draft`; restaurado automaticamente na próxima visita. O payload enviado a `addProject` usa **snake_case** (mapeado direto para `projects_v2`).

### Gestão de Usuários e Squads

`src/pages/UserManagement.jsx` — página de gestão com duas abas; protegida pelo HOC `RequireAdmin` em `App.jsx`. Item "Usuários" na sidebar (`AppSidebar.jsx`) é renderizado apenas para admins.

**Aba Usuários:**
- `api/admin-users.js` — Vercel Edge Function que usa `SUPABASE_SERVICE_ROLE_KEY` para operações privilegiadas no Supabase Auth
  - Verifica o JWT do request e exige `role === 'admin'` antes de executar qualquer ação
  - Actions suportadas: `create_user` (cria usuário no Auth + perfil em `profiles`), `update_user` (atualiza metadados e perfil), `toggle_user` (ativa/desativa via campo `disabled` em `profiles` e `user_metadata`)

**Usuário só VertaTask (2026-11-25, migration 142, pedido do Matheus: acesso para terceiros).** Permissão
"Só VertaTask" no formulário de usuário = `app_metadata.role = 'vertatask'`; ao escolher, aparece o dropdown
de clientes (busca, várias escolhas, só clientes com pasta no VertaTask), gravado em `vertatask_acessos`
(`user_id`, `project_id`) pela `api/admin-users.js` (`gravarClientes`; outro papel apaga a lista).
- **O bloqueio é a RLS, não a tela.** Toda tabela do `public` com RLS tem 4 políticas `as restrictive`
  (`vt_restrito_ler/inserir/alterar/apagar`, criadas por `vt_aplicar_bloqueio(tabela, ler, escrever)`): para
  quem não é restrito valem sempre verdadeiro (`not acesso_restrito()`), então nada muda para o time; para o
  restrito o padrão é nada. Liberado só: pastas/listas/tarefas dos clientes dele (`vt_pastas_permitidas`,
  `vt_listas_permitidas`, `vt_tarefa_permitida`), comentários, relações, histórico, seguidores e outbox dessas
  tarefas, views da pasta dele ou sem pasta, etiquetas e `tarefas_sync` (leitura), `profiles` (leitura; escreve
  só o próprio), as próprias `notifications` e, no Storage, `task-attachments` das tarefas dele. Projetos, chat,
  dashboard, squads etc. voltam vazios. Tirar um cliente corta na hora; trocar o papel de quem está logado vale
  quando o token renova (até 1 h).
- **Tabela nova:** o event trigger `vt_bloqueio_tabela_nova` põe as 4 políticas sozinho quando a tabela ganha
  RLS (fechada para o restrito). Para liberar ao restrito, chame `vt_aplicar_bloqueio` com as regras dela na
  migration. Conferir: a consulta no topo da migration 142 tem que voltar vazia.
- **Funções security definer** não passam pela RLS: `chat_toggle_reaction`, `seed_nps_marcos_padrao`,
  `tarefas_outbox_forcar/ignorar/reenviar` recusam o restrito e `dash_benchmark`/`dash_totals_by_project`
  devolvem vazio para ele. **Função security definer nova que o front chama com o token do usuário precisa
  da mesma checagem** (`if public.acesso_restrito() then raise ...`); quem recriar uma dessas mantém a linha.
- **`/api`:** `getUser` recusa o restrito (`usuarioRestrito` em `api/_http.js`), salvo quem passa
  `{ restrito: true }`: `tarefas-push`, `tarefas-sync` e `atividades` (só `action=config`; o calendário da
  tarefa fica sem as cores de capacidade).
- **Tela:** `user.restrito` (AppContext). `RequireAuth` manda toda rota interna para `/tarefas`; a
  `AppSidebar` mostra só o VertaTask; no VertaTask somem Intake, Templates,
  Analytics, Sincronização, Atividades, "+ pasta", Compartilhar e, no menu da tarefa, "Salvar como
  template" e "Histórico de sincronização" (`?aba=` é ignorado).
- Testado em 25/11/2026 só no banco, simulando o JWT dentro de uma transação desfeita: com acesso à Revenue Lab
  o restrito viu 1 pasta, 10 listas, 1.549 tarefas e 0 linhas de projetos, chat, dashboard, squads e Storage;
  membro e admin seguiram vendo tudo.

**Aba Equipes (Squads):**
- Squads são entidades gerenciáveis com `name`, `emoji` e `members` (JSONB array de `{ profile_id, role }`)
- Roles disponíveis por membro: `Account Manager`, `Gestor de Tráfego`, `Designer`
- CRUD via `addSquad` / `updateSquad` / `deleteSquad` no AppContext — escrevem direto no Supabase sem debounce (diferente de `updateProject`)
- **Sem realtime** para a tabela `squads` — estado sincronizado manualmente via retorno das operações CRUD
- RLS: leitura para qualquer autenticado; escrita exclusiva para admins
- `projects_v2.squad` é UUID nullable com FK `ON DELETE SET NULL` (projeto perde o squad quando squad é excluído)
- Atribuição de squad ao projeto feita via dropdown em `ClientProfile.jsx` → `updateProject(id, { squad: sq.id })`
- `SQUAD_COLORS` — paleta cíclica de 4 cores (gold/cyan/purple/green) centralizada em `src/lib/constants.js`; importar de lá — nunca redefinir localmente

### Portal do cliente / parceiro (`/portal/:projectId`)

Acesso a módulos escolhidos de UM projeto, sem Supabase Auth: um link por
cliente e **chaves de acesso** com senha própria (uma por público: "Parceiro X", "Cliente"…),
gerenciadas no módulo **Compartilhamento** do `ClientProfile`
(`src/components/CompartilhamentoModule.jsx`). Cada chave tem rótulo, senha, validade opcional,
ativa/desativada e a matriz módulo × permissão (`none | view | edit`; `edit` está no esquema
mas o portal ainda só renderiza leitura, o botão fica desabilitado "em breve").

- **Tabelas (migration 090):** `project_shares` (`password_hash`, `permissions` jsonb
  `{ modulo: 'view' }`, `expires_at`, `last_access_at`, `access_count`) e
  `portal_login_attempts`. As duas têm RLS ligada **sem policies**: só `api/portal.js` (chave
  de serviço) lê e escreve — a gestão pelo time também passa pela API, que confere admin ou
  membro do squad do projeto (`canManage`).
- **API `api/portal.js` (edge):** gestão com JWT (`list`, `save`, `delete`); visitante com
  `login` (projectId + senha → token de sessão HMAC de 7 dias, invalidado se a senha mudar ou
  a chave for desativada/expirar), `data` (devolve **só** os módulos permitidos, carregados por
  `LOADERS`; `dados` usa a whitelist `DADOS_COLS`, sem contrato/risco/observações internas) e
  `file` (URL assinada de 1 h para `attachments`/`project-docs`/`brand-logos`, exigindo o
  módulo correspondente). Senha: `v1$<salt>$<hmac(SERVICE_KEY)>`. Força bruta: 8 falhas por
  projeto+IP em 15 min → 429; com 60+ falhas no projeto, só entra o IP que fez login certo nas últimas 24 h, e com
  300+ ninguém entra. A tentativa é gravada como falha antes de contar (vira `ok` se a senha bater):
  contar antes de gravar deixava pedidos em paralelo passarem todos.
- **Módulos disponíveis:** `src/lib/portalModules.js` (`PORTAL_MODULES`, ids iguais às seções
  do ClientProfile; importado também pela API — por isso fica em `src/`, já que sob `vercel dev`
  tudo em `/api/` vira rota). Front: `src/lib/portal.js` (chamadas + sessão em `sessionStorage`
  `portal.session.<projectId>`), `src/pages/Portal.jsx` (tela de senha + layout com sidebar
  dos módulos liberados), `src/components/Portal/` (`PortalModule` despacha um renderizador
  por módulo; `PortalResultados` lê o mesmo JSONB do módulo interno; `PortalUI` primitivas).
  Campanhas reaproveita `CampanhasView` exportado de `src/pages/CampanhasPublico.jsx`.
- **Módulos interativos** (únicos com `edit` real): `aprovacao` (`view` lista, `edit` aprova /
  reprova — reaproveita `AprovacaoView` exportado de `src/pages/AprovacaoAnunciosPublico.jsx`)
  e `criativos` (só `edit`, rótulo "Usar" — `CriativosTool` exportado de
  `src/pages/CriativosPublico.jsx`). Os dois componentes aceitam `auth = { token }` (link
  público) ou `auth = { portal, projectId }` (sessão do portal) e `embedded`. No servidor,
  `api/anuncios-aprovacao.js` e `api/criativos-public.js` aceitam o token do portal no header
  `Authorization: Bearer` como alternativa ao `client_share_token` / login de `criativos_users`
  (helper `readPortalSession` em `api/_portal_auth.js`, que também emite o token em
  `api/portal.js`). No histórico de criativos a chave do portal grava `user_id = null` e
  `user_email = portal:<share_id>`. `moduleLevels(m)` em `portalModules.js` diz quais níveis
  cada módulo aceita (sem `levels` = só `view`).
- Os links públicos por `client_share_token` e o login por e-mail de `criativos_users`
  continuam existindo; o portal só centraliza. **Limites do `criativos-public` (18/12/2026, migration 182):** 8 senhas erradas em
  15 min por projeto + IP (gravadas em `portal_login_attempts`, a mesma tabela do portal) → 429; `TETO_GERACOES_DIA` (40) gerações
  por dia por projeto, contadas em `criativos_uso` (uma linha por `generate`; só a chave de serviço lê e grava). Sem a tabela o
  teto não vale (a leitura volta vazia).
- **Portal como lugar único do cliente (2026-11-22, branch `portal-cliente`).** Três módulos novos
  no topo do menu (`DIA_A_DIA` em `Portal.jsx`), mais o **Início** (`PortalInicio`), que aparece
  quando um deles está liberado e resume aprovações pendentes, o mês das campanhas e as
  solicitações em andamento. A aba aberta vai na URL (`?aba=`). O menu separa "Sua estratégia".
  - **Dashboard de tráfego** (`dashboard`, só `view`; não é seção do ClientProfile): o loader
    `carregarDashboard` em `api/portal.js` lê as contas de `dashboard_accounts.project_id` (sem as
    ocultas), soma o `dash_daily` do mês até hoje e o mesmo trecho do mês passado, e gera para cada
    conta um **token de 24 h** (`tokenDashPortal` em `api/_dash_token.js`). `PortalDashboard` mostra o
    resumo (investimento, conversões, custo por conversão, cliques, barras por dia) e embute o viewer
    em modo compartilhado (`/dash-teste/viewer.html?shared=1&t=<token>`). `dash-public` e
    `ad-preview-public` aceitam o token permanente do botão 🔗 Link e o do portal (`tokenDashValido`):
    desativar a chave ou tirar o módulo corta o acesso em até um dia. O segredo dos dois é
    `SUPABASE_SERVICE_ROLE_KEY`, não o `serviceKey()`.
  - **Central de anúncios** (`debriefing`, agora `none | view | edit`, "Aprovar"): `PortalCentral` junta
    as copies das levas (`api/copy-aprovacao.js`, que passou a aceitar a sessão do portal com
    `?projectId` no GET e `{ projectId, levaId, itemId }` no POST) e as peças e LPs enviadas para
    aprovação (`api/anuncios-aprovacao.js`, que agora devolve também a `copy` do anúncio, já sem o
    cabeçalho do time). Normalização pura em `src/lib/portalCentral.js`: abas **Roteiros** (copies;
    "Roteiro de vídeo" se tem o rótulo GANCHO, senão "Texto de arte"), **Imagens** e **Vídeos** (pelo
    `mediaKind` do arquivo; sem arquivo, pelo `tipo`, porque o padrão do cadastro é vídeo) e
    **Landing pages** só quando houver. Cada aba mostra quantos esperam e quantos foram aprovados;
    filtro de mês: pendente aparece em qualquer mês, aprovado e ajuste contam no mês da decisão. O
    detalhe abre em tela cheia com Aprovar, Editar o texto e aprovar (só copy) e Pedir ajuste, atalhos
    A / ← → / Esc, e passa sozinho ao próximo pendente. Quem decide: `centralNivel(permissions)` em
    `portalModules.js` (`debriefing: 'edit'` ou a chave antiga `aprovacao: 'edit'`); com a Central
    liberada o módulo `aprovacao` some do menu. O loader `debriefing` saiu do `api/portal.js` (mandava
    o JSONB inteiro da Central, com campos internos).
  - **Solicitações** (`solicitacoes`, `view` acompanha, `edit` também pede): o formulário do
    `/pedido/:token` virou `PedidoFormulario` (exportado de `src/pages/PedidoPublico.jsx`, `portal` +
    `embedded`), e `api/intake-publico.js` aceita a sessão do portal (`?projectId` / `{ projectId }`),
    lista os pedidos do cliente com o andamento (`pedidosDoProjeto`: recebido → em produção →
    concluído, ou recusado, pela tarefa ligada e suas subtarefas) e grava com origem `Portal do
    cliente`. **Upload** só pelo portal: campo `arquivos` em `pedidoTipos.js` (`campoArquivos`,
    `temArquivos`), URL assinada de upload (`acao: 'upload'`, 50 MB) para
    `attachments/<projectId>/pedidos/<aaaa-mm>/…`, componente `src/components/Pedido/CampoArquivos.jsx`;
    no link aberto o campo some e o Drive continua obrigatório. Tipo novo **Subir criativos prontos**.
    O Intake mostra os arquivos com URL assinada na hora (`ArquivoPedido` em `IntakeView`).
  - Testado em 22/11/2026 no `vercel dev` com chaves de teste na TudoMed (só leitura) e no projeto
    Revenue Lab (aprovar, pedir ajuste, atalho A, upload, pedido pela tela, 403 para chave sem
    `edit`); tudo apagado depois.
- **`copyParaCliente` sem diferenciar maiúscula (2026-11-22):** os roteiros de 17/11 trazem
  "**Gancho:**" e o cabeçalho do time (Quem, Quando, tabela) aparecia para o cliente, também no link
  `/aprovacao-copy/:token`.
- **Telas do Modo Apresentação no portal (2026-12-23, pedido do Matheus).** O Modo Apresentação tem três telas; a de
  Resultados o portal já tinha (Dashboard + Resultados), então entraram as outras duas, como módulos só de leitura que
  não são seção do ClientProfile: **`otimizacoes`** ("O que mudou nas campanhas") e **`tarefas`** ("Tarefas e entregas").
  As telas são as mesmas do backoffice: `src/components/ModoApresentacao/Telas.jsx` (`TelaOtimizacoes`, `TelaTarefas`,
  `usePeriodo`; sem AppContext nem supabase), montadas pelo `ModoApresentacao.jsx` com o login do time e pelo
  `src/components/Portal/PortalApresentacao.jsx` com a sessão do portal. **Mexeu numa tela, mudou nos dois lugares.**
  No portal não há "Outro período" (`semOutro`) nem os botões de criar tarefa.
  - `otimizacoes` (loader `carregarOtimizacoes`): as otimizações registradas pelo time nos últimos 60 dias (sem as
    anotações) e, por conta, o **link de leitura do dashboard** (o mesmo token de 24 h do módulo Dashboard), porque a
    conta do que mudou roda no navegador (`otimizacoesLeigo.js` usa `src/i18n`). Liberar este módulo entrega as linhas
    das contas mesmo sem o Dashboard. O log do Meta vem de `api/meta-activities.js`, que com `&projectId=` aceita a
    sessão do portal (exige `otimizacoes` na chave, só lê contas visíveis do projeto e não devolve o autor da mudança).
    No portal a conta é achada no Meta pelo **id** (`dash_ids_contas`), nunca pelo nome: nomes parecidos caem na mesma
    chave normalizada e o log podia ser o de outro cliente. Conta sem linha nos últimos 90 dias fica sem log.
    Self-check: `node scripts/portal_atividades.check.mjs`.
  - `tarefas` (loader `carregarTarefas`): tarefas de topo das pastas do cliente, abertas (até 500) e concluídas nos
    últimos 30 dias, sem arquivadas, lista pessoal nem lista/pasta arquivada. Só saem título, datas, nomes dos
    responsáveis e `doCliente` (`dependeDoCliente`, que mudou para `src/lib/tiposTarefa.js` porque a API também usa).
  - `usePortalDash` (`src/hooks/usePortalDados.js`): linhas do dashboard dos últimos 95 dias, lidas por
    `/api/dash-public` só quando o cliente abre "O que mudou" ou Resultados; mesmo formato do `dash` do backoffice.
- **Resultados do portal = telas do backoffice (2026-12-23).** `PortalResultados.jsx` monta `B2BView` / `B2CView` com
  `readOnly` (sem lançar, sem "Puxar da API", sem o link do formulário): funil do mês, tabela API · Lançado ·
  Calculado, evolução, visão anual e por loja. O Plano × Realizado só aparece se a chave também tem `roi`; o Meta ×
  Google, se tem `dashboard` ou `otimizacoes` (que trazem o link das contas) e o mês está dentro dos 95 dias
  (`dash.desde`). **Mexeu no Resultados do backoffice, confira com `readOnly`.**
- **Revisão do portal contra as telas redesenhadas (2026-12-23):** Dados mostra o escopo contratado
  (`escopoDoProjeto`: grupos, quantidade e período) e "cliente desde" por `client_since`; Produto e Personas usam
  `LeituraBriefing` / `LeituraPerfil` (`Fichas/Leitura.jsx`); atas pela data da reunião. Corrigidos: ROI desejado em %
  (saía "100x") e o concorrente da Estratégia (saía "true" no lugar do texto de comunicação). Saíram do `PortalModule`
  os renderizadores `Debriefing` e `Aprovacao`, que não eram mais alcançados. **Não feito:** Central de LPs (a etapa
  nova depende do tráfego, que o portal não recebe), Kickoff (funis recomendados), wireframe das LPs geradas, Lab.
  Meta (fases que cabem na verba), metas de 3 meses da Estratégia e resumo do NPS.
- **Leitor dos textos longos (2026-12-23, pedido do Matheus).** Produto / Serviço, Personas, Oferta, Landing pages (IA),
  Google Ads e Atas deixaram de ser cartões empilhados com accordion: `src/components/Portal/PortalLeitor.jsx` (`Leitor`
  = um documento aberto por vez, no modelo das fichas do backoffice; `Abas`; `Linhas` = pergunta à esquerda e
  resposta à direita; `Secao`). O item aberto vai na URL (`?item=`). **Sem coluna de lista** (pedido do Matheus no
  mesmo dia: menu + lista + documento eram três colunas): troca-se de item pelo `TrocaItem` do cabeçalho. O texto usa `LeituraBriefing` / `LeituraPerfil` /
  `ComIndice` de `Fichas/Leitura.jsx`, com o índice das seções ao lado; a variável CSS `--leitura-topo` diz a altura do
  cabeçalho fixo (5rem no portal; sem ela, o valor do backoffice). **Texto longo novo no portal entra no `Leitor`, não
  em `Details`** (que ficou só para anexo recolhido, como a transcrição das calls). O Meta × Google dos Resultados
  perdeu a "proporção de ouro" e a recomendação de mover verba (o cliente vê a tela): mostra só o fato do mês.
- **Calculadora de ROI no portal = a conta em passos (2026-12-23, pedido do Matheus).** `src/components/Portal/PortalRoi.jsx`
  no lugar da grade de 18 números soltos: uma frase de resumo e cinco passos numerados, na ordem da calculadora do
  backoffice, cada um com a operação à vista (verba + marketing = investimento; ticket × compras × margem = lucro por
  venda; investimento ÷ lucro por venda = vendas; funil com volume, custo alvo e a taxa entre as etapas, no visual das
  linhas coloridas do backoffice; faturamento × margem − investimento = lucro líquido). Usa o `result` gravado e, sem
  ele, `calcularResultadoRoi`; o cenário principal chega em snake_case e os outros em camelCase (`emCamel`). **Mudou a
  conta em `orcamentoSync.js`, confira os passos.**
- **Análise de calls de vendas (módulo `calls`, 2026-12-10, em construção; plano e decisões em
  `docs/PLANO-analise-calls-portal.md`).** Porta do motor do sales-coach-ai (que continua no ar, à parte). O
  cliente manda a transcrição de uma call, a IA (`claude-sonnet-5-5`, structured outputs) dá nota 0–10 por critério
  e a **nota geral é a média ponderada calculada pelo código**, não pela IA. Motor puro em `api/_calls_prompt.js`
  (self-check: `node scripts/calls_prompt.check.mjs`), endpoint `api/calls-analise-public.js` (Node com
  `maxDuration` 300, handler Web `POST`; só sessão do portal; `view` lista/abre, `edit` analisa/apaga). `analisar` grava a
  linha `processing`, responde `202 { id }` na hora e termina em segundo plano (`waitUntil` de `@vercel/functions`), então
  fechar a aba não interrompe; a tela consulta `get` até `completed`/`failed` (`erro` guarda um código: `sobrecarga`,
  `recusa`, `max_tokens`, `json_invalido`…, que a tela traduz). Tabela
  `calls_analises` (migration 169; o time só lê, pela RLS de admin/squad; apagar remove de vez). Teto de
  `TETO_DIARIO` (10) análises por dia por projeto, somando as chaves, zerando à meia-noite de São Paulo; falha não
  conta. O uso é contado em `calls_uso` (migration 174, uma linha por análise iniciada), que apagar a análise não toca:
  contar em `calls_analises` deixava apagar e rodar de novo sem limite.
  **Limite por cliente (11/12/2026, pedido do Matheus):** o time muda o limite (0 a 100; 0 pausa) e zera o consumo do dia
  no topo da aba Análises da seção interna (`LimiteDiario` em `CallsAnalise.jsx`, só aparece com `gestao` no `list`); actions
  `limite` e `zerar` só para o JWT do time (`acessoCalls` devolve `time`). Fica em `calls_config` (migration 175; sem
  linha = `TETO_DIARIO`); zerar grava `zerado_em` e a contagem do dia passa a começar ali, sem apagar nada. O cliente
  no portal só vê "N de M análises hoje" ou "Análises pausadas". Linha presa em `processing` há 10 min aparece como falha (a função passou dos 300 s ou caiu). Fase 1 testada
  em 10/12/2026 rodando o handler no Node com Supabase e Anthropic reais (resposta em 0,9 s, análise pronta em 16 s,
  teto 429, chave `view` 403, apagar); o `waitUntil` na Vercel de verdade ainda não foi visto rodar. Tela (Fase 2, testada no mesmo dia): `src/components/Portal/CallsAnalise.jsx` (ícone `Mic`, no grupo `DIA_A_DIA`),
  namespace `callsAnalise`; histórico com filtro por vendedor, nova análise e detalhe (polling de `get` a cada 3 s). O
  arquivo vira texto no navegador (`src/lib/extrairTexto.js`: `.txt`/`.md` direto, `.docx` com `mammoth` e `.pdf` com
  `pdfjs-dist`, os dois sob demanda; `.doc` e PDF escaneado são recusados com aviso). Os nomes dos critérios são gravados
  em português e aparecem assim também em inglês. Antes de liberar numa chave real, confira o `waitUntil` num deploy.
  **Metodologia (Fase 3, 10/12/2026):** módulo `metodologia` do portal (`none | view | edit`) e seção interna `calls`
  (slug `analise-de-calls`, menu Resultados › Leads e vendas; abas Análises e Metodologias). Desde 11/12/2026 o time
  também analisa e apaga pela seção (`acessoCalls` dá `calls: 'edit'` ao time; `share_id` nulo e `criado_por` = e-mail),
  e essas análises contam no teto diário do cliente. Tabela
  `calls_metodologias` (migration 172: `etapas` e `criterios` em jsonb, `atualizado_por` = `portal:<share_id>` ou e-mail do
  time), gravada só por `api/calls-metodologia.js` (Node; `list`, `salvar` com a versão `updated_at`, 409 se alguém gravou
  antes, `apagar`, `rubricas` = rubrica de 4 faixas gerada com IA e só devolvida, quem grava é o `salvar`). As duas APIs
  aceitam a sessão do portal ou o JWT do time por `acessoCalls` (`api/_portal_auth.js`; time = admin ou squad do projeto,
  `podeGerirProjeto`). Editor `src/components/Calls/MetodologiaEditor.jsx`, o mesmo nos dois lugares, no layout do
  sales-coach-ai (11/12/2026, pedido do Matheus): cada etapa é um cartão que abre com Script, Perguntas-chave e os critérios
  dela; critério sem etapa fica em "Critérios gerais". O critério tem `sinais` (sinais esperados) e `erros` (erros comuns),
  que vão para o prompt da análise e das rubricas; o `descricao` antigo abre no editor como sinais esperados. Na Nova análise, o seletor
  mostra as metodologias do tipo escolhido (e as "SDR e Closer"); a análise grava `metodologia_id`/`metodologia_nome` e o
  snapshot dos critérios. **Metodologias padrão (10/12/2026, pedido do Matheus):** todo projeto vê "SDR — Qualificação e
  agendamento (padrão)" e "Closer — Fechamento em uma reunião (padrão)", em código (`src/lib/callsMetodologiasPadrao.js`, ids
  fixos `padrao-sdr`/`padrao-closer`, não são linhas do banco). Vieram do "[SDR] Script de Aplicação" e do "Método Rev [1CC] -
  OFICIAL" do sales-coach-ai, reescritas **sem citar a Rev** (o self-check confere). Só leitura: o cliente e o time usam
  "Duplicar e editar", que vira uma linha de `calls_metodologias`. Sem escolha, a análise usa a padrão do tipo (grava
  `metodologia_id` nulo e o nome); a extensão também lista as duas. Mudar o texto delas muda para todos os clientes na hora. A chamada à IA é `claudeJson` em
  `api/_claude_json.js` (stream, structured outputs, fallback), usada pela análise e pelas rubricas.
  **Extensão do Chrome (Fase 4, 10/12/2026):** painel lateral em `extensao-chrome/` (checklist da metodologia, histórico,
  auxílio de objeções com IA e a base XPN de `api/_base_vendas_xpn.js` em bloco com cache). O zip
  `public/extensao/verta-calls.zip` (gitignored) é gerado no `prebuild` por `scripts/empacotar_extensao.mjs`, que troca
  `__ORIGEM__` pelo domínio da AC; **mudou algo em `extensao-chrome/`, suba `VERSAO_EXTENSAO` em `src/lib/extensao.js`**
  (a extensão avisa quando o servidor tem versão maior). Módulo `extensao` do portal (`none | edit`, `PortalExtensao.jsx`):
  download e o link do portal para copiar. **Desde 11/12/2026 (v1.1.0, pedido do Matheus) a extensão entra com o link e a
  senha do portal**: chama o `login` de `api/portal.js` e guarda só a sessão de 7 dias e o link (a senha não fica salva);
  `api/ext.js` lê a sessão com `readPortalSession` + `projectId` em toda chamada e exige `extensao: 'edit'` na chave. Vale
  até a sessão vencer, a senha mudar ou a chave ser desativada/vencer (volta ao login com aviso). O token `vtx_` foi
  aposentado: quem ainda o manda recebe 401 pedindo a versão nova; as colunas `ext_token_hash`/`ext_token_em` da
  migration 173 ficaram no banco, sem uso. Sessões em `calls_checklist_sessoes`. Depois de salvar, a extensão
  abre `?aba=calls&metodologia=&tipo=&titulo=&vendedor=` e a Nova análise já vem preenchida. A extensão instalada de verdade
  no Chrome ainda não foi testada (o painel foi testado fora dela, com um simulador do `chrome.storage`).

### Pendências (Phase 5)

Os seguintes componentes ainda usam base64 / estrutura legada e precisam ser atualizados:

| Componente | Trabalho |
|---|---|
| `AnexosModule.jsx` | Substituir FileReader base64 por `uploadFile('attachments', ...)` de `src/lib/supabase.js` |
| `BancoMidiaModule.jsx` | Upload de fotos/vídeos para `brand-media`; logo para `brand-logos` |
| `ResultadosModule.jsx` | Migrar da coluna JSONB `data` (formato legado `{modelo, b2b, b2c}`) para colunas flat por linha na tabela `resultados`; já salva/lê via `data` JSONB como workaround |

> **Implementado:** Upload de Raio-X e SLA no `NewOnboarding` → bucket `project-docs`; visualização com URL assinada em `ClientProfile`.

### Exportação PDF (`src/utils/exportPDF.js` + `src/lib/printDoc.js`)

Todo documento "Salvar como PDF" é HTML aberto com `window.print()`, montado por
`printDocument({ title, css, body })` de `src/lib/printDoc.js`, que injeta o CSS base
(`PRINT_BASE_CSS`: reset, tipografia, cabeçalho `.header/.logo/.doc-*`, botão de imprimir) —
cada gerador só escreve o corpo e o CSS específico (`PAGE_CSS` para a página clássica com
margem, `docHeader()` para o cabeçalho padrão, `markdownToHtml()` para saída da IA via
`react-markdown`). Usam esse scaffold: `exportPDF.js`, `kickoffPDF.js`, `mecanismoUnicoPDF.js`,
`roteiroVideoPDF.js`, `creativoPDF.js`, `metaLabPDF.js`, `orcamentoUnidadesPDF.js` e os PDFs do `ClientForm`.
`imprimir: true` abre a janela de salvar sozinha assim que o documento carrega. Sem jsPDF:
o nome do arquivo sugerido é o `<title>` do documento. Funções exportadas por `exportPDF.js`:

| Função | Usado em |
|---|---|
| `exportPersonasPDF(personas, project)` | `PersonaCreator`, menu "⋯" (persona sem perfil entra com as respostas) |
| `exportOfertaPDF(oferta, project)` | `OfertaMatadora` — botão de download |
| `exportEstrategiaV2PDF(data, project)` | `EstrategiaV2Module` — botão de download |

### Componentes UI reutilizáveis

`src/components/UI/`: `Kpi` (número com rótulo), `Field` (campo com rótulo e dica), `Tabs` (grupo com uma opção ativa),
`Pill` (selo), `Section` (cartão com título), `EmptyState` (lista vazia), `TrocaItem` (troca o item aberto pelo cabeçalho do
documento: "Personas · 2 de 3 ▾" abre a lista com a situação de cada item, setas de anterior e próximo; usado nas fichas
de Produto / Serviço e Personas e no leitor do portal, no lugar de uma coluna de lista). Exemplos em `/dev/design`; props no topo de cada
arquivo. Não crie `Field`, `Kpi`, `Tile` ou `Tabs` local.

**`src/components/UI/Modal.jsx`** — a única janela por cima da página. Props: `onClose`, `tipo` (`centro` padrão, `lado` = painel à
direita, `gaveta` = menu à esquerda, `visor` = tela cheia escura), `maxWidth` (`sm` a `4xl`, `6xl`), `acima` (sobre as outras
janelas, segura o Esc antes dos atalhos da tela), `className` e `aria-label`. Cuida do fundo, do clique fora, da rolagem e do
Esc (fecha só a de cima): não ouça Esc na tela nem monte `fixed inset-0` à mão, o lint acusa.

**`src/components/UI/Tour.jsx`** — tour guiado: `passos` `[{ alvo, titulo, texto, itens?, fim? }]`, com `alvo` = o `data-tour` do elemento. Nada atrás recebe
clique ou foco; setas e Esc funcionam. Posição em `src/lib/tour.js` (self-check `node scripts/tour.check.mjs`). Exemplo: `Otimizacoes/Central.jsx`.

**`src/components/UI/Toast.jsx`** + **`src/hooks/useToast.js`** — toast bottom-right com auto-dismiss. Suporta tipos `success` (default, ícone verde) e `error` (ícone/texto vermelho). Uso:
```jsx
const { toast, showToast } = useToast()
// ...
showToast('Salvo!') // success por padrão
showToast('Erro ao salvar', 'error')
// render:
<Toast toast={toast} />
```

**`src/components/Editor/`** — editor rico de Markdown (Lexical) e leitura rica, estilo Notion.

- `MarkdownEditor` (`value`/`onChange` em **markdown**, `readOnly`, `minHeight`, `autoFocus`,
  `placeholder`, `onAI(trecho)`, `codigo`): carrega o Lexical sob demanda — o chunk de
  ~124 kB gzip só entra quando alguém clica em editar. Toolbar flutuante na seleção
  (parágrafo/H2/H3/lista, negrito/itálico/tachado/link e o botão **IA** quando `onAI`
  existe), atalhos Markdown ao vivo (`# `, `- `, `**x**`), desfazer. A barra **Visual |
  Markdown** no alto da caixa alterna entre o Lexical e um textarea com o texto cru (os dois
  editam a mesma string); a escolha fica em `localStorage['md.editor.modo']` e vale pra
  todos os editores. `codigo={false}` esconde a barra. A caixa (borda, barra) é do
  `MarkdownEditor`; o `LexicalMarkdownEditor` só renderiza o corpo (`.md-editor-body`).
- `MarkdownView` (`content`, `className`, `codigo`; variantes `md-prose--xs` e
  `md-prose--13` no invólucro): react-markdown + remark-gfm + remark-breaks +
  rehype-sanitize, sem Lexical. Quebra de linha simples vira `<br>`, igual ao editor. O
  ícone `<>` no canto (flutuado à direita, aparece no hover) alterna entre o formatado e o
  Markdown cru em `<pre>`; `codigo={false}` esconde.
- `markdownConfig.js` é a fonte da verdade da ida e volta: nós registrados, transformers
  (sem bloco de código, pra não puxar o Prism), **quebras de linha preservadas** e os escapes
  do exportador desfeitos (`\*` → `*`). Isso mantém o contrato dos criativos, que é lido por
  regex em `splitChunks`, `replaceAdInContent`, nos PDFs e em `copyLevas`. Qualquer mudança
  aqui passa por `node scripts/testar_roundtrip_markdown.mjs [n]`, que reimporta e reexporta
  os últimos n criativos do banco e exige texto idêntico (2026-10-14: 1.732 de 1.734 trechos;
  as 2 diferenças são sublista indentada com 3 espaços que sai com 4).
- CSS em `src/index.css` (bloco "Editor de Markdown", classes `.md-*`, só tokens `rl-*`).
  `/dev/editor` (só em DEV) renderiza os cards de criativo e o editor sem login.
- `TextoEditavelIA` (`valor`, `onSalvar(md)`, `project`, `onRefinar?`, `semIA`, `acoes`):
  leitura + "Editar" + "Refinar com IA" num bloco só, pros textos gerados pela IA que antes só
  podiam ser regerados. O refino padrão é `src/lib/refinarMarkdown.js` (modelo
  `MODELO_REFINO`, hoje `claude-opus-5-5`; devolve o texto inteiro, com o trecho selecionado
  como foco) e o módulo pode trocar por um refino próprio via `onRefinar` (a LP usa o dela,
  que reescreve só a dobra). Fluxo igual ao dos criativos: streaming, versão nova, aprovar
  ou recusar.
- Em uso: edição do criativo em `CreativeResultBlock` (o botão IA da toolbar abre o painel
  de refino com o trecho selecionado; o cabeçalho `# DOR` / `## ROTEIRO` fica fora do editor
  e é recolocado no salvar), "Editar e aprovar" do link público `/aprovacao-copy/:token`,
  roteiro no painel do anúncio da Central (`PainelAnuncio`) e no portal; análise do Kickoff,
  pitch e posicionamento do Mecanismo Único, briefing do Produto/Serviço (os três via
  `TextoEditavelIA`, e os dois PDFs de Kickoff e Produto passaram a incluir esses textos);
  dobras da LP (`DobraBlock`); bloco inteiro da headline na Promessa (`editedBlocks[i].block`,
  com `headline`/`sub` ainda gravados ao lado); descrição e comentários da tarefa
  (`TarefaPanel`, variante `md-editor--nu` no composer); briefing da atividade
  (`NovaAtividadePanel`, `NovaTarefaClickUpModal`, leitura em `AtividadePanel` e `HubCentro`);
  observações do cliente (`ObservacoesCampo`, que mantém a assinatura `onChange(e)` com
  `e.target.value`). O `MarkdownBlock` de Criativos continua nos demais lugares (histórico
  de clientes, Roteiros Express, portal). `markdownToHtml` dos PDFs agora usa `remark-gfm`.

### Bibliotecas utilitárias

**`src/lib/utils.js`** — funções puras compartilhadas: `initials(name)`, `fmtCurrency(n)` (BRL, sem casas decimais), `hashId(id)` (compatível com IDs legados numéricos e UUIDs).

**`src/lib/constants.js`** — constantes de domínio centralizadas: `SQUAD_COLORS`, `SERVICES_CONFIG`, `BUSINESS_LABELS`, `EDIT_BUSINESS_TYPES`, `SEGMENTOS`, `MATURITY_LABELS`, `EDIT_MATURITY_OPTIONS`, `CONTRACT_MODEL_LABELS`, `CONTRACT_PAYMENT_LABELS`. Importar sempre daqui — não redefinir localmente.

### Cache local do Dashboard de Tráfego (`src/lib/dashCache.js`, 2026-10-28)

`lerDash({ fonte: 'data'|'rollup', canal, contas, dias | desde, fresco, token, sbUrl, sbKey, parseCSV })`
guarda em IndexedDB (`rl_dash_cache`) as linhas de `/api/dash-data` e `/api/dash-rollup` (só
meta e google) e, na volta, baixa só o que mudou. Usado pelo `useDashboardData` (home,
/otimizacoes, hub, Funil, Planejamento, Modo Apresentação) e pelo viewer (rollup da lista e
linhas de cada conta), que importa a cópia `public/dash-teste/vendor/dashCache.js` gerada por
`scripts/sync-playbook-vendor.mjs` (mesma origem = mesmo IndexedDB, as telas dividem as entradas).

- **Relógio = rollup.** O coletor reescreve em `dash_insights` os últimos 8 dias por rodada e
  recalcula o `dash_daily` da mesma faixa (apaga e reinsere, `updated_at` novo). O maior
  `updated_at` do `dash_daily` do canal diz se houve rodada nova; o menor `day` gravado depois da
  versão do cache diz de onde rebaixar; esses dias são trocados inteiros. **Não use o
  `updated_at` do `dash_insights`**: o upsert do coletor não o atualiza.
- Entrada = fonte + canal + contas ("*" = todas); a janela (`desde`) é atributo, então a entrada
  de 20 dias de todas as contas da home atende o hub (16 dias, contas do projeto) sem rede.
  Pedido mais antigo que a entrada **emenda só o trecho que falta** (`de`/`ate` no servidor,
  `estender`) em vez de baixar tudo de novo.
- **Janelas por tela (2026-10-28):** viewer (lista, conta, link público) abre com **62 dias**
  (todos os atalhos com a comparação; "Mês passado" é o mais longo) e só "Máximo" ou um
  personalizado antigo buscam o resto (`garantirJanela`, antes de gravar o período);
  Planejamento 62 dias; Modo Apresentação 75; hub 16. **Home e /otimizacoes ficam em 20 dias
  de propósito:** a chave da sugestão ganha o prefixo `conta|` quando o projeto tem mais de uma
  conta com dado nos últimos 20 dias (`otmVarias` no viewer, `gerarSugestoesProjeto`), e
  encurtar faria a mesma sugestão aparecer decidida num lugar e pendente no outro. O **Funil**
  continua com as linhas de anúncio do projeto, histórico inteiro: o comparativo Meta × Google
  conta conversão Meta como WhatsApp + Leads + Vendas, e o rollup só tem a coluna `Conversões`.
- **Status:** a coluna "Anúncios no ar" da lista vem da RPC `dash_anuncios_no_ar()` (migration
  116; espelha `adNoAr`/`buildGoogleAdsSnap`, mudou um, mude o outro); o snapshot completo de
  `meta_status` só é lido ao abrir a conta, filtrado por ela (`ensureStatusConta`). Sem a RPC o
  viewer cai no caminho antigo (snapshot inteiro).
- **Servidor:** `dash-data`, `dash-rollup` e `dash-public` rodam em `iad1` (o banco é us-east-1;
  em `gru1` cada página pagava a travessia) e leem as páginas em ondas paralelas
  (`lerPaginado` em `api/_http.js`). O Supabase devolve no máximo **1000 linhas por resposta**,
  peça o que pedir. Medido em 2026-10-28 antes da mudança: rollup Meta = 30 páginas em série = 11 s.
  A 1ª página vai sozinha (a maioria das leituras cabe nela); as ondas só abrem se ela vier cheia.
  Índice `dash_insights (channel, account, day)` (migration 118) para as leituras por conta com janela.
- **Disk IO (2026-11-26, migration 146):** o Supabase avisou que o orçamento de Disk IO acabou (instância Micro,
  1 GB) e o banco passou a dar statement timeout. Quase tudo vinha da `dash_insights`: o upsert do coletor
  (`merge-duplicates`, 8 dias, de hora em hora) regravava a linha mesmo igual (28 milhões de UPDATE em 346 mil
  linhas, 71 GB de WAL desde março), e as fatias por dia do `/api/dash-data` ordenavam o jsonb em arquivo
  temporário a cada página (2,8 s e 6,8 MB por página de 5 dias de Meta). A 146 põe o gatilho
  `trg_dash_insights_pula_igual` (UPDATE com `data`, `day` e `account` iguais não grava nada) e o índice
  `(channel, day, row_key)`, e as fatias pedem `order=day.asc,row_key.asc`. **Leitura fatiada por dia ordena por
  `day,row_key`**, senão volta a ordenar em disco. **Leitura por conta ordena por `account,day,row_key`**
  (snapshot: `account,row_key`): o Postgres 17 lê `account=in.(...)` já na ordem do índice `(channel, account, day)`
  e só ordena o `row_key` de cada dia em memória (26/11/2026, 3 contas e 62 dias de Meta: 2 s e 12 MB em disco
  por página com `row_key` sozinho, 16 ms assim). OFFSET no snapshot `meta_status` (7,7 mil linhas) custa 13 ms,
  tudo do cache: não é gargalo, e ler por cursor deixava a tela 3x mais lenta (páginas em série).
  Medido na rodada de 26/11 15:17 UTC (contando as linhas pelo `xmin`): Meta caiu de 5.421 linhas regravadas para 423
  e Google de 447 para 48. O `google_keywords` regravava as 96 mil linhas inteiras 3 vezes por dia (às 6, 12 e 18 h)
  porque o coletor carimbava `Coletado` em cada linha e apagava as de carimbo antigo. **Resolvido nas migrations
  147/148 + `dashboard-api` PR #2 (26/11):** as linhas vão sem carimbo e o que saiu do Google é apagado pela RPC
  `dash_keywords_limpar(p_account, p_keys, p_depois, p_lote)`, que recebe as chaves coletadas no corpo do POST e
  apaga em lotes de 4 mil (cursor `p_depois`; numa chamada só a NectarCRM, 32 mil chaves, passava dos 8 s do
  `authenticator`). Medido: 2ª e 3ª coletas com 0 regravadas. Conta não coletada não é limpa.
  **`meta_status` (migration 149, aplicada em 26/11 depois da rodada das 19:11 UTC):** o coletor carimba `"Atualizado em"` em
  cada linha, então o gatilho da 146 não pulava nada (rodada de 26/11 17:44 UTC: ~4.200 das 4.643 linhas regravadas
  eram do status, só com o carimbo diferente). O carimbo não pode sumir: o maior da conta é o "🕒 Atualizado em", o
  "Leitura de…" de "Anúncios ativos" e o aviso de 36 h (`ADS_STALE_MS`); o saldo não cobre todas as contas. O gatilho
  `trg_dash_insights_status_carimbo` descarta a linha igual a não ser pelo carimbo, salvo no turno dela (1 hora em 6,
  pelo hash do `row_key`) ou com carimbo de mais de 6 h: ~1/6 das regravações, e o maior carimbo de cada conta segue
  sendo o da última rodada. No viewer, `buildStatusSnap` põe em cada entidade `conferido` = o maior carimbo da conta
  quando o dela está a até 7 h dele (senão o próprio, para entidade que saiu do Meta não passar por atual), e o
  "Conferido em" do status usa esse campo. A instância (Micro, 1 GB) já usava swap 18 min depois de reiniciar em
  26/11: a `dash_insights` (563 MB) não cabe no cache, então ler menos dela é o próximo passo.
  **Leitura espalhada (migration 150, 27/11):** com o saldo de Disk IO já em 99%, sobravam ~400 MB de swap e picos de
  timeout com 5 a 6 páginas em paralelo. Os dados estavam espalhados: o `meta_status` (2,6 MB) ocupava 5.209 páginas
  (41 MB lidos) e os 20 dias da Meta, 10.228 (80 MB). A 150 (a) cria a RPC `dash_orcamentos_meta(p_contas)`, que
  devolve só campanha/conjunto com orçamento (1.564 linhas, 186 kB) com os campos de `orcamentosDoStatus`: o
  `useDashboardData({ status: true })` e o `scripts/otimizacoes_pendentes.mjs` leem por ela em vez do snapshot inteiro
  (~200 leituras/dia; motor conferido idêntico: 51 pendentes e 177 vigentes); (b) põe `fillfactor = 85` e a tabela foi
  reescrita com `CLUSTER ... USING dash_insights_channel_day_rowkey_idx` (1,5 min com a tabela travada; rodar fora do
  minuto 17). Depois: status em 542 páginas (4,3 MB), 20 dias da Meta em 5.271 (41 MB). O fillfactor deixa o UPDATE
  do coletor na mesma página (HOT), então a ordem se mantém; se a dispersão voltar (conferir com
  `count(distinct (ctid::text::point)[0])` por canal), rodar o CLUSTER de novo.
- **Página do cliente:** a lista de TODAS as contas (`dash_accounts_public`) só é lida quando o
  seletor "+ vincular conta" abre (`carregarTodasContas` do `useDashboardData`); os canais das
  contas do projeto vêm de 1 linha por conta e canal no `dash_daily` (opção `canais`, só a seção
  Resultados de Tráfego liga). O viewer embutido numa conta não chama `dash_anuncios_no_ar`: a
  contagem da página sai do status da própria conta.
- Checa no máximo a cada 30 s (`fresco` ignora: botão Atualizar do viewer), recarga completa a
  cada 7 dias, devolve cópias (o viewer soma MQL nas linhas). Falha de rede = mostra o cache.
- Cache amarrado ao usuário do token (claim `sub`): sessão de outra pessoa apaga tudo; o
  logout e o evento `SIGNED_OUT` também limpam.
- Medido em 2026-10-28 (home, Meta 20 dias): 1ª abertura 6,4 MB / 9,4 s; seguintes sem rodada
  nova, só 2 consultas de versão (~0,4 s) e 0,5 s lendo 15 mil linhas do IndexedDB; após uma
  rodada, 8 dias (~2,7 MB).

### Resultados do Funil — preenchimento automático (Meta + Google)

`api/resultados-autofill.js` (Edge) preenche **investimento** e **conversões** das semanas
do módulo Resultados com os dados reais das contas vinculadas ao projeto, sem tocar nos
campos de funil preenchidos à mão (MQL, SQL, vendas, receita são preservados).

- **Fonte:** `dash_insights` (sincronizada de hora em hora pelo repo `dashboard-api`), agregada
  no Postgres pela função `dash_totals_by_project(p_from, p_to)` — migration `075`. A função
  devolve **JSONB** (`{ project_id: { 'YYYY-MM-DD': [gasto, conversões] } }`) de propósito:
  resposta tabular do PostgREST é cortada em 1000 linhas e um mês inteiro passa disso.
  `dash_num()` replica o parser BR do `num()` de `src/lib/dashboardData.js` — mudou um, mude o outro.
- **Definição de conversão:** idêntica ao Dashboard de Tráfego (`CFG`) — Meta = conversas no
  WhatsApp + leads + vendas; Google = conversões.
- **Agenda:** Vercel Cron (`crons` no `vercel.json`) nos dias **1, 8, 15 e 22** às 03:05 UTC
  (00:05 BRT): dia 8 fecha a Semana 1, dia 15 a Semana 2, dia 22 a Semana 3 e dia 1 fecha o mês
  anterior inteiro. Cada execução repreenche **todas** as semanas já fechadas do mês de
  referência, então uma execução perdida se conserta sozinha na seguinte.
- **Escrita:** `resultados.data` → `b2b[YYYY-MM].semanaN` (modelo B2B) ou
  `b2c_semanas[YYYY-MM].N` + `b2c[YYYY-MM].DD` (modelo B2C, que abre em modo Diário).
  Projetos sem `modelo` escolhido e semanas sem veiculação são pulados.
- **Marcação:** cada entrada preenchida ganha `fonte: 'api'`, `atualizadoEm` e, na semana em
  curso, `parcial: true` — renderizados pelo selo `AutoBadge`
  (`src/components/Resultados/AutofillResultados.jsx`).
- **Modo manual:** botão "Puxar da API" no cabeçalho de B2B/B2C chama o mesmo endpoint com o JWT
  do usuário (`src/lib/autofillResultados.js`), preenche o mês exibido — incluindo a semana em
  curso até hoje (dia parcial) — e devolve o JSONB mesclado, que o componente aplica via `onUpdate` para não
  depender de reload.
- **Env:** `CRON_SECRET` na Vercel autentica o cron, lido sem o `\n` colado das envs da Vercel (até 04/12/2026 era
  comparado cru e o cron respondia 401: nenhuma gravação automática desde novembro). Não há fallback pelo header
  `x-vercel-cron`. A chave de serviço é lida de `SUPABASE_SECRET_KEY` com fallback para
  `SUPABASE_SERVICE_ROLE_KEY`.

### Atividades (módulo do VertaTask, `/tarefas?aba=atividades`): capacidade do time + planejador, visual do Linear

> **Desde 2026-10-16 o Atividades é uma seção do VertaTask** (item "Atividades" na coluna
> esquerda). O componente é `src/components/Atividades/AtividadesModulo.jsx` (era
> `src/pages/Atividades.jsx`), sem moldura própria: preenche a área principal do VertaTask.
> `/atividades` virou redirect (`RedirectAtividades`) e saiu da sidebar global. O `C` abre a
> nova atividade só nessa seção. "Atividades 15min" (`/atividades-15min`) continua separado.
> O resto desta seção continua valendo.


Módulo único que absorveu o antigo "Capacidade do Time" (`WorkloadDashboard.jsx`,
`public/workload/` e a rota `/workload` foram removidos). A área de conteúdo replica
o app Linear (frame com raio 8, barra superior de 44px com breadcrumb e contador, barra de
views com filter tabs, listas densas de 13px, painel lateral de 480px e painel flutuante do
"agente"); o `AppSidebar` global não muda.

- **Tokens:** `.ln` em `src/index.css` define as CSS vars `--ln-*`, que desde 14/12/2026 são apelidos
  dos `--rl-*` (paleta Verta e escuro único do app; ver `docs/design-system.md`, onda 2); próprios do
  `.ln` ficam só a densidade e as cores de status amarelo/laranja/verde-água. O Tailwind expõe como `ln-*` (`bg-ln-panel`,
  `text-ln-t3`, `bg-ln-ink/5` para hovers translúcidos, `ln-accent`, `ln-brand`, status
  `ln-green/yellow/red/orange/teal`). Classes prontas: `.ln-card`, `.ln-iconbtn`, `.ln-pill`,
  `.ln-tab`/`.ln-tab-active`, `.ln-primary`, `.ln-input`, `.ln-label`, `.ln-row-hover`,
  `.ln-kbd`, `.ln-hatch`, `.ln-shimmer`, `.tabular`. Atenção: `.ln-card` e companhia ficam
  fora de `@layer`, então para sobrescrever borda/fundo delas use `!border-...`.
- **Tempo real (2026-11-06):** a Capacidade do time e as Concluídas assinam `tarefas_itens`
  (canal único em `src/lib/tarefasItensRealtime.js`; regras puras em `src/lib/atividadesRealtime.js`).
  A mudança relê só as pessoas afetadas em ~2 s (Concluídas: o período em ~3 s), sem indicador na
  tela; a releitura de 5 min ficou só como garantia. O evento traz da linha antiga só o `id`
  (REPLICA IDENTITY DEFAULT), por isso `useCargaTime` guarda um índice tarefa → responsáveis para
  saber quem perdeu a tarefa. Toda leitura da carga passa pela fila `criarFilaCarga`: pedido novo
  não cancela o anterior, e leitura em segundo plano que falha não apaga o dado bom. O cache de
  sessão só pinta a abertura; ao montar sempre relê, então o F5 não mostra dado velho.
- **Página:** `src/pages/Atividades.jsx` orquestra: `useCargaTime` (carga do time em lotes de
  3 pessoas, progressivo, cache de 5 min em sessionStorage), `usePlanejador` (todo o fluxo
  formulário → cálculo → comparação → aprovação, extraído sem mudar regra), estado de UI
  (painel lateral com 3 modos: pessoa / atividade / nova; dia selecionado na linha de calor;
  filtro por saúde; agrupamento), atalhos (`C` nova atividade, `Esc` fecha) e o
  contador "n / N" com setas.
- **Componentes** (`src/components/Atividades/`): `KpiStrip` (6 tiles do time), `TeamHeatLine`
  (ocupação do time por dia útil, 10 células), `TeamTable` (pessoas agrupadas por saúde:
  ponto, barra de ocupação com atrasadas e estouro, sparkline de 10 dias, hoje, fila,
  atrasadas, sem data, zumbis, próximo dia livre, além do horizonte, menu de ações),
  `PersonPanel` (KPIs, `CargaDiaria`, alertas, distribuição por cliente, abas fila /
  atrasadas / sem data / zumbis), `IssueList` (atividades planejadas como issues, agrupadas
  por semana / status / responsável), `AtividadePanel` (propriedades + carga no momento da
  aprovação), `NovaAtividadePanel` (composer), `PlannerFloat` ("Planejador · ClickUp":
  sugestão, data forçada com justificativa, comparação com o time, aprovar), `ConfigModal`.
- **Saúde por pessoa** (`src/lib/atividadesCarga.js` → `saudeDe`): sobrecarregado (ocupação
  10d ≥ 100, ou ≥ 3 dias estourados nos 10 dias, ou atrasadas ≥ 2 dias de capacidade, ou horas
  além do horizonte / que não cabem em 60 dias), no limite (≥ 75, 1 a 2 dias estourados ou
  atrasadas > 1 dia), ok (40 a 74), livre (< 40; com 0 tarefas abertas vira "livre suspeito"),
  sem leitura (erro). Score ordena.
- **Motor:** `api/_atividades_engine.js` (puro, testável com Node). Cada task aberta vira
  horas (estimativa nativa > campo "Tipo de tarefa" > "Dificuldade" > padrão), cai no dia do
  vencimento (atrasadas caem em hoje, fim de semana vai para o próximo dia útil), o excesso de
  um dia rola para o seguinte e a tarefa nova entra na primeira capacidade livre. Atrasadas há
  mais de `dias_atraso_maximo` (14) e tarefas sem data ficam fora do cálculo, mas aparecem.
  Devolve também semEstimativa, porStatus, porPasta, sobraFinal, diasEstourados,
  proximoDiaLivre. Datas sempre `yyyy-mm-dd` em `America/Sao_Paulo`.
- **API:** `api/atividades.js` (Node, `maxDuration` 60), **sem ClickUp desde 21/12/2026** (não lê o
  `CLICKUP_API_TOKEN`): actions `config`, `carga` (time, sem tarefa nova, até 30 pessoas por chamada),
  `sugerir`, `disponibilidade`, `concluidas`, `listas` (`projectId` → listas da pasta do cliente no
  VertaTask, `tarefas_pastas.project_id`, sem arquivadas nem pessoais), `criar`, `estimar` e `tipar`.
  As três escritas gravam em `tarefas_itens` **com o JWT de quem chama** (`comoPessoa`), então entram no
  histórico e na outbox, e a tarefa chega ao ClickUp pelo push de sempre (`src/lib/atividades.js` chama
  `/api/tarefas-push` depois de cada uma). `criar`: lista do VertaTask, status "a fazer" (senão o 1º aberto),
  responsável, início/vencimento ao meio-dia de São Paulo, estimativa, tipo, departamento e dificuldade
  pelas horas; registra em `atividades_planejadas` com `tarefa_id` (migration 184; as antigas têm
  `clickup_task_id`/`clickup_task_url`). `estimar` grava `estimativa_min`; `tipar` grava `tipo_tarefa` e as
  horas do tipo como estimativa (é o tipo que define o tempo). `taskId` = id em `tarefas_itens`.
- **Chaves:** pessoa = **id do perfil** em toda parte (`assignees`, `chave` na resposta, `useCargaTime`,
  planejador, `ConfigModal`); o `clickup_user_id` ainda é aceito em `assignees`. Quem não tem ClickUp
  aparece no planejador e na Capacidade como os outros. `capacidade_por_pessoa` é chaveada pelo perfil; o
  motor (`capacidadeDe`) e `capacidadeDia` (indicadores do VertaTask) ainda leem a chave antiga
  (clickup_user_id) enquanto existir; salvar a configuração regrava só pelo perfil. Cliente = projeto da
  pasta do VertaTask (`projetoId` nas concluídas), nunca `clickup_folder_id`. A tarefa do motor tem o id
  e o link do VertaTask. Self-check: `node scripts/atividades_chaves.check.mjs`.
- **Tipo de tarefa no ClickUp:** o campo se chama `"Tipo de tarefa "` (com espaço no fim) e
  duas opções também ("Otimização ", "Criar Campanha "): sempre comparar com `norm()`. Ao ler
  a task, `value` do dropdown pode vir como `orderindex` (número), não como id da opção; o
  `customFieldValue` do motor resolve os dois. `horas_por_tipo` do `DEFAULT_CONFIG` foi
  calibrado em 2026-10-07 pela mediana das estimativas que o time colocou nas tarefas
  concluídas (6 meses, tipos com 3+ amostras); quase não há tempo rastreado no ClickUp
  (43 tasks com `time_spent` em 3.000), então calibrar por tempo real não é viável ainda.
  No painel da pessoa, cada linha tem o seletor de tipo (`TipoEditavel`) ao lado das horas.
- **Tabelas (migration 083):** `atividades_planejadas` (histórico + `snapshot_carga`) e
  `atividades_config` (linha `global`, editável por admin no `ConfigModal`).
- **Local:** o `vercel dev` entrega às funções `/api/*` as variáveis do ambiente *Development*
  da Vercel mais o arquivo **`.env`** da raiz; o `.env.local` NÃO chega nas funções. As
  `CLICKUP_*` ficam num `.env` (ignorado pelo git) com os valores sem a quebra de linha.
- **Mapeamentos usados:** `tarefas_pastas.project_id` (pasta do cliente) e
  `squads.department_assignments` (responsável sugerido pelo departamento do tipo de tarefa).

### LinksModule — visibilidade na header

`src/components/LinksModule.jsx` — cada link (fixo ou avulso) tem toggle Eye/EyeOff que persiste no campo `hiddenFromHeader[]` dentro do JSONB `links` em `projects_v2`. A header do `ClientProfile` usa um **ResizeObserver** para calcular dinamicamente quantos links cabem no container (substituiu o limite estático `MAX_VISIBLE=5`); quando o container cresce, re-mede e traz links de volta do overflow.

**Softwares conectados (2026-12-17, pedido do Matheus):** no topo do módulo, `src/components/SoftwaresConectados.jsx`
(dentro de um `Section`) mostra um cartão por software, em pares: VertaTask | ClickUp, Meta Ads | Google Ads, Google Chat |
Looker Studio. Todo cartão é o `CartaoSoftware` (`src/components/UI/CartaoSoftware.jsx`): logo (`LogoApp`, SVGs em
`public/logos/`), nome, para que serve, selo (`Conectado`, `Não conectado`, `Atenção`/`Pendente`), o que está vinculado como
link (`Recurso`) e, embaixo, só a ação de conectar. Trocar e desconectar ficam no menu "⋯" e desconectar pede um segundo clique
(conta de anúncio: o "×" da linha, também com confirmação). O contador "N de 6 conectados" fica ao lado do título.
- **VertaTask:** `tarefas_pastas.project_id`. Conectar uma pasta tira a antiga deste cliente e tira a escolhida de quem a tinha; se
  ela existe no ClickUp, o ClickUp do projeto acompanha. "Criar pasta" cria só no VertaTask, com a lista Geral (o push cria no
  ClickUp com a primeira tarefa). Desconectar não apaga tarefas nem mexe no ClickUp.
- **ClickUp:** `projects_v2.clickup_folder_id`/`clickup_list_id`/`clickup_list_url` (lista Geral da pasta), que o Atividades e as
  Otimizações usam. Escolhe entre as pastas do espelho que existem no ClickUp. Selo "Pendente" quando a pasta do VertaTask ainda
  não está lá; "Atenção" quando aponta para outra pasta que a do VertaTask, com o atalho "Usar <pasta>".
- **Meta Ads / Google Ads:** `dashboard_accounts.project_id`, com o `SeletorContas` do Tráfego filtrado pelo canal e o `dash` da
  página (`linkProject`). Cada conta abre o gerenciador pelo `linkGerenciador`, com o id da RPC `dash_ids_contas` (migration 181,
  1 linha do `dash_insights` por conta nos últimos 90 dias; conta parada há mais tempo fica sem link). Conta sem dado nenhum ainda
  não tem canal e aparece nos dois cartões.
- **Google Chat:** `GrupoChat` (conectar, trocar, desconectar e "Criar grupo" = `POST /api/gchat-espaco`, o do onboarding).
- **Looker Studio:** `dashboard_url`; link que não é do Looker vira "Dashboard" com ícone genérico.
Os atalhos do cartão do cliente e o "+ Link" também usam os logos. Clarity não entra: a conexão (token) é gerida no módulo
Comportamento na LP e não guardamos o id do projeto de lá. Sem login, `/dev/hub?secao=links` mostra os cartões com a pasta e o
canal fictícios de `window.__DEV_HUB` (`pasta`, `dash.accountChannels`).

### Tema claro/escuro

A classe `.dark` no `<html>` é a fonte única; `index.html` traz um script anti-FOUC que a
aplica antes da pintura, e `useTheme` (`src/hooks/useTheme.js`) persiste em `localStorage`
na chave `rl_theme`. O toggle fica no menu do avatar da `AppSidebar`.

**Uma paleta no claro e uma no escuro (paleta Verta, desde 14/12/2026; `docs/design-system.md`).**

| Onde | Claro | Escuro |
|---|---|---|
| App em geral, `.ln` (Atividades, VertaTask) incluído | `:root` (`src/index.css`) | `.dark` |
| Dashboard de Tráfego (`public/dash-teste/`) | `:root` do `dashboard.css` + `body.th-fynix` do `theme-fynix.css` | `.dark` e `html.dark body.th-fynix` |

O tema `.fx` deixou de existir em 15/12/2026: virou o padrão (ver "Estilo"). O `.ln` aponta para os
`--rl-*`. O viewer do Dashboard é HTML estático e tem **cópia** dos valores: `:root`/`.dark`
do `dashboard.css` e os `--fx-*` do `theme-fynix.css`. Mudou um token no app, mude nos dois.
Botão preenchido com texto branco usa `rl-fill` (`bg-rl-fill`, `--fx-fill`), não `rl-purple`: no
escuro o `rl-purple` (#6C82FF) é claro demais para texto branco (3.4:1).

No escuro é **um escuro só** (neutros com tom azulado, derivados do navy do Fynix), declarado
em três lugares que precisam andar juntos: `.dark` do `src/index.css`, `.dark` do
`dashboard.css` e `html.dark body.th-fynix` do `theme-fynix.css`.

**Dashboard de Tráfego:** era hex cravado (356 literais) e preso no claro. Agora é todo
`rgb(var(--token))`, e `viewer.html` tem um script que lê `localStorage.rl_theme` (mesma
origem) e põe `.dark` no próprio `<html>`; um listener de `storage` faz o iframe acompanhar
o toggle do app ao vivo, sem reload.

**Armadilha ao mexer no escuro do `theme-fynix`:** `--fx-lime`, `--fx-green` e `--fx-lime-3`
eram usados como texto *e* como fundo de botão preenchido. No escuro isso não inverte junto —
quem preenche virou `--fx-fill`, `--fx-fill-2` e `--fx-fill-hover`, que precisam ficar escuros
o bastante para o texto branco por cima (hoje 5.8:1 e 13.4:1).

### Idioma (i18n, 2026-11-09)

Português (padrão) e inglês, por pessoa: o seletor PT | EN fica no menu do avatar da `AppSidebar` e chama
`mudarIdioma` do `AppContext`, que aplica na hora (sem recarregar) e grava em `profiles.idioma` (migration 130,
`pt | en | null`). No login o idioma do perfil vale sobre o do navegador; perfil sem idioma recebe o que o
navegador tiver em `localStorage['rl_lang']`. Outra aba acompanha pelo evento `storage`. Sem biblioteca:
`src/i18n/index.js` é um store com `useSyncExternalStore`.

**Progresso:** `docs/i18n-checklist.md` (ondas, arquivo a arquivo, com as decisões em aberto: páginas públicas,
mensagens da `/api`, texto da IA). `node scripts/i18n_inventario.mjs [pasta | --arquivo x | --md]` estima quantos
textos em português restam por arquivo; ao traduzir um arquivo, marque no checklist no mesmo commit.

- Dicionários por tela em `src/i18n/locales/pt/<namespace>.js` (fonte) e `locales/en/<namespace>.js`, carregados
  por `import.meta.glob`; a chave começa pelo nome do arquivo (`login.entrar`). `comum.js` tem as ações repetidas.
  Chave que falta no inglês aparece em português; que falta nos dois aparece como a própria chave e avisa no
  console em DEV. Plural `{ one, other }` (+ `zero` opcional; o 0 nunca cai no singular).
- Em componente: `const { t, locale } = useI18n()`; `t('login.entrar')`, `t('x', { nome })`, plural com valor
  `{ one, other }` e `vars.count`. Fora de componente, `t` importado de `src/i18n` (não redesenha na troca).
- Rótulo em constante de módulo guarda a **chave** e é traduzido no render (ver `NAV_SECTIONS` na `AppSidebar`).
- Valor gravado ou comparado nunca se traduz, só o rótulo: `rotulo*` de `src/lib/constants.js` (segmento, negócio,
  maturidade, contrato, serviço, funil, departamento) devolve o rótulo do valor em português.
- `fmtCurrency`/`fmtNum`/`fmtDate` (`src/lib/utils.js`) formatam no locale atual (moeda sempre BRL). Ainda há
  `'pt-BR'` cravado nas telas não migradas; ao migrar, troque pelo `locale` do hook.
- **`/api`:** `apiFetch` e `streamClaude` mandam `X-Idioma`; nas funções, `idiomaDe(req)` / `msg(req, { pt, en })`
  de `api/_http.js`.
- **IA:** a resposta segue o idioma de quem gera via `instrucaoDeIdioma()` (`src/lib/claude.js`) concatenado ao
  `system`, ligado módulo a módulo: só onde a leitura da saída não depende de rótulos em português (regex de
  `# DOR`, `**GANCHO:**`…). Por padrão mantém os rótulos do formato como o prompt escreveu; `{ rotulos: true }`
  traduz também os rótulos (telas que só exibem o texto). Ligado no Roteiros Express (com rótulos) e nos
  wireframes de LP.
- Código que vai para o viewer do Dashboard (`public/dash-teste/vendor/`) não importa `src/i18n`: lê
  `localStorage.rl_lang` (ex.: `src/lib/playbookTextos.js`, `dashboardData.js`, `dashCache.js`). O
  `site-plataforma/index.html` tem mini-i18n próprio.
- **Viewer do Dashboard de Tráfego** (`public/dash-teste/viewer.html`, `anuncio.html`): mini-i18n
  `vendor/viewerI18n.js`, dicionários `vendor/i18n/<ns>.js` (`export default { pt, en }`, um por trecho do viewer:
  `v1`…`v4`, `anuncio`). No viewer a função é `tt('v2.chave')` (`t`, `tr` e `tx` são variáveis locais lá),
  `localeAtual()`/`idiomaAtual()` para formatar; HTML fixo com `data-i18n`. A troca no app chega pelo evento
  `storage` → `idioma-mudou` → redesenha. Todo `fetch` a `/api/*` do viewer leva `X-Idioma` sozinho (embrulho no
  topo do módulo). Texto novo no viewer entra no dicionário do trecho onde está.
- Páginas públicas (sem login): `?lang=en|pt` no link (fica salvo) → escolha salva no navegador → idioma do navegador →
  português, por `aplicarIdiomaPublico()` chamado em `<PaginaPublica>` (`src/components/Publico/`), que envolve toda rota
  de `publicRoutes.jsx` (menos login e reset) e põe o seletor PT | EN (`SeletorIdioma`); `canto="topo"` onde o rodapé é
  ocupado (B2B/B2C). **Rota pública nova vai dentro de `<PaginaPublica>`.** `fetch` direto às funções manda
  `'X-Idioma': idiomaAtual()`. Arquivo de `src/` importado por `api/` (`pedidoTipos.js`, `portalModules.js`,
  `triagemVaga.js`, `copyParaCliente.js`) não importa `src/i18n`: a página traduz por chave.
- Fora do Vite (regras copiadas para rodar no Node: `cascata.js`, `tarefas.js`…) não há
  `import.meta.glob`: os dicionários ficam vazios e `t()` devolve a própria chave, sem quebrar o teste.
- VertaTask: valor que vem do ClickUp nunca se traduz; a tela usa `rotuloStatus`/`rotuloPrioridade`/
  `rotuloTipoTarefa`/`rotuloDificuldade`/`rotuloDepartamento` (`src/lib/tarefas.js`), que em pt devolvem o valor
  como veio.

### Estilo

Tailwind CSS com design system próprio (`rl-*`). Classes utilitárias como `glass-card`, `btn-primary`, `bg-gradient-dark` são definidas em `src/index.css`.

**Unificação em andamento (14/12/2026):** conviviam sete estilos (base `rl`, Fynix `fx`, Linear `ln`, Verta `vt`,
bento da Inicial, viewer do Dashboard e telas sem tema). Ondas 1 a 7 feitas (15/12/2026): uma paleta só (Verta) e uma
fonte só (Sora em `h1`–`h3` e em `text-xl`+ em negrito, pela regra base; Manrope no resto) no app e no viewer, raio 8 nos
controles e 16 no `glass-card`. O `fx` virou o padrão e saiu do código; o `ln` é a variante densa. **Texto só pelas classes
`text-2xs` (11), `text-xs`, `text-13`, `text-sm`, `text-base`, `text-xl`, `text-2xl`** (`text-3xs` só para iniciais em
círculo pequeno), nunca `text-[Npx]`; sombra `shadow-card` no cartão e `shadow-xl` no que flutua. **Botão só por
`btn-primary|secondary|ghost|soft|danger` + `btn-sm`/`btn-lg`**, sem `px-`/`py-`/`text-` por cima. **Texto branco só sobre
`rl-fill`, `rl-red-fill`, `rl-green-fill`, `rl-gold-fill` ou `rl-navy`** (`rl-red`, `rl-green`… clareiam no escuro); barra ou
ponto âmbar é `rl-yellow`. Em `style`/SVG, `corToken('purple', 0.12)` de `src/lib/utils.js`, nunca `${cor}15`. Alvo, escalas e ordem das ondas em
`docs/design-system.md`; catálogo lado a lado em `/dev/design` (só em DEV). **Tela nova não inventa estilo:** cor só
por token `rl-*` (nada de hex nem `gray-500` no JSX), controles pelas classes base ou `src/components/UI/`, modal pelo
`<Modal>`. As descrições de "visual do Linear", "tema Fynix" e "bento" nas seções abaixo descrevem o que existe, não
um padrão a copiar. Conferir: `npm run lint` dá erro em hex, `rgb()` fixo, paleta crua, `text-[Npx]`, `rounded-[Npx]` e janela à mão (também
no GitHub Actions). Não use `eslint-disable`: exceção vai em `ISENTOS` de `scripts/design_regras.mjs`, com o motivo.

### Sidebar global recolhível

`AppSidebar` tem modo recolhido (56px, só ícones com tooltip) para sobrar espaço aos
módulos. Estado em `localStorage` (`app.sidebar.collapsed`), compartilhado entre páginas pelo
hook `useSidebarCollapsed` (evento `app-sidebar-collapsed`). Alterna pelo botão no topo da
sidebar ou pela tecla `[` (fora de campos de texto). Só no desktop; no mobile continua o overlay.

**Recolhe sozinha na página do cliente:** o `AppLayout` tem um `useLayoutEffect` atrelado a
`pathname.startsWith('/cliente/')` que recolhe a sidebar ao abrir qualquer cliente (antes da
primeira pintura) e, ao sair, devolve o estado que o usuário tinha, sem sobrescrever a
preferência global. Trocar de seção (`/cliente/:id/:secao`) não refaz o efeito, então reabrir
a sidebar à mão vale até sair do cliente. O efeito usa `lerRecolhida`/`definirRecolhida`
(exportadas de `AppSidebar.jsx`), **não** o hook `useSidebarCollapsed`: cada instância do hook
registra o atalho `[`, e duas instâncias desfazem o toggle uma da outra.

### Busca geral (Ctrl+K, 2026-12-22, pedido do Matheus)

Paleta que só navega para telas que já existem. `src/components/BuscaGeral.jsx` (carregada sob demanda pelo `AppLayout`, que
ouve Ctrl+K / ⌘K e o evento `EVENTO_BUSCA` do botão "Buscar" da `AppSidebar`), regras puras em `src/lib/buscaGeral.js`
(self-check `node scripts/busca_geral.check.mjs`), textos no namespace `busca`. Sem login: `/dev/busca`.
- **Fase 1 (feita), tudo no navegador, sem consulta de busca no banco:** Clientes (`projects` do AppContext), Seções do
  cliente (`MENU_CLIENTE` × clientes, só quando a busca cita o cliente e a seção, como "personas nomus"; as abas do hub
  `aba:…` ficam de fora por não terem endereço), Pastas do VertaTask (`tarefas_pastas` não arquivadas, pelo nome da pasta ou
  do cliente dela; abre `/tarefas?pasta=`) e Listas (`tarefas_listas`, com a pasta junto, como "geral nomus"; lista pessoal
  fica de fora), duas leituras a cada abertura, Contas do Dashboard (`dash_accounts_public` + `dashboard_accounts_public`,
  duas leituras a cada abertura; abre `/dashboard?cliente=&canal=`), Pessoas (`/colaboradores/:id`) e Páginas
  (`paginasDaBusca` da `AppSidebar`). Fora por decisão: Ferramentas, Biblioteca, ADS Roadmap, Testes A/B e Contratação.
- Todas as palavras, em qualquer ordem, sem acento; seção e página casam pelo rótulo em pt e en. 5 por grupo; churn no fim.
  Vazia, mostra os 5 últimos abertos (`localStorage['busca.recentes']` guarda só as chaves; o nome vem do índice de quem está logado).
- **Permissão:** quem não é admin só acha conta vinculada a cliente que enxerga (o banco abre as contas a todo logado, como
  na Inicial); conta oculta não aparece. O usuário só VertaTask tem a busca com pastas, listas e tarefas (a RLS limita às dos clientes dele).
- **Fase 2 (22/12/2026), só nomes e títulos:** Atas de reunião (`meeting_minutes`: título e data; abre `/cliente/:id/atas?ata=`,
  no primeiro projeto da ata que a pessoa enxerga) e Personas (nome; abre a seção Personas) entram no índice local, em duas
  leituras a mais por abertura; casam pelo título com ou sem o cliente ("ata nomus", "semanal"), nunca só pelo cliente, e a ata
  mais recente vem primeiro. **Tarefas são a única consulta no banco**: `buscarTarefasRelacao` (título, link ou id), com o token
  da pessoa, a partir de 3 letras e 250 ms depois da última tecla; o grupo entra no fim da lista e resposta de busca antiga é
  descartada. Medido em 22/12: 39 ms sem índice (17 mil tarefas); passando de ~300 ms, índice de trigrama. Arquivadas ficam de
  fora e a concluída aparece riscada. Tarefa aberta pela busca não entra nos recentes (não está no índice). Atas e personas
  dependem do corte de 1000 linhas do PostgREST. Busca em conteúdo (descrição, comentário, texto da ata) ficou fora do escopo.
- O Ctrl+K não chega quando o foco está dentro do iframe do Dashboard de Tráfego.

### Tarefas (`/tarefas`): réplica do ClickUp dentro da Área do Cliente

> **ClickUp desligado em 22/12/2026** (pedido do Matheus; `docs/plano-saida-clickup.md`, fase 4). O VertaTask é o único
> lugar de trabalho: nada vai nem vem do ClickUp. A fila `tarefas_outbox` descarta tudo na entrada (migration 188; religar
> = apagar o `trg_tarefas_outbox_desligado`), `/api/tarefas-push` só manda notificações e cards ao Google Chat,
> `/api/tarefas-sync` (cron diário) só roda a recorrência agendada e os avisos do Chat, e `api/clickup-webhook.js`,
> `api/_tarefas_webhook_saude.js`, `/api/clickup` e o painel Sincronização saíram. O token do ClickUp continua na Vercel
> para dois usos: trazer o anexo antigo ao clicar (até 50 MB, `LIMITE_MIGRAR_MB`) e a tela ADS Roadmap. O anexo enviado
> pelo painel vai até 500 MB (`LIMITE_ANEXO_MB`). Os módulos da sincronização (`_tarefas_sync_core`, `_tarefas_push_core`,
> `_tarefas_webhook_core`) e os scripts ficam para consulta e para o `scripts/sincronizar_clickup.mjs`; o que está
> descrito abaixo sobre ida e volta com o ClickUp é histórico. As recorrências que viviam lá foram ligadas aqui por
> `scripts/recorrencias_clickup.mjs` (self-check `node scripts/recorrencias_clickup.check.mjs`).

Substitui o ClickUp na operação. **Visual:** o mesmo do módulo Atividades (frame `.ln`
com tokens `ln-*`, barra superior e barra de views de 44px, `ln-tab`/`ln-pill`/`ln-iconbtn`/
`ln-primary`, linhas de 40px em grid com `ln-row-hover`, detalhe num painel lateral (480px por padrão,
redimensionável) que fica **sempre por cima** da lista (desde 2026-10-27; antes empurrava a partir de 1200px), com fundo
escuro só abaixo de 1200px e botão de expandir; acima disso a lista segue clicável e clicar em outra linha troca a tarefa).
A coluna esquerda do VertaTask (`TarefasSidebar`) recolhe no desktop pelo botão ao lado do título "Tarefas" do cabeçalho
(`localStorage['tarefas.colunaRecolhida']`); em Atividades, que não tem esse cabeçalho, ela aparece sempre. Nada de modal centralizado nem tokens `rl-*` dentro do módulo. Hierarquia idêntica: **Pasta** (uma por cliente, ligada a
`projects_v2` por `project_id`) → **Lista** (com seus próprios statuses em `statuses` jsonb)
→ **Tarefa** (com subtarefas via `parent_id`) → **Comentários**. Tabelas `tarefas_pastas`,
`tarefas_listas`, `tarefas_itens`, `tarefas_comentarios` (migration 084; RLS liberada para
todo `authenticated`; as quatro estão na publicação realtime).

- **Página** `src/pages/Tarefas.jsx`: coluna de pastas/listas (`TarefasSidebar`, dentro do
  frame), barra com Lista/Quadro, agrupamento (status, vencimento, responsável, prioridade,
  lista), filtro de responsável, busca e toggle de concluídas. Atalhos: `C` abre
  a tarefa nova, `Esc` fecha o painel. **Tarefa nova é rascunho** (2026-10-27, `NovaTarefaPanel`): "+ Tarefa"/`C`
  abrem o painel lateral com lista (busca pelo cliente ou pela lista, sem acento), título, propriedades, descrição, subtarefas, relações e checklists, e nada é gravado até "Criar tarefa"
  (Ctrl+Enter; a tarefa, depois as subtarefas na mesma lista e as relações em `tarefas_relacoes`); na pasta a
  lista "Geral" vem marcada, em Minhas/Todas a pessoa escolhe a lista (a última visitada vem marcada) e em Minhas o
  responsável já é ela. Com o painel aberto e largura < 1600, a lista esconde tipo,
  dificuldade, criada e conclusão (`compacto`). Seleção e tarefa aberta vivem na URL
  (`?pasta=`, `?lista=`, `?minhas=1`, `?tarefa=`). Preferências em `localStorage` (`tarefas.*`).
- **Capacidade no calendário da tarefa nova (2026-11-16):** no `NovaTarefaPanel`, escolhido o responsável, o
  calendário do Vencimento pinta cada dia útil pela carga dele no Atividades: **vermelho** = sem tempo (menos de 15 min
  livres no dia, ou a tarefa não cabe até ali somando o livre de hoje até o dia), **amarelo** = cabe, mas o dia já está
  75%+ ocupado, **verde** = cabe e o dia está tranquilo; com vários responsáveis vale a pior. A **data mais factível** é o
  primeiro verde (sem verde, o primeiro amarelo): vira o atalho "Mais factível" no topo do calendário, um contorno verde no
  dia e o botão "mais factível: dd/mm" ao lado do campo, que só preenche no clique (nada é preenchido sozinho). O título de
  cada dia diz horas ocupadas/livres por pessoa. As horas da tarefa seguem o motor (estimativa > tipo > padrão) e mudam
  na hora. Dados: `action=disponibilidade` de `api/atividades.js` (agenda de 60 dias úteis por pessoa, `planejarParaPessoa`,
  só lê o espelho, não precisa do token do ClickUp); regra pura em `src/lib/capacidadeCalendario.js`; hook
  `useCapacidadeResponsaveis` (cache de 2 min por pessoa); `DataCampo`/`CalendarioPrazo` aceitam `capacidade` (sem ela, nada
  muda). Sem login: `/dev/lista` → "+ Tarefa" lê `src/dev/fixtures/disponibilidade.json` (gitignored, a resposta da action).
  **Também nas tarefas que já existem** (2026-11-16): o vencimento da Lista, do Quadro, do Gantt e do painel da tarefa
  (inclusive as subtarefas) usa `DataCampo` com `carga`: só ao abrir o calendário lê a carga dos responsáveis da tarefa
  (uma leitura por calendário aberto, nunca por linha), com `excluir` = id da tarefa (ela sai da agenda, senão as horas
  dela contariam duas vezes) e as horas dela (estimativa > tipo > dificuldade). Concluída ou sem responsável fica sem cor.
  Com o vencimento vazio ou já passado, o calendário pula para o mês da data sugerida.
- **Área compartilhada (2026-10-26):** a página é só a moldura (coluna de pastas, cabeçalho, sincronização,
  Intake, Templates, Analytics, Horas, Atividades). A área de tarefas inteira (abas de views,
  barra, Lista/Quadro/Calendário/Gantt, sidebars da view, seleção em massa, "Aplicar template", painel da
  tarefa, atalhos C/Esc/Ctrl+Enter) é `src/components/Tarefas/AreaTarefas.jsx`, usada também pelo módulo
  **aba Tarefas do hub da página do cliente** (`TarefasDoCliente.jsx` dentro do `HubCentro`, como a aba Resultados;
  travada na pasta ativa do cliente, com as listas dela em cima e `?lista=`/`?view=`/`?tarefa=` na URL do cliente). Mexer na área
  muda os dois lugares. Ganchos: `cabecalho(api)`, `secao(api)` (conteúdo no lugar das views),
  `largura`, `atalhoCriar`, `onIrParaLista`, `onAbrirTemplate`; `api` = `{ listaPadraoId,
  totalAbertas, aguardandoClickup, novaTarefa, recarregar, abrirTarefa, usarModelo, todos, mostrarViews }`. Na pasta, a tarefa
  nova cai na lista "Geral" (ou na primeira, se não houver). No cliente não há sincronização automática.
- **Dados** `src/hooks/useTarefas.js`: lê a estrutura inteira e as tarefas só da pasta/lista
  aberta (paginado de 1000 em 1000), atualização otimista e canal realtime. Trocar status
  passa por `mudarStatus` (calcula `status_tipo` e `data_conclusao`).
- **Realtime e recuperação (2026-11-06):** evento de tarefa só entra na tela se `tarefaEntraNaCarga`
  (`src/lib/tarefas.js`) disser que ela pertence ao que foi carregado: lista, ciclo, "Todas" (aberta) ou
  "Minhas" (responsável). **Carga nova precisa de uma condição lá**, senão a tarefa criada ou editada no
  ClickUp só aparece ao recarregar a página. O realtime não reenvia o que passou com a conexão fora: a cada
  (re)conexão do canal, e ao voltar para a aba (no máximo a cada 30 s), `recuperar` busca as tarefas por
  `updated_at` desde a última conferência (com 5 min de folga) e as passa pelo mesmo filtro; depois de 2 min
  sem conferir, relê também pastas e listas, sem indicador de carregamento. Exclusão definitiva feita aqui por
  outra pessoa durante a queda não é vista (no ClickUp ela vira `arquivada`, que é); a linha some ao recarregar.
- **Desempenho da Lista (2026-10-27; "Todas" tem ~2.200 abertas, ~900 de topo):** cada grupo desenha 50 linhas e
  mais 50 quando o fim chega a ~600 px da área visível (`MaisLinhas`, `IntersectionObserver` no contêiner que rola;
  o botão "Mostrar mais (N)" é a reserva). A `Linha` é memorizada (`igualLinha`): o ctx muda a cada tarefa alterada,
  então a comparação o ignora; o que a linha desenha do ctx entra em `versao` (ListaView), os eventos
  (`EVENTOS_LINHA`) passam por proxies que chamam o ctx atual, e as setas leem irmãs e ordem na hora do clique.
  **Campo novo do ctx que a linha desenha precisa entrar em `versao`**, senão a linha não atualiza. O realtime de
  `tarefas_itens` aplica em lote a cada 150 ms, e `carregarAbertas` pede as páginas em paralelo (`selectParalelo`,
  com desempate por id). Medido no `/dev/lista?x=12` (948 de topo, modo dev): abrir uma tarefa caiu de 2,5 a 4,4 s
  para 70 a 100 ms. A carga continua com `select('*')`: o painel, duplicar e "Salvar como template" usam
  `descricao` e `anexos` da linha carregada.
- **Lista = cara do ClickUp (2026-10-18, pedido do Matheus):** `ListaView.jsx` agrupa por
  **Data de vencimento** por padrão ("Em atraso 47", "Hoje", "Amanhã"…), repete o cabeçalho de
  colunas em cada grupo e usa as colunas na ordem do ClickUp: Nome · Status (pill preenchida,
  BACKLOG cinza) · Tipo de tarefa (pill colorida) · Responsável · Data criada · Data de vencimento
  ("há N dias"/"ontem" em vermelho até 7 dias, "Hoje" verde, "Amanhã" amarelo) · Data de conclusão
  (`data_conclusao`, só leitura: gravada ao ir para um status de concluída ou ao criar já concluída; o trigger
  `trg_tarefas_itens_data_conclusao` da migration 136 garante isso em todo caminho e não deixa a sincronização apagá-la,
  já que o ClickUp devolve `date_done` vazio para tarefa que nasce fechada; aqui por `mudarStatus`/`criarTarefa` ou no ClickUp por
  `date_done`; também ordena e é campo dos filtros avançados) · Prioridade
  (bandeira) · Estimativa de tempo (ampulheta) · Cliente (pílula cinza discreta,
  com o projeto da pasta). Os editores de
  `Campos.jsx` aceitam `render` para trocar só o gatilho visual. Com o painel aberto (`compacto`)
  ficam Status, Responsável, Vencimento, Prioridade e Estimativa. Para conferir sem login:
  `/dev/lista` (só em DEV, lê `src/dev/fixtures/tarefas.json` via `import.meta.glob`).
- **Componentes** `src/components/Tarefas/`: `Campos.jsx` (editores inline em Popover via
  portal: status, responsáveis, data, prioridade, tipo, dificuldade, estimativa, `AdicionarInline`),
  `ListaView` (grid agrupado, subtarefas indentadas), `QuadroView` (kanban com `ln-card` e
  arrastar entre colunas de status/prioridade), `TarefaPanel` (corpo do painel lateral:
  título, propriedades em `dl`, descrição markdown, subtarefas, checklists, anexos no bucket
  `task-attachments`, comentários). Status é o círculo do Linear na cor do status do
  ClickUp (`StatusIcon`); prioridade é a bandeira na cor do ClickUp (`PrioridadeIcon`, a mesma no Atividades).
- **Helpers** `src/lib/tarefas.js`: statuses padrão, prioridades, opções de Tipo de tarefa /
  Dificuldade / Departamento (as mesmas do ClickUp, com as cores), agrupamentos, datas.
- **Importação do ClickUp**: `scripts/baixar_clickup_tarefas.mjs <saida.json>` baixa o space
  Clientes (pastas, listas, tarefas com `include_closed` e `subtasks`); `scripts/importar_clickup_tarefas.mjs <dump.json> [--dry]`
  faz upsert pelos ids do ClickUp (pasta→projeto por `clickup_folder_id`, mapa manual de nomes
  ou nome normalizado; clientes sem pasta no ClickUp ganham pasta + lista "Geral");
  `scripts/importar_clickup_comentarios.mjs` traz os comentários das tarefas ABERTAS (as
  fechadas seriam ~10 mil requests). Responsáveis sem perfil ativo ficam em
  `responsaveis_extra` (nome/iniciais/cor do ClickUp). Importado em 2026-09-15: 72 pastas,
  135 listas, 11.745 tarefas (3.653 subtarefas, 1.962 abertas).
- **Sincronização ClickUp → VertaTask** (reescrita em 2026-10-18 para o espelho ficar fiel).
  A lógica mora em `api/_tarefas_sync_core.js` (`sincronizar()`), usada por dois chamadores:
  `api/tarefas-sync.js` (Node, 60s: cron diário `0 9 * * *`, botão "ClickUp há X min" em
  /tarefas e automático ao abrir a página; ver "Plano de 29/10" abaixo) e `scripts/sincronizar_clickup.mjs`
  (local, sem limite de tempo; `--completo` passa por TODAS as tarefas, `--reconciliar`
  confere o que sumiu do ClickUp, `--since=ISO`, `--sem-comentarios`, `--espacos=id,id`).
  Mão única: nunca escreve no ClickUp (a volta é a outbox, abaixo). O mapeamento ClickUp→linha vive em
  `api/_tarefas_clickup_map.js` (`mapTarefa`, `mapLista`, `mapPasta`, `comHora`).
  - **Spaces:** cobre Clientes, Operações e PROMPTS (`SPACES_PADRAO`; env opcional
    `CLICKUP_SYNC_SPACE_IDS`). Templates e o space privado "Matheus" ficam de fora. Pastas e
    listas guardam `clickup_space_id`/`espaco` (migration 099); a `TarefasSidebar` mostra as
    pastas de Clientes na seção de sempre e os outros spaces em seções com o nome do space.
  - **Estrutura:** cria pastas/listas novas e ATUALIZA nome, ordem, arquivada, datas da lista
    (`data_inicio`/`data_vencimento`), statuses e o vínculo pasta→projeto quando ainda não
    há; pastas e listas arquivadas no ClickUp ficam `arquivada=true`. Desde 2026-11-03 toda
    rodada (também a do botão) arquiva aqui a pasta/lista ligada ao ClickUp que não veio entre
    as ativas de lá, sem chamada a mais: antes, lista arquivada dentro de pasta ativa só era
    vista no `--completo` (uma chamada por pasta) e o webhook não recebe evento de lista. Pega
    também a apagada ou movida para um space fora da sincronização; space que volta sem nada
    é pulado. As tarefas dessas listas não são arquivadas.
  - **Tarefas:** alteradas desde `tarefas_sync.ultimo_inicio` - 15 min (ou todas em
    `--completo`), com subtarefas e fechadas. Pais que faltam são buscados um a um em rodadas
    até fechar a hierarquia; a gravação é por **profundidade** (pais antes dos filhos, também
    entre lotes de 200), e filho cujo pai não pôde ser gravado fica sem pai + aviso. Isso
    corrigiu o `tarefas_itens_parent_id_fkey` que travou o cron de 14/10 a 18/10/2026.
    Campos novos: `data_fechamento` (date_closed), `vencimento_com_hora`/`inicio_com_hora`
    (no ClickUp, data sem hora fica às 04:00 de São Paulo = 07:00 UTC; a flag é inferida por
    isso, o endpoint do time não devolve `due_date_time`), `clickup_removida_at`.
  - **Reconciliação** (`?reconciliar=1` / `--reconciliar`): lista as abertas no ClickUp e
    compara com as abertas aqui; o que sumiu de lá é rebuscado: fechada/movida → atualiza,
    apagada (404) → `arquivada=true` + `clickup_removida_at`.
  - **Conflito:** `clickup_sync_at` marca a última escrita da sincronização e o trigger de
    `updated_at` não a bumpa (migration 085; a 099 corrigiu o trigger, que quebrava qualquer
    UPDATE em `tarefas_listas` por acessar `new.clickup_sync_at` fora de `tarefas_itens`).
    `updated_at > clickup_sync_at` = editada na Área; nesse caso, se o ClickUp estiver mais
    antigo que a edição, a tarefa é pulada (`puladas_conflito`), senão o mais recente vence.
  - **Não vem do ClickUp:** tempo rastreado (`time_spent` exige o endpoint de time
    entries). Tarefa **arquivada** no ClickUp vem numa segunda passada com `archived=true`
    (o `/team/task` sem isso não devolve arquivadas; até 2026-11-03 elas seguiam abertas no
    espelho e contando na Capacidade do time), na rodada do cron e no script, além do webhook.
    Comentários só das abertas que mudaram (máx. 40 no
    endpoint, 400 no script). Dependências e links vêm desde 30/10/2026 (ver "Relações ⇄ ClickUp"
    abaixo).
  - Auth do endpoint: `CRON_SECRET` ou JWT. Para testar local: `node scripts/sincronizar_clickup.mjs --since=<ISO>`.
  - **Trava (migration 109, 2026-10-23):** uma rodada de `/api/tarefas-sync` por vez.
    `tarefas_sync_travar('clickup', 90)` marca `tarefas_sync.rodando_desde`; quem chega com
    outra em andamento recebe `{ ok: true, emAndamento: true }` sem chamar o ClickUp (o /tarefas
    mostra um toast) e o `finally` solta com `tarefas_sync_soltar`. Passados 90 s a trava vale
    como morta (a função tem 60 s), então uma rodada que estourou não prende as seguintes. As
    duas RPCs só rodam com a chave de serviço.
  - **Webhook (`api/clickup-webhook.js`, 2026-10-23):** caminho principal das mudanças do dia a
    dia; o polling acima vira rede de segurança. Handler Web (`export async function POST`) para
    ler o corpo cru: `X-Signature` = HMAC-SHA256 do corpo com `CLICKUP_WEBHOOK_SECRET`
    (comparação em tempo constante; errada = 401). `CLICKUP_WEBHOOK_ID`, se definida, descarta
    eventos de outro webhook. A lógica é `processarEventoTarefa` em
    `api/_tarefas_webhook_core.js`: lê só a tarefa do evento (`GET /task/{id}`), descarta o que
    não é dos spaces sincronizados, cria lista/pasta que ainda não existam, grava o pai que
    faltar antes do filho e aplica as mesmas regras de conflito e de mesma versão da rodada. A
    regra de mesma versão é o que evita o eco: o push grava o `date_updated` que o ClickUp
    devolveu, então o evento da nossa própria escrita chega como `sem_mudanca`. `taskDeleted`
    ou 404 = `arquivada` + `clickup_removida_at`; **401 não arquiva** (token vencido também
    responde 401). Evento de comentário relê os comentários da tarefa (idempotente). Também
    traz os anexos do ClickUp da tarefa. **Evento de tarefa com item da outbox `processando`
    (ou `pendente` há menos de 2 min) é ignorado**: o push está escrevendo essa tarefa e grava
    ele mesmo o vínculo e a versão final. Linha que já existe mantém `created_at`/`criado_por`
    (o upsert antigo trocava o autor pelo dono do token; a rodada periódica segue a mesma regra). Erro ao processar responde 200 com `ok: false` (o
    ClickUp suspende webhook que falha muito) e o último evento fica em `tarefas_sync`, linha
    `clickup_webhook`. Registro: `node scripts/registrar_webhook_clickup.mjs [listar | criar
    --url= | atualizar --id= | apagar --id=]`, um webhook para o workspace inteiro; o secret só
    aparece na criação.

#### VertaTask (evolução do `/tarefas`, migration 094)

O módulo passou a se chamar **VertaTask** (rótulo na sidebar e no breadcrumb; a rota continua
`/tarefas`, há links gravados em chat e notificações). Ganhou seções próprias, via
`?aba=` (sem `aba` = Tarefas; as válidas estão em `ABAS` de `Tarefas.jsx`, qualquer outra cai nas tarefas): **Intake** e **Templates**
(`?aba=templates[&template=<id>]`), mais a view **Calendário** ao lado de Lista/Quadro. Inspirado no Plane.
(Os **Modules** do Plane existiram de 16/10 a 22/10/2026 e foram removidos a pedido do Matheus: toda
tarefa de um cliente fica na pasta/lista dele. Ver "Templates" abaixo e a migration 108.)

**Sprints, Cycles, Etiquetas e Pages saíram em 15/12/2026** (pedido do Matheus, sem uso: zero sprints, cycles e etiquetas, e só
duas páginas "Sem título"), junto com o Planejamento Anual das Ferramentas do cliente, que nunca salvou (a coluna da migration
028 não existe no banco). Só o código saiu. **No banco continuam, sem uso:** `tarefas_sprints`, `tarefas_sprint_pessoas`,
`tarefas_sprint_metas`, `tarefas_sprint_itens` e as RPCs `tarefas_sprint_*` (128/129), `tarefas_ciclos`, `tarefas_etiquetas`,
`tarefas_paginas`, `tarefas_paginas_versoes` e as colunas `ciclo_id` e `etiquetas` de `tarefas_itens`, citadas por
`vertatask_analytics`, pela cópia da recorrência e pelo gatilho do histórico: mude essas funções antes de apagar. As `tags`
do ClickUp são outra coisa e continuam.

- **Tabelas** (migration 094, RLS liberada para todo `authenticated`, realtime ligado):
  `tarefas_intake` (titulo, descricao, origem, `origem_ref` único para idempotência de quem alimentar
  a fila, `project_id`, prioridade, `status` pendente/aceito/recusado, `tarefa_id`, `motivo_recusa`,
  `payload`).
- **Dados:** `src/hooks/useVertaTask.js` (intake, views e templates, com realtime). Regras puras em `src/lib/vertatask.js` (dias e
  origens do Intake). Agrupamento gravado que não existe mais ("Module", "Cycle") volta ao padrão por `agrupamentoValido`.
- **Componentes** (`src/components/Tarefas/`): `IntakeView` (aceitar cria a tarefa na lista "Geral"
  da pasta escolhida com o responsável escolhido; recusar guarda o motivo; recusados podem voltar
  para a fila), `CalendarioView` (tarefas de topo no dia do vencimento).
- **Quem alimenta o Intake hoje:** só o botão "Novo pedido". Ligar a reprovação de anúncio
  (`api/anuncios-aprovacao.js`), a Central de Otimizações e o playbook é a próxima etapa (inserir em
  `tarefas_intake` com `origem` e `origem_ref`).
- **Visual:** a página usa `ln vt`. O visual da Verta (Sora nos títulos e Manrope no corpo, cartões
  brancos de borda 1px e raio 12, `ln-card`, `ln-pill`, `ln-tab`, `ln-primary` e `ln-input` com o look
  do protótipo) era do escopo `.vt` e desde 14/12/2026 vale para todo `.ln`; a classe `vt` ficou no JSX
  sem efeito. As cores são as do app (`--ln-*` = `--rl-*`). Lista agrupada em
  cartões sobre fundo `ln-bg`. Os componentes continuam usando só `ln-*`.
- **Estrutura igual à do protótipo:** a coluna esquerda (`TarefasSidebar`) tem a marca, a navegação
  (Intake com contador, Minhas tarefas, Todas as tarefas, Templates…) e a
  árvore Clientes (pasta → listas, com bolinha colorida e abertas carregadas). O cabeçalho é só o
  título da seção (Sora 20px) com o breadcrumb da pasta/lista; as seções não ficam mais em abas no
  topo. "Todas as tarefas" = `?todas=1` (`carregarAbertas`: tudo que não está concluído).
  As concluídas dali vêm à parte (`carregarConcluidas`, 2026-12-15): o período do filtro "Data de conclusão"
  (`periodoConclusao` em `filtrosTarefas.js`) ou, sem período, todas (~14 mil, em segundo plano; ~5 s). Só o Gantt
  desenha as dos últimos 30 dias nesse caso, com aviso: a biblioteca trava ~18 s com 14 mil barras. Filtrar por data de
  conclusão mostra as concluídas em qualquer escopo, mesmo com o botão da barra desligado.
- **Retorno visual da área de tarefas (2026-12-15):** no `AreaTarefas`, a barra e os painéis usam `configAtual`/`busca` (na
  hora) e os filtros, grupos e a view usam `tela` (`useDeferredValue`); enquanto a nova não fica pronta (`atualizando`) a
  view antiga continua na tela, esmaecida, com a linha `.ln-progresso` no topo, as duas só depois de 150 ms. Trocar de
  pasta não adia. **Código novo: o que a pessoa edita lê `configAtual`; o que desenha tarefas lê `config`.**
  Abaixo da busca de Clientes há o filtro por squad (2026-12-04; pasta → `projects_v2.squad`, mais "Sem squad"),
  lembrado em `localStorage['tarefas.squadFiltro']`; só filtra a seção Clientes, os outros spaces ficam como estão.
- **Visualizações (views) dentro da pasta (2026-10-26, migration 112; o arquivo nasceu como 110 e foi renumerado ao juntar com a 110 do outbox):** abas no modelo do ClickUp, sem
  a antiga seção "Views salvas" da coluna esquerda. Desenho aprovado no protótipo `/dev/prototipo-views`
  (branch `prototipo-views-na-pasta`, já apagado).
  - **Escopo** (`escopoDaSelecao` em `src/lib/viewsTarefas.js`): pasta do cliente (vale para a pasta e as
    listas dela), "Minhas" ou "Todas". Lista solta não tem escopo: só as 4 padrão, sem salvar.
  - **Abas** (`AbasViews` em `BarraViews.jsx`): as 4 padrão (Lista, Quadro, Calendário, Gantt; a Planilha saiu em 2026-10-26 por repetir a Lista, e a linha `padrao_tipo = 'planilha'` que o check da 110 ainda aceita não é mais criada)
    e depois as salvas do escopo, mais "+ Visualização". As padrão também são linhas de `tarefas_views` (a 113 trava nelas dono, escopo, pasta e padrao_tipo; só nome e config mudam)
    (`padrao_tipo`), criadas na 1ª vez que alguém salva uma (`salvarViewPadrao`): qualquer pessoa edita,
    ninguém exclui, sempre públicas, tipo fixo. **Exceto em "Minhas tarefas"** (migration 114): lá cada pessoa tem as
    suas padrão (uma linha por tipo e dono, privada, só o dono edita; `padraoPessoal` em `viewsTarefas.js`). As salvas são públicas ou privadas; privada só o dono vê e edita; **compartilhada (pública) qualquer pessoa edita nome e configuração** (migration 120), mas mudar quem vê e excluir continuam só do dono (`souDonoView` em `AreaTarefas.jsx`; o trigger `tarefas_views_padrao_imutavel` barra o resto).
    A aba ativa vai na URL (`?view=lista` nas padrão, `?view=<uuid>` nas salvas) e fica lembrada por
    escopo em `localStorage` (`tarefas.viewAtiva.<escopo>`).
  - **config** (jsonb): `{ tipo, agrupar, subtarefas, responsaveis[], concluidas, filtros }`;
    `normalizarConfig` também lê o formato antigo (view/filtroResp/mostrarConcluidas).
  - **Rascunho:** a tela mostra o rascunho da view ativa (`rascunhoView` em `Tarefas.jsx`). Mexer pela
    barra (`FerramentasView`) só muda a tela e acende o botão dividido "Salvar visualização ▾" (salvar,
    Ctrl+Enter fora de campos; salvar como nova; reverter). A sidebar de configurações
    (`PainelConfigView`, engrenagem) grava na hora. Quem não pode editar a view mexe só na tela e salva
    como nova.
  - **Barra:** à esquerda o agrupador e o modo das subtarefas; à direita busca (ícone que vira campo),
    filtros (funil, com contador e ponto laranja se diferem dos salvos), responsáveis (múltipla seleção;
    nenhum = todos), concluídas, engrenagem e "+ Tarefa ▾" (a seta é o `ModelosMenu`
    de templates). O "Nova tarefa" e o "Templates" do cabeçalho só aparecem nas seções sem essa barra.
  - **Subtarefas:** Recolhidas (padrão) e Expandidas (`ctx.expandirTudo`) ficam sob o pai e os filtros e o
    agrupamento olham só o pai, como no ClickUp; Separar avalia e agrupa cada subtarefa sozinha, sem
    aninhar, com "↳ pai" ao lado do título (`ctx.rotuloPai` da `ListaView`). **Filtro por data de conclusão separa sempre**
    (`subtarefasEmVigor` em `viewsTarefas.js`, 15/12/2026): a subtarefa costuma terminar antes da mãe e, filtrando só a mãe,
    ela sumia. A config da view não muda; o menu mostra Separar e trava as outras opções. Na tela use `subtarefasEmVigor`, não
    `config.subtarefas`. Teste do caso: `node scripts/filtros_conclusao.check.mjs`.
  - **Filtros avançados** (`PainelFiltros.jsx` + motor em `src/lib/filtrosTarefas.js`):
    `{ op, grupos: [{ op, regras: [{ campo, operador, valor }] }] }`. Condição conforme o tipo do campo
    (opção, lista, data com períodos/antes/depois/atrasada, número, texto); E/OU dentro do grupo e entre
    grupos (1º "Onde", 2º seletor, 3º+ o mesmo E/OU em texto); regra incompleta não filtra. Somam (E) com
    os da barra e são rascunho da view, como a barra. No campo Lista cada
    opção mostra a pasta (cliente) ao lado e a busca acha pela lista, pela pasta ou pelo projeto, sem acento (`opcoesDeLista`). Em Todas e Minhas há também o campo
    **Squad** (squad do cliente: lista → pasta → `projects_v2.squad`, via `ctx.squadDe` em `passaFiltros`; campos por escopo em
    `camposDoEscopo`).
  - **Sidebars** à direita (340 px; filtros 600 px): empurram o conteúdo quando sobra largura, senão
    sobrepõem; Esc fecha; abrir uma tarefa fecha a sidebar e vice-versa.
  - **config** também guarda `ordenar` (`{ campo, dir }`: cabeçalhos da Lista clicáveis, sobe → desce →
    ordem manual; `ordenarPorCampo` em `src/lib/tarefas.js`, vazios sempre no fim; vale para as subtarefas
    abertas), `calendario` (`mes` | `semana`) e `colunas` da Lista (`{ ordem, ocultas }`, null = padrão; ver abaixo).
  - **Colunas da Lista:** ordem e visível/oculta por view (`COLUNAS_LISTA`, `normalizarColunas`, `colunasVisiveis` em
    `viewsTarefas.js`; editor `ColunasLista.jsx`: arrastar pela alça ou ↑↓ com ela em foco, olho, "Restaurar padrão").
    O Nome é fixo e sempre visível; coluna nova entra no fim, visível. Abre pelo "+" no fim do cabeçalho de colunas
    (rascunho, como a ordenação) ou na sidebar de configurações (grava na hora). Com o painel da tarefa aberto
    (`compacto`) valem só as colunas da versão compacta, na ordem da view. Ocultar a coluna ordenada tira a ordenação
    (`patchColunas`).
  - **Largura do Nome:** só a coluna Nome é redimensionável, pela alça na borda direita do cabeçalho (arrastar, ← → de
    20 px com ela em foco, duplo clique volta ao automático = `minmax(420px, 1fr)`). **Não é da view** (desde
    2026-10-27): é preferência local, `localStorage['tarefas.larguraNome']` (px, 200 a 900, `normalizarLarguraNome`),
    a mesma em todas as views; `larguraNome` antigo gravado em views é ignorado. Enquanto arrasta, todos os grupos mudam juntos.
  - **Largura do painel da tarefa:** alça na borda esquerda (`AlcaPainel` em `AreaTarefas.jsx`: arrastar, ← → de 20 px,
    duplo clique volta a 480), entre 380 e 1000 px, em `localStorage['tarefas.larguraPainel']`. Como o painel fica
    por cima, a lista não muda de largura e não entra no modo `compacto` por causa dele.
    Setas ↑↓ no hover da linha mudam a ordem manual (`posicao`, não vai para o ClickUp); com ordenação por
    coluna, a primeira seta congela a ordem da tela como manual, tira a ordenação e então move.
  - **Tabela de subtarefas no painel da tarefa (15/12/2026, pedido do Matheus, `SubtarefasTabela.jsx`):** cada subtarefa é
    uma linha com colunas editáveis (as células da Lista). Catálogo em `COLUNAS_SUBTAREFAS` (`viewsTarefas.js`): Prioridade,
    Vencimento e Responsável vêm por padrão, as demais (tipo, dificuldade, departamento, status…) entram pelo "+" do
    cabeçalho, com o mesmo `EditorColunas` da Lista. Clicar no título da coluna classifica (sobe → desce → ordem manual).
    Colunas e classificação são de quem usa (`localStorage['tarefas.subtarefas.colunas' | '.ordenar']`), iguais em todas as
    tarefas; a ordem manual (arrastar pela alça, ou ↑ ↓ com ela em foco) grava `posicao` e vale para o time e para a Lista.
    **Marca da ordem manual: `posicao <= -1000`** (`PASSO_POSICAO`, `posicoesEmOrdem`: as irmãs viram -n*1000…-1000). O
    ClickUp manda orderindex negativo só de um dígito e tarefa criada aqui nasce com `Date.now()`, então sem a marca a tela
    segue a data de criação, e subtarefa nova entra no fim. A sincronização e o webhook preservam a posição marcada de subtarefa
    (`posicaoNaSync` em `api/_tarefas_clickup_map.js`); trocar de mãe zera a marca. Quem renumera irmãs (Lista, Gantt, tabela)
    usa `posicoesEmOrdem`/`moverSubtarefa`. A ordem manual de tarefa de topo ainda pode ser trocada pelo orderindex do ClickUp.
    Conferir sem login: `/dev/cascata` (arrastar e editar de verdade, em memória) e `/dev/lista` (dados reais, só leitura).
  - **Calendário:** Mês ou Semana, sempre de domingo a sábado (igual aos grupos de vencimento da Lista e
    aos períodos "Esta semana"/"Próxima semana" dos filtros). Na Semana cada dia é uma coluna com todas as
    tarefas; no Mês, "+N mais" abre a semana do dia.
  - **Gantt (2026-11-03, `@jaeungkim/gantt-chart` 1.7.0, MIT, versão fixa):** `GanttView.jsx`, carregado sob demanda pelo
    `AreaTarefas` (chunk próprio de ~33 kB gzip). Arrastar move, as bordas mudam a duração, os pontos nas pontas ligam
    duas tarefas (só Fim → Início = `bloqueia`, gravado em `tarefas_relacoes` + `agendarPush`; clicar na seta apaga), clique
    abre o painel, Ctrl+roda ou os botões trocam a escala (Dia/Semana/Mês/Trimestre, em `localStorage['tarefas.gantt.escala']`),
    encaixa em dia útil. Toda mudança de data vai pelo `ctx.onAtualizar`, então passa pela **cascata** (o diálogo "Mover N
    tarefas") e pela outbox; enquanto o diálogo está aberto a tela mostra o gesto e, cancelado, a barra volta. Desfazer/Ctrl+Z
    desfaz o último gesto do Gantt regravando as datas anteriores (a cascata pergunta de novo). Subtarefas ficam sob o pai,
    cuja barra a biblioteca calcula pelas filhas (pai **sem datas próprias** com subtarefas datadas entra mesmo assim, como
    resumo delas e travado, `allowMove: false`: sem datas no pai não há deslocamento para a cascata; as filhas movem; sem
    isso ele sumia e as filhas apareciam soltas); mover o pai grava só o pai (a cascata leva as subtarefas abertas) e o
    deslocamento da barra é aplicado às datas gravadas do pai, não à barra (`patchesDeDatas` em `src/lib/gantt.js`). Ordem
    das linhas: seletor **"Ordenar por"** na barra do Gantt (Início, Vencimento, Manual), gravado no
    `ordenar` da view do Gantt como rascunho (acende "Salvar visualização"); sem nada gravado, ou com outra ordenação = **Início**
    (`campo: 'inicio'` em `ordenarPorCampo`: início da barra, ou o vencimento); **Manual** = `posicao`, a mesma das setas da
    Lista. **Lista de tarefas à esquerda é nossa** (`GanttLista.jsx`; a biblioteca não tem colunas e roda com
    `showTaskList={false}`, só com a linha do tempo): mesmas linhas e ordem (`sequence`, sem as filhas de quem está
    recolhido), linha de 36 px, cabeçalho da altura do da biblioteca (`.gantt-header-wrapper`), e a rolagem vertical é a
    da biblioteca (lida em captura no contêiner, porque o elemento que rola é interno dela; a roda sobre a lista rola lá).
    **Colunas** pelo botão "Colunas" da barra, com o mesmo editor da Lista (`EditorColunas` com `catalogo`): `COLUNAS_GANTT`
    em `viewsTarefas.js`, gravadas em `config.colunasGantt` da view (rascunho); padrão = Responsável, Início e Vencimento
    (`OCULTAS_GANTT`). As células são as da Lista (`Celula`, exportada), editáveis, e o Gantt tem Início, Vencimento
    (dd/mm) e Duração (dias úteis) próprias. Largura do Nome arrastável, local (`localStorage['tarefas.gantt.larguraNome']`).
    **Barra:** à esquerda o que muda a lista (Ordenar por, Expandir/Recolher tudo, Colunas, contagem); à direita a linha do
    tempo (Desfazer, Hoje, Ajustar, escala). **Arrastar uma linha** pela alça da lista grava `posicao` entre a de cima e a de baixo
    (renumera se repetidas; não vai para o ClickUp; trocar de pai é recusado) e, vindo de Início/Vencimento, **congela a ordem
    da tela** (renumera os grupos de irmãs fora da ordem manual) e passa a view para Manual. Desfazer volta as posições e a
    ordenação anterior. **Recolher/expandir:** começa como o modo de subtarefas da view (Recolhidas, o padrão, mostra só
    as de cima com a barra-resumo; Expandidas abre tudo); a seta de cada linha e o botão "Expandir tudo"/"Recolher tudo"
    mudam só a tela (`collapsedIds` controlado), e trocar o modo na view recomeça. O agrupamento
    da view é ignorado no Gantt. Em "Separar" as linhas ficam soltas e não arrastam. A biblioteca lê
    'YYYY-MM-DD' como meia-noite UTC e o **fim é exclusivo** (um dia = D até D+1); a conversão mora em `src/lib/gantt.js`.
    Sem login: `/dev/gantt` (só em DEV, fixture gitignored; `?fixture=boavida` = `tarefas-boavida.json`, pasta real da Boa
    Vida Stays com as relações; `?x=N` multiplica) e o Gantt do `/dev/cascata`. Medido no `/dev/gantt?x=40` (2.120 linhas,
    modo dev): soltar a barra leva ~1 s; numa pasta de cliente é imediato.
  - **Minhas tarefas:** o filtro de responsável da barra e da sidebar fica travado (é sempre você); o campo
    Responsáveis dos filtros avançados continua.
  - **Status por tarefa:** Minhas/Todas misturam listas; `ctx.statusesDe(item)` faz o seletor de status
    (Lista) e os cartões mostrarem só os status da lista da tarefa, e o Quadro por status recusa
    soltar numa coluna que não existe na lista da tarefa arrastada.
  - **Subtarefas fora da Lista:** Expandidas só existe na Lista (nas outras fica desabilitada e vale como
    Recolhidas); em Separar, Quadro/Calendário/Gantt mostram o pai (`ctx.nomePai`).
- **Paridade com o Plane (migration 095, 2026-10-16).** Reimplementado do zero a partir do que o
  repositório do Plane faz (o código dele é AGPL-3.0, nada foi copiado):
  - **Relações** (`tarefas_relacoes`: bloqueia, duplica, relacionada; o inverso é calculado na tela).
    Sincronizadas com o ClickUp desde a migration 126 (dependência / link; ver "Relações ⇄ ClickUp").
    O formulário (`ListaRelacoes`) oferece também "Bloqueada por" (`linhaRelacao` grava "alvo bloqueia esta") e
    fica aberto depois de cada escolha, para adicionar várias em seguida (Esc ou ✕ fecha).
    **Busca da relação (2026-11-09, `src/lib/buscaRelacao.js` + `useBuscaRelacao`, no painel e na tarefa nova):**
    aceita título (todas as palavras, qualquer ordem, sem acento: o ilike troca vogais e "c" por `_` e o filtro exato
    é feito no navegador), link do VertaTask/uuid, link do ClickUp ou o id do ClickUp. Cada resultado mostra status,
    cliente › lista, "↳ pai", vencimento e responsáveis; ordem: abertas antes de concluídas, depois família
    ("mesma entrega": pai, irmãs, subtarefas), mesmo cliente e o resto. "Só deste cliente" vem ligado quando a
    tarefa tem pasta; desligado, a pasta é lida à parte para o limite de 200 da busca geral não cortá-la. O
    `ListaRelacoes` aceita `escopo` e `membrosMap`; sem contexto nos resultados (templates) mostra só o título.
    **Bloqueada na Lista (2026-11-09):** a linha mostra o mesmo triângulo amarelo do "Bloqueada por" do painel (`IconeRelacao` de `SecoesTarefa.jsx`, com o número, se for mais de uma;
    o title lista quem) quando alguma tarefa que a bloqueia ainda está aberta (não concluída nem arquivada).
    `useBloqueios(supabase, t.itens)` no `AreaTarefas` lê as relações `bloqueia` das tarefas carregadas (só os ids
    novos a cada carga, com a bloqueadora embutida) e relê pelo realtime de `tarefas_relacoes`; a situação da
    bloqueadora vem de `t.itens` quando ela está carregada. Vai no ctx como `bloqueadasPor` (está em `versao`).
  - **Histórico** (`tarefas_atividade`, preenchida por trigger `tarefas_log_atividade`; só registra edição
    de pessoa logada, a sincronização do ClickUp usa chave de serviço e fica de fora) e **seguidores**
    (`tarefas_seguidores`, quem comenta ou recebe a tarefa passa a seguir). Trigger de comentário e de
    atribuição escrevem em `notifications` (`tarefa_comentario`, `tarefa_atribuida`, link `/tarefas?tarefa=`).
  - **Views compartilhadas** (`tarefas_views`, `acesso` publica/privada). Desde a migration 112 são as
    abas da pasta; ver "Visualizações (views) dentro da pasta" acima.
  - **Analytics** (`?aba=analytics`): RPC `vertatask_analytics(p_dias)` devolve tudo em um JSON (abertas,
    atrasadas, criadas/concluídas por dia, tempo médio, por status/prioridade/pessoa/cliente).
  - **Gantt** como visão ao lado de Lista/Quadro/Calendário (a Planilha também veio daqui e saiu em 2026-10-26).
  - **Intake:** adiar (volta à fila na data), marcar duplicada, contato de quem pediu, link público
    `/pedido/:token` (`api/intake-publico.js`, edge, `client_share_token`, 8 pedidos/hora por cliente) e entrada
    automática por `api/_intake.js` (`registrarIntake`, idempotente por `origem_ref`) quando o cliente
    **reprova** anúncio, LP (`api/anuncios-aprovacao.js`) ou copy (`api/copy-aprovacao.js`).
  - **Pedido do cliente por tipo (2026-10-27):** o `/pedido/:token` virou formulário em 3 etapas (tipo →
    detalhes → revisão). Tipos e campos vivem em `src/lib/pedidoTipos.js`, lido pela página
    (`PedidoPublico.jsx`), pelo servidor (valida com `validarPedido`, monta título e descrição markdown com
    `montarPedido`) e pelo Intake: Criativo estático, Criativo de vídeo e Landing page (espelham
    `tarefas_modelos.nome` em `template`), Nova campanha, Orçamento, Alteração de WhatsApp e Outras. Campo
    `drive` = link do Google Drive conferido **sem login** pelo servidor (`GET ?token&drive=URL`: pasta/arquivo
    aberto dá 200 com o nome no `<title>`, fechado cai em `accounts.google.com` ou 401, apagado 404); fechado
    barra o envio, e o POST confere de novo. O pedido grava `payload` `{ versao: 2, tipo, template, prazo,
    respostas, itens }`; o cartão do Intake mostra os `itens`, e para tipo com template oferece **Aplicar
    template** (`api.usarModelo(tpl, listaGeral, pedido)` do `AreaTarefas`: o pedido vai para a descrição da
    tarefa raiz e sai da fila como aceito). "Só uma tarefa" usa `payload.prazo` como vencimento. O GET devolve
    `prazos` (dias úteis até publicar, lidos do template) para a dica de prazo. Rascunho do formulário em
    `localStorage` (`pedido.rascunho.<token>`) e nome/contato lembrados (`pedido.contato`). POST sem `tipo`
    (formato antigo) continua aceito.
  - **Não portado de propósito:** pontos de estimativa (usamos `estimativa_min`), rascunhos, sticky notes,
    favoritos, webhooks/API pública, importadores.
- **Templates (construtor, 2026-10-22, migrations 107/108):** receita reutilizável de uma entrega
  (ex.: "Criação de Landing Page") aplicada na lista de um cliente. Substituiu os Modules e o antigo
  "Modelo de tarefa" (que guardava uma tarefa só, com subtarefas só de título).
  - **Dados:** `tarefas_modelos` (`nome`, `descricao`, `itens` jsonb, `dono_id`, `updated_at`; RLS do time,
    realtime). `itens` é uma árvore tarefa → subtarefas; cada item tem os atributos da tarefa
    (descrição, prioridade, tipo, dificuldade, departamento[], estimativa, checklists), o
    **prazo relativo** (`inicio_dia`/`vencimento_dia` em **dias úteis** depois da data de início; D+0 =
    o próprio dia), a **regra de responsável** (`responsavel.modo`: `departamento` = pessoa que o squad
    do cliente designou ao departamento em `squads.department_assignments`, com o alias
    `DEPARTAMENTO_ALIAS_SQUAD` de `constants.js`, exceto o departamento **Cliente**, que vai para o perfil
    do usuário Cliente do ClickUp, `CLICKUP_USUARIO_CLIENTE` = 84048101, achado por `perfilDoUsuarioCliente`;
    `pessoa` = fixa; `nenhum`) e `depende_de[]` (ids de
    outros itens). O formato e as regras puras (dias úteis, validação de ciclo, `planejarAplicacao`,
    `templateDaTarefa`, edição da árvore) estão em `src/lib/templates.js`; `itensDoTemplate` ainda lê
    o `payload` antigo, que a 107 converteu e a 108 apaga.
  - **Telas (com a cara da lista de um cliente, 2026-10-22):** as três reaproveitam a `ListaView`, que
    ganhou ganchos opcionais sem mudar a lista de tarefas: `colunas` (troca as colunas),
    `ctx.renderCelula(k, item)` (célula própria; `undefined` = célula padrão), `ctx.numeroLinha(item)` (número
    antes do título: "1", "1.2"… na ordem do template, `numeracao` de `templates.js`, o mesmo citado no "Depende de";
    na prévia de aplicação a cópia de uma linha leva o número da origem com ′), `ctx.semStatus`,
    `ctx.acaoLinha(item)` (última coluna), `ctx.expandirTudo` (com subtarefas abertas, só fecha se a pessoa
    recolher), `ctx.acoesHover === false` (sem os botões de hover e sem "Adicionar subtarefa") e `ctx.simples`
    (sem cabeçalho de grupo, sem arrastar/selecionar e sem o "+" do cabeçalho de colunas: nos Templates há um
    grupo só e nada disso teria ação). As três telas de Templates usam `simples`.
    **Seleção em massa (2026-10-23):** `ctx.selecao` (`{ ids: Set, alternar, definir(ids, marcar) }`) põe a
    caixa de seleção em cada linha (some até o hover, a não ser que haja seleção) e "selecionar todas" no
    cabeçalho; **Shift+clique** (na caixa ou na linha) seleciona do último clicado até ali, na ordem da tela e só no
    que está desenhado, levando o intervalo ao estado que a linha clicada vai ter (`onSelecionarLinha`, 2026-10-27); a alça de arrastar, que nunca teve função, saiu. Quem passa `selecao` mostra a
    `BarraSelecao` (`src/components/Tarefas/BarraSelecao.jsx`): barra flutuante no rodapé com "N selecionadas
    ×", os campos (os mesmos editores das células, com o gatilho trocado por `BotaoBarra` via `render`;
    `ResponsaveisEmMassa`/`DepartamentosEmMassa` marcam quem está em todas e põem/tiram de todas), Duplicar,
    Arquivar (só na lista de tarefas) e Excluir. Esc limpa a seleção. Na **lista de tarefas** (`Tarefas.jsx`, só na visão Lista) cada ação grava
    tarefa a tarefa e segue para o ClickUp (status só onde a lista tem aquele status; duplicar leva as
    subtarefas; arquivar e excluir pedem confirmação). No **editor de template** mexe na árvore (salva no Salvar), com
    Responsável, Departamento, Prazo D+N, Prioridade, Tipo e Estimativa. Na **prévia de aplicação** entra nos
    ajustes; duplicar cria linhas a mais (`copias`, id próprio, logo depois da origem) que viram tarefas
    separadas ao aplicar. `ResponsavelCampo`, `EstimativaCampo`, `DepartamentoCampo` e `RegraCelula` ganharam
    `render` para isso.
    **Painel lateral igual nos três (2026-10-23):** `src/components/Tarefas/SecoesTarefa.jsx` tem `Secao`,
    `ListaSubtarefas` e `ListaRelacoes`, usadas pelo painel da tarefa (`TarefaPanel` + `RelacoesSecao`), pelo do
    editor de template e pelo da prévia. Ordem: Propriedades → Descrição → Subtarefas (no painel da tarefa, se ela é subtarefa, vira **Hierarquia**: pais da raiz ao pai direto, irmãs com ela destacada e as subtarefas dela, irmãs e subtarefas por data de criação até alguém ordenar à mão (`ordenarSubtarefas`, ver "Tabela de subtarefas"), e o "Adicionar subtarefa" no fim das irmãs cria irmã (filha do pai), nunca neta; `carregarTarefa` roda ao abrir qualquer tarefa, uma vez por tarefa, e traz subtarefas, pais e irmãs fora do escopo, porque "Minhas" só carrega o que é da pessoa e "Todas" só as abertas; em "Minhas" a lista fica só com as subtarefas da pessoa, `filhosVisao`, e o painel recebe todas; conferir em `/dev/lista`) →
    Relações → Checklists. No template a relação é só `depende_de`: "Bloqueada por" (o que está em
    `depende_de`) e "Bloqueia" (quem tem esta em `depende_de`), editáveis no painel; na prévia entram nos
    ajustes e valem ao criar. O "Depende de" saiu das propriedades do editor (a coluna da lista ficou). O
    painel da tarefa ganhou o menu ⋯ (`MenuTarefa` em `TarefaExtras`; o mesmo menu abre no clique direito de uma tarefa na Lista, no Quadro e no
    Calendário, `MenuContextoTarefa` via `ctx.onMenuTarefa(item, x, y, origem)`, com as ações em `acoesTarefa(origem)` do
    `AreaTarefas`: Copiar link e ClickUp (abre a tarefa lá; lado a lado no topo), Renomear (na Lista vira campo na linha, `ctx.renomeandoId`;
    no resto foca o título do painel), Seguir, Duplicar, Salvar como template (abre o construtor com um rascunho da tarefa),
    Histórico de sincronização, Arquivar, Excluir; arquivar = `arquivarTarefa` do
    `useTarefas`, que marca `arquivada` na tarefa e em todas as subtarefas e vai ao ClickUp como `archived` pela outbox;
    as arquivadas aparecem pelo botão "Arquivadas" da barra, ver "Tarefas arquivadas" abaixo). Confirmação de arquivar/excluir: `useConfirmar()` de `Confirmacao.jsx`
    (`await confirmar({ titulo, texto, rotuloItens, itens, acao, perigo })`), diálogo centrado no formato dos alertas de
    "Excluir cliente" e "Ocultar conta" do Dashboard de Tráfego, sem palavra para digitar; no lugar de `window.confirm`.
    **Tarefa pai sem vencimento (2026-12-23, pedido do Matheus):** `confirmarSemVencimento(confirmar, linhas)` pergunta antes de
    criar (painel, linha rápida, quadro, aplicar template e aceitar do Intake); subtarefa e Duplicar não perguntam. "Voltar" devolve
    `{ cancelada: true }` e o rascunho fica como estava. Caminho novo de criação na tela tem que passar por ela.
    É a exceção à regra de não ter modal centralizado no módulo. `perigo` põe o foco no Cancelar
    no cabeçalho do painel (o link do ClickUp saiu de lá e vive no menu); saíram o Concluir e a lixeira do topo, e Status é a 1ª propriedade. `?aba=templates` = `TemplatesView` (um template por linha:
    Aplicar, tarefas, horas, departamentos, editado). `?aba=templates&template=<id>` = `TemplateEditor`
    (tarefas e subtarefas como linhas, edição inline de departamento, regra de responsável, início/vencimento
    em D+N, prioridade, tipo, estimativa e "depende de"; clicar na linha abre o `PainelLateral` de 480px com
    nome, propriedades, descrição e checklists, reaproveitando `Propriedade`, `DepartamentoCampo`,
    `Descricao` e `Checklists` de `TarefaPanel`; salva só no botão, avisa ao sair com alteração).
    `{cliente}` no título/descrição vira o nome do cliente ao aplicar.
  - **Aplicar** (`AplicarTemplateView`, tela cheia no lugar do conteúdo): cliente (pasta), lista (padrão
    "Geral") e data de início no topo; a prévia é a ListaView com as tarefas que serão criadas, **editável**:
    célula a célula (responsáveis, início, vencimento, prioridade, tipo, estimativa), nome/descrição/
    checklists no painel lateral, e o X tira a linha (e as subtarefas dela). Os ajustes ficam num mapa por
    item por cima do cálculo do template, então trocar data ou cliente recalcula o resto sem perder o que foi
    mexido; "desfazer N ajustes" e "trazer de volta N removidas" voltam ao calculado. `aplicarTemplate` em
    `Tarefas.jsx` cria pais antes dos filhos via `criarTarefa` (que aceita `checklists`), grava
    as dependências como `bloqueia` em `tarefas_relacoes` e abre a lista (e a tarefa, se o template tem uma
    raiz só). Tudo segue para o ClickUp pela outbox.
  - Entradas: item "Templates" na coluna do VertaTask, botão "Templates" no cabeçalho de Tarefas
    (aplica na lista aberta ou leva ao construtor) e "Salvar como template" no painel da tarefa (leva a
    tarefa e as subtarefas com todos os atributos e os prazos convertidos em dias úteis).
  - **Rascunho (2026-10-29):** "Novo template", "Duplicar" e "Salvar como template" não gravam nada: guardam um
    rascunho (`src/lib/rascunhoTemplate.js`, `sessionStorage['tarefas.rascunhoTemplate']`) e abrem
    `?aba=templates&template=novo`; o `TemplateEditor` com `novo` nasce "Ainda não salvo", sem Duplicar/Apagar, e só o
    Salvar chama `criarModelo` (depois troca a URL pelo id). Sair pergunta se descarta; Aplicar salva antes.
  - Sem login: `/dev/templates` (só em DEV, dados em memória; "Criar" só registra o plano no console).
- **Mão de volta VertaTask → ClickUp (2026-10-18, migration 101):** toda escrita de pessoa
  logada em `tarefas_itens` (insert/update/delete) e `tarefas_comentarios` (insert) entra em
  `tarefas_outbox` por trigger (`tarefas_outbox_enfileira`, só com `auth.uid()`: a
  sincronização, o push e os scripts usam a chave de serviço e não re-enfileiram).
  `api/_tarefas_push_core.js` (`empurrar`) esvazia a fila: cria a tarefa no ClickUp (e antes a
  pasta/lista, se nasceram aqui), atualiza só os `campos` que mudaram (nome, descrição, status,
  prioridade, responsáveis add/rem, datas com a regra das 04:00, estimativa, tags, pai,
  arquivada, campos Tipo/Dificuldade/Departamento/Cliente, checklists — migration 115: diferença entre o checklist
  da linha e o do ClickUp, criando/renomeando/marcando/apagando listas e itens, e a linha recebe os ids do ClickUp), exclui e comenta (assinatura
  "(Nome, via VertaTask)"); depois grava `clickup_task_id`/`url`/`clickup_updated_at` com
  `clickup_sync_at = updated_at = agora`. Mover de lista é replicado desde 24/11/2026 (ver "Mover para lista" abaixo). Até 5
  tentativas por item; 400/404 desistem na hora. Entre uma tentativa e outra o item espera `tentativas` minutos (até
  10; `tarefas_outbox_reivindicar`, migration 154): antes 30 s de 502 gastavam as 5. O push devolve `restantes` (itens
  novos) e `aguardando` (itens esperando a nova tentativa; o front chama de novo em 60 s). Edição feita enquanto a
  tarefa está sendo criada (`criar` em `processando`) entra como `atualizar` e vai depois da criação (152; antes se
  perdia). Evento do webhook ignorado por push em andamento marca os itens (`payload.evento_ignorado`, com os autores);
  se alguém além do dono do token mexeu, o push relê a tarefa ao terminar (`relerSeIgnorouEvento`). Responsável do
  ClickUp sem perfil aqui (`responsaveis_extra`) não é tirado da tarefa quando alguém muda os responsáveis. Exceção (2026-11-03): 404 "Task not found" num
  item que não é `criar` = a tarefa foi apagada lá enquanto a edição esperava; o item vira
  `cancelado` ("tarefa apagada no ClickUp") e a linha é arquivada com `clickup_removida_at`.
  No webhook, "You do not have access to this List" (tarefa na lista privada de alguém) é
  `ignorado`, não erro; o teste é pelo texto, porque token vencido também responde 401. Dispara por `api/tarefas-push.js` (o
  `useTarefas` chama com debounce de 1,5 s após cada escrita) e no começo de
  `api/tarefas-sync.js` (empurra antes de puxar). Testado em 18/10 com criar → editar →
  comentar → excluir numa tarefa de teste na lista Geral da Revenue Lab. Fila:
  `select * from tarefas_outbox where status in ('pendente','erro')`.
  - **Relações ⇄ ClickUp (2026-10-30, migration 126).** `tarefas_relacoes` ganhou o trigger
    `tarefas_outbox_relacao` (insert/delete, só com `auth.uid()`): entra na fila como `relacionar` /
    `desrelacionar`, com `payload` `{ relacao_id, tarefa_id, relacionada_id, tipo }`. Quem bloqueia é
    `tarefa_id` (o template grava "D bloqueia X" quando X tem D em `depende_de`). Mapa, em
    `api/_tarefas_relacoes.js`: **bloqueia A → B = dependência** (`POST /task/B/dependency { depends_on: A }`;
    desfazer `DELETE /task/B/dependency?depends_on=A`); **relacionada = link** (`POST/DELETE /task/A/link/B`;
    desfazer não apaga o link se o par ainda é relacionado no sentido inverso); **duplica fica só no
    VertaTask** (o ClickUp não tem "duplicada de" e um link diria outra coisa: o gatilho não enfileira e a volta
    não mexe nele, pedido do Matheus em 30/10/2026). No push: tarefa sem `clickup_task_id` com
    `criar` na fila = item devolvido sem gastar tentativa; sem `criar` a caminho (lista sem ClickUp, criação
    que desistiu) = `cancelado` com o motivo. "Dependency already exists" (`DEPENDS_010`) e 404/401 ao desfazer
    contam como feito. Relação de tarefa criada na mesma rodada espera o `criar` (`precisaSozinha`), duas do
    mesmo par nunca vão juntas, e relação de tarefa com `excluir` na rodada é cancelada (`agruparFila`).
    Apagar a relação ainda `pendente` só cancela o `relacionar`; apagar junto com a tarefa (cascade) não
    enfileira nada. **Volta:** `reconciliarRelacoes` roda para toda tarefa lida pela rodada e pelo webhook:
    o ClickUp é a verdade dos pares em que as duas tarefas existem aqui (link vira `relacionada`), grava com
    a chave de serviço (não reenfileira) e registra `relacao_criada`/`relacao_removida` em `tarefas_sync_log`.
    Par com `relacionar`/`desrelacionar` pendente, em envio, com erro ou enviado nos últimos 2 min não é mexido
    (a tarefa pode ter sido lida no ClickUp antes de o push mandar a relação). No ClickUp a dependência e
    o link aparecem nas duas tarefas e disparam `taskUpdated` nas duas, mas **não mudam o `date_updated`**:
    o webhook relê a tarefa (a data do evento é mais nova; campo do histórico com `depend|link` nunca cai no
    atalho de eco) e a rodada incremental só vê a relação de tarefa que mudou por outro motivo (o `--completo`
    passa por todas). Carga inicial das relações antigas: `node scripts/enviar_relacoes_clickup.mjs [--dry]`
    (enfileira `relacionar` e esvazia com o push; rodada em 30/10/2026: 62 dependências enviadas, nenhuma data
    mudou. Mandando direto ao ClickUp, como na 1ª versão, uma relação foi apagada e recriada pela volta, e a
    rajada de ~124 eventos do webhook passou do limite de chamadas: 24 eventos falharam, sem perda).
    As relações são gravadas fora do `useTarefas` (painel da tarefa, rascunho de tarefa nova, template): quem
    grava chama `agendarPush` (exposto pelo hook), senão o pedido espera a próxima edição ou o cron. Testado em
    30/10/2026 pela tela em produção com tarefas de teste na lista Geral da Revenue Lab: apagar "bloqueia", criar
    "bloqueia" e apagar "relacionada" chegaram ao ClickUp em 3–4 s; "Duplicada de" não entrou na fila; a volta só
    registrou eventos "sem mudança" (sem eco, sem reenvio).
    O ClickApp **Reagendar dependências** (Reschedule dependencies) está **desligado** no workspace
    (Centro de aplicativos → Agendamento e datas, conferido em 30/10/2026; "Ignorar dias não úteis" também).
    ⚠ O `GET /space/{id}` devolve `features.remap_dependency_settings.enabled: true` mesmo assim: esse campo não
    reflete o ClickApp, não use. Teste do mesmo dia: data de quem bloqueia mudada pela API e pela tela não
    remarcou a dependente. Se alguém ligar o ClickApp, a cascata passa a ser feita em dois lugares (o ClickUp em
    dias corridos, a Área em dias úteis), e o push das datas pode chegar antes ou depois da remarcação de lá.
  - **Duplicação corrigida em 2026-10-26 (migration 110).** Em 23/10, aplicar um template e
    editar em massa logo depois criou 26 tarefas no ClickUp para 14 do template. Duas causas:
    (1) o push não marcava o que estava processando, e as invocações paralelas da Vercel (uma
    por escrita do front) liam os mesmos itens `pendente`; (2) o `taskCreated` do webhook chegava
    antes de o push gravar o `clickup_task_id` na linha original e inseria uma **cópia** com esse
    id; a gravação batia na unique, o erro era ignorado, a original ficava sem vínculo e cada
    edição dela enfileirava outro `criar`. Agora `empurrar` reivindica os itens pela RPC
    `tarefas_outbox_reivindicar` (status `processando`, `FOR UPDATE SKIP LOCKED`, ttl de 5 min
    para rodada que morreu), grava o id do ClickUp no item e na linha **logo após o POST**
    (nova tentativa reaproveita a tarefa em vez de criar outra), e se a gravação bater na unique
    absorve a cópia (filhos e comentários passam para a original, cópia apagada). Item cuja
    tarefa já tem um `criar` em `processando` noutra rodada é devolvido à fila (`devolvidas`).
    Sem a RPC o push cai na leitura antiga e avisa `aplique a migration 110`.
  - **Fila que ficava para trás (2026-10-26).** A criação mandava 6 ou 7 chamadas ao ClickUp
    por tarefa (criar, até 4 campos personalizados, releitura) e um template não cabia nos 50 s
    de uma invocação; o resto esperava a próxima escrita, o cron ou o botão "ClickUp há X min".
    Agora os campos personalizados vão em `custom_fields` no próprio POST (1 chamada por tarefa;
    `valoresCampos` resolve as opções, `camposPersonalizados` continua no update), `empurrar`
    devolve `restantes` (itens `pendente` ao fim), `api/tarefas-push.js` encadeia rodadas na
    mesma invocação enquanto houver fila e tempo, e `agendarPush` em `useTarefas` chama de novo
    1 s depois enquanto `restantes > 0`. Na tela, tarefa sem `clickup_task_id` em lista que
    existe no ClickUp (`ctx.listasComClickup`) mostra o ícone `CloudUpload` amarelo
    "Aguardando ClickUp" na linha e no cabeçalho do painel, e o botão "ClickUp há X min" soma
    "n aguardando"; o realtime apaga tudo quando o push grava o vínculo. Listas sem
    `clickup_list_id` (ex.: "🤖 Agentes", alimentada pelo Escritório) ficam fora do indicador.
  - **Timeout de 60 s (2026-10-28).** Com edição em massa, os pushes paralelos esgotavam o limite
    do token no ClickUp e as esperas do 429 (até 84 s numa chamada) estouravam os 60 s da função:
    a Vercel a matava, os itens ficavam `processando` até o ttl e o front largava a fila. Agora
    `fazClickup(token, prazo)` não começa chamada nem espera 429 além do orçamento (45 s no
    `tarefas-push`); o erro `semTempo` devolve o item e o resto à fila sem contar tentativa (`.catch`
    que engole erro do ClickUp usa `ignora()`, que deixa o `semTempo` passar). Falha da chamada no
    front tenta de novo em 15, 30… 75 s (5 vezes).
  - **Início depois do vencimento (2026-10-29).** O ClickUp recusa ("Start date cannot be after
    due date") e o item fica em erro na fila. Em 28/10, mudar o vencimento de duas tarefas para
    hoje com o início em 03/11 travou as duas. Agora o calendário (`DataCampo` com `min`/`max`,
    atalhos `limitesInicio`/`limitesVencimento` de `Campos.jsx`) bloqueia os dias inválidos, e
    `datasCoerentes` (`src/lib/tarefas.js`) corrige o patch em `criarTarefa`/`atualizarTarefa` e
    na prévia do template: a data que a pessoa mexeu fica, a outra acompanha (o toast da edição em
    massa diz quantas). A comparação usa o instante que o push manda (sem hora = 04:00 de São
    Paulo, `dataClickUp`); mudou um, mude o outro.
- **Indicadores no topo da área de tarefas (2026-12-07, pedido do Matheus):** entre a barra da view e o conteúdo (Lista,
  Quadro, Calendário e Gantt; fora do modo Arquivadas) há três cartões, `src/components/Tarefas/IndicadoresTarefas.jsx`
  com as regras puras em `src/lib/indicadoresTarefas.js` e textos em `tarefasIndicadores`. Seguem os filtros da tela (escopo, busca,
  responsáveis e filtros avançados), sempre com as concluídas (`itensIndicadores`/`filtrarParaIndicadores` no `AreaTarefas`).
  **Tarefas finalizadas hoje** = `data_conclusao` hoje (dia de São Paulo), de qualquer vencimento, contra o que falta do dia (abertas
  que vencem hoje), com quantas eram de outra data e as atrasadas à parte; em "Todas", cuja carga só traz abertas, as concluídas hoje
  são lidas à parte. **Horas x workload de hoje** (só o dia, pedido de 07/12): feitas = timer de hoje (`tarefas_tempo`) das pessoas do
  escopo, e na pasta/lista só nas tarefas dela; a fazer = abertas que vencem hoje, pelas horas do motor (`horasDaNova`: estimativa >
  tipo > dificuldade > padrão); as atrasadas não entram e aparecem numa linha à parte; capacidade = horas/dia de cada pessoa na config
  do Atividades (`capacidade_por_pessoa[id do perfil]` (ou a chave antiga, clickup_user_id) ou `capacidade_padrao_horas_dia`; sábado e domingo = 0, feriado não). As
  pessoas são as do filtro de responsáveis; sem filtro, você em "Minhas" e quem tem tarefa aberta na tela em "Todas"; na pasta/lista
  sem filtro não há capacidade (a pessoa atende outros clientes). **Tarefas por prioridade** = abertas da tela.
  Recolhe pelo botão do canto (`localStorage['tarefas.indicadores']`). Sem login: `/dev/lista` mostra a faixa com a fixture.
- **Tarefas arquivadas (2026-12-04, pedido do Matheus):** as cargas, o realtime e a recuperação descartam toda
  tarefa com `arquivada = true`; a exceção são as **fixadas** (`fixadas` em `useTarefas`): a tarefa aberta pelo link
  (`carregarTarefa`) e as pedidas pelo botão "Arquivadas", que ficam na memória e recebem as atualizações. Antes disso o
  link de uma arquivada abria e, na primeira mudança em tempo real (o próprio envio ao ClickUp), o painel virava um
  carregando sem fim. O painel relê a tarefa se ela sair da memória e, se não existir, diz "Tarefa não encontrada".
  - **Selo:** a arquivada mostra a faixa "Arquivada" no topo do painel, com **Desarquivar** (também no menu ⋯ e no
    clique direito, no lugar de Arquivar). `desarquivarTarefa` devolve a tarefa e as subtarefas arquivadas (todos os
    níveis) e vai ao ClickUp como `archived: false` pela outbox.
  - **Botão "Arquivadas"** (ícone de arquivo ao lado de "Mostrar concluídas"): na pasta, na lista e em Minhas tarefas,
    a área passa a mostrar só as arquivadas daquele lugar, concluídas incluídas, com a faixa "N tarefas arquivadas" e
    "Voltar às tarefas" (`carregarArquivadas`). É da tela, não da view, e desliga ao trocar de pasta ou lista. Fora do
    modo, a área nunca mostra arquivadas, nem a aberta pelo link.
  - Testado em 04/12/2026 no app local com as tarefas de teste do `/tarefa` na lista ONBOARDING da Multichat360.
- **Mover para lista (2026-11-24, pedido do Matheus):** tarefa criada no lugar errado muda de lista pelo menu ⋯ (painel e
  clique direito na Lista, Quadro e Calendário: "Mover para lista") ou pela propriedade **Lista** no topo do painel. A busca é a
  mesma da tarefa nova (`ListasBusca` em `Campos.jsx`, cliente ou lista, sem acento) e mostra todas as pastas, então dá para
  mudar de cliente. Só tarefa de topo: a subtarefa mostra a lista sem editar e vai junto com o pai. `moverTarefa` do
  `useTarefas` grava a tarefa e todas as subtarefas (pai primeiro) com um status que exista na lista nova (`statusAoMover` em
  `src/lib/tarefas.js`: o mesmo, se houver; concluída vai para o 1º status de concluída; o resto para o inicial). Aviso com
  Desfazer de 10 s, que regrava lista e status de antes. No push, `lista_id` em `campos` chama a API v3
  `PUT /workspaces/{team}/tasks/{id}/home_list/{list}` só para a tarefa de topo (as subtarefas vão junto no ClickUp) e manda o
  status em seguida (lá a tarefa movida cai no status padrão da lista nova). Subtarefa cujo pai ainda está na fila é devolvida
  sem gastar tentativa. Testado em 24/11/2026 com tarefa de teste (pai + subtarefa) da Revenue Lab, Geral → Social Media, com
  o push da branch rodando local: as duas mudaram de lista no ClickUp e os status ficaram; tarefas de teste apagadas.
- **Link público da lista (2026-11-24, pedido do Matheus, migration 138):** botão azul **Compartilhar** no cabeçalho do
  VertaTask, ao lado do breadcrumb, quando uma lista ou a pasta de um cliente está aberta (`CompartilharLista.jsx`): cria,
  copia e desativa o link `/lista/:token`, que qualquer pessoa abre sem login (`src/pages/ListaPublica.jsx`, rota pública:
  não renomear). Lista = só ela; pasta = todas as listas não arquivadas do cliente, com filtro por lista. A página tem
  resumo (em andamento, concluídas, % concluído), abas **Em andamento** (agrupada por status, cada grupo pelo vencimento)
  e **Concluídas** (pela data de conclusão, as 500 mais recentes), busca e subtarefas recolhíveis. Os dados vêm de
  `api/tarefas-publico.js` (edge, chave de serviço), que devolve título, status, prioridade, datas, responsáveis (nome e
  foto) e subtarefas. **Clicar numa tarefa ou subtarefa** abre um painel (à direita; tela cheia no celular) com status,
  responsáveis, datas, descrição (markdown), checklists, anexos (pré-visualização pelo `AnexoPreview`) e subtarefas; esses
  dados vêm só ao abrir (`?token&tarefa=<id>`, que recusa tarefa fora das listas do link; anexo do Storage sai com URL
  assinada de 1 h, o do ClickUp com o link de lá). Comentários e campos internos (tipo, dificuldade, estimativa)
  não saem. Tabela `tarefas_links_publicos` (token uuid,
  `lista_id` ou `pasta_id`, `ativo`, `acessos`/`ultimo_acesso_at` pela RPC `tarefas_link_publico_acesso`; RLS do time): um
  link ativo por lista/pasta (índices únicos parciais); desativar corta na hora e criar de novo gera outro token.
  Testado em 24/11/2026 no `vercel dev` com um link de teste na pasta da Connu (apagado); o botão não foi visto logado.
- **Arrastar subtarefa para outra mãe (2026-11-24, pedido do Matheus):** na Lista, com as subtarefas abertas, a linha de
  subtarefa arrasta (alça `GripVertical` no hover; `arrasteDaLinha` em `ListaView.jsx`, HTML5 drag and drop, destaque do alvo
  pelo atributo `data-alvo` direto no DOM para não redesenhar as linhas memorizadas). Soltar numa tarefa a torna subtarefa
  dela; soltar numa subtarefa leva para a mãe daquela. A mãe atual e as irmãs recusam. Vale também em "Separar". `ctx.onMudarPai`
  → `mudarPai` do `AreaTarefas` → `moverTarefa(id, listaId, { parentId })` do `useTarefas` (mãe de outra lista: a subtarefa e
  as filhas dela vão para a lista da mãe), com Desfazer de 10 s. No ClickUp é o `PUT /task {parent}`, que também leva a
  subtarefa para a lista da mãe nova. **Mãe em lista com outros status:** o ClickUp não mapeia status de subtarefa (o
  `home_list` da API v3 recusa subtarefa: "Only root tasks can be moved") e, se o status atual não existe na lista nova, a
  subtarefa fica lá sem nenhum status aceito (todo PUT de status responde "Status does not exist"; conferido em 24/11/2026).
  Por isso `moverTarefa` recusa (`status_incompativel`, nada gravado) quando alguma das que mudam de lista tem status que a
  lista nova não tem, e a tela explica. Testado em 24/11 com tarefas de teste da Revenue Lab (Geral → Social Media) e o push
  da branch rodando local: subtarefa na mãe nova, mesma lista e status, status editável depois; tarefas de teste apagadas.
- **Converter em subtarefa / em tarefa (2026-12-21, pedido do Matheus):** no menu ⋯ e no clique direito. Tarefa de topo ganha
  "Converter em subtarefa" (busca da mãe igual à das Relações; mãe de outra lista leva a tarefa para lá, como o arrastar);
  subtarefa ganha "Converter em tarefa" (fica na mesma lista). Os dois passam pelo `mudarPai` do `AreaTarefas` (com Desfazer);
  `moverTarefa` recusa mãe que é subtarefa dela (`maeDescendente`). **No ClickUp, subtarefa não vira tarefa pela API:** o
  `PUT /task {parent: null}` responde 200 e mantém o pai, e o `home_list` da v3 só move tarefa de topo (conferido em 21/12/2026).
  Por isso o push (`recriarComoTarefa` em `api/_tarefas_push_core.js`) recria a tarefa lá: a nova recebe os campos, o
  checklist e os anexos, as subtarefas passam para ela, as relações voltam à fila e a antiga é apagada. Comentários e
  histórico do ClickUp ficam só no VertaTask. Testado em 21/12 pelo push local com tarefas de teste da Revenue Lab (apagadas).
- **Desfazer por 10 s (2026-11-23, pedido do Matheus):** concluir, excluir, arquivar e mudar ou tirar a data de
  início/vencimento (na linha, no painel, no Quadro, Calendário e Gantt, e na edição em massa) mostram um aviso no rodapé com
  **Desfazer** e a contagem (`src/components/Tarefas/Desfazer.jsx`, `useDesfazer` no `AreaTarefas`). Concluir e datas gravam
  na hora; desfazer regrava o que era antes, sem cascata (datas de todas as tarefas que a cascata moveu, guardadas por
  `registroDatas` no `gravarCascata`; status com `status_tipo` e `data_conclusao`). **Excluir e arquivar só gravam quando o
  prazo acaba:** a tarefa e as subtarefas somem da tela na hora (`ocultarLocal` do `useTarefas`, que trava esses ids contra
  carga, recuperação e realtime) e desfazer só as traz de volta, sem nada ir ao banco nem ao ClickUp. Um aviso novo, fechar o
  aviso no ✕, sair do VertaTask ou fechar a aba gravam na hora o que estava pendente (fechar a aba é melhor esforço: se o
  navegador cortar a chamada, a tarefa só não é apagada). Concluir/datas desfeitos passam duas vezes pela outbox (vai e volta
  no ClickUp). Templates não têm o aviso.
- **Tarefas recorrentes (2026-12-04, pedido do Matheus, migration 152):** no modelo do ClickUp. A regra fica no calendário
  do vencimento (botão **Repetir** no rodapé, em Lista, Quadro, painel da tarefa e tarefa nova), que troca o calendário pelo
  editor no mesmo popover (`src/components/Tarefas/Recorrencia.jsx`): vencimento, agenda (Diária, Semanal no dia do
  vencimento, Mensal no mesmo dia / 1º dia / último dia / "Nª terça do mês", Anual, N dias depois de concluir, Personalizada
  a cada N dias/semanas com dias da semana/meses/anos), **Recorrer** ao concluir ou no cronograma, Criar nova tarefa (padrão;
  desmarcado reabre a mesma com as datas novas), pular fins de semana, repetir sempre / N vezes / até uma data, status da
  próxima e o que levar (descrição, responsáveis, checklists com ou sem os itens marcados, subtarefas com as datas andando
  junto, tags, campos, seguidores, relações; comentários, histórico, tempo e anexos ficam na concluída: os anexos
  saíram na migration 155, porque os do ClickUp sumiam da nova na 1ª leitura e os locais apontavam para arquivo apagado), com a
  prévia das próximas 3 datas. A tarefa viva mostra o ↻ ao lado da data (`IconeRecorrencia`).
  - **Quem recorre é o banco:** `tarefas_itens.recorrencia` (jsonb, formato no cabeçalho da 152) e o trigger
    `trg_tarefas_itens_recorrencia` (BEFORE UPDATE OF status_tipo, ao ir para concluída) chamam `tarefas_rec_aplicar`, então
    vale para todo caminho que conclui (lista, quadro, em massa, Google Chat, MCP, sincronização do ClickUp). A nova nasce
    por `tarefas_rec_copiar` (checklists com ids novos, subtarefas recursivas no status inicial) e a concluída guarda o id em
    `recorrencia_gerou`: cada instância recorre uma vez só (reabrir e concluir de novo não duplica). Próxima data =
    um passo depois do vencimento; concluída com atraso segue a agenda até hoje ou depois (nunca no passado); sem
    vencimento, conta da conclusão; datas no dia de São Paulo, a hora é mantida e o início anda os mesmos dias.
    **`src/lib/recorrencia.js` é o espelho do cálculo** (`tarefas_rec_passo`/`tarefas_rec_proxima`) para a prévia: mudou
    um, mude o outro e rode `node scripts/testar_recorrencia.mjs` (compara os dois em 540 casos; 0 diferentes em 04/12).
  - **No cronograma:** `tarefas_recorrencia_agendada()` (RPC) recorre o que venceu (às 23 h do dia do vencimento) e ainda
    está aberto; roda no começo do cron diário de `api/tarefas-sync.js` (antes do push) e ao abrir o VertaTask (no máximo a
    cada 30 min por aba, `useTarefas`). O cron é diário (Hobby): sem ninguém abrir o VertaTask, a próxima nasce às 06 h.
  - **ClickUp:** a nova entra na outbox como `criar` (pelo trigger, com pessoa logada; à mão, quando quem concluiu foi a
    sincronização). As relações copiadas, idem: sem pessoa logada a cópia põe `relacionar` na fila ela mesma (migration
    155); antes a reconciliação as apagava na 1ª leitura, por não estarem no ClickUp. A regra não vai para o ClickUp (lá a tarefa é comum) e tarefa recorrente do próprio ClickUp não é lida.
  - **Desfazer:** concluir uma recorrente mostra "Próxima criada para …" (ou "Reaberta para …"); desfazer apaga a nova (e as
    subtarefas dela) e regrava status, datas e regra da concluída (`voltaConclusao`, `apagarGeradas` no `AreaTarefas`;
    vale também no concluir em massa). Desfazer logo depois cai, quase sempre, com o `criar` da nova em andamento: o
    push vê que a linha sumiu ao gravar o vínculo e apaga a tarefa no ClickUp (`gravarEspelho` devolve se a linha existia),
    senão ela ficaria solta lá e a sincronização a traria de volta. Vale para qualquer tarefa apagada durante a criação.
  - Testado em 04/12/2026 no banco (transações desfeitas: semanal criando nova com subtarefa e checklist, diária reabrindo,
    fim por vezes, no cronograma, como pessoa logada e como sincronização) e o editor no `/dev/lista`; não visto logado.
- **Replanejamento em cascata (2026-10-30):** mudar a data de uma tarefa pela tela (linha, painel)
  desloca, na mesma quantidade de **dias úteis**, as tarefas que ela bloqueia (`tarefas_relacoes` `bloqueia`, em
  cadeia) e, se ela tem subtarefas, as subtarefas abertas; depois cada pai acima de quem mudou é recalculado pelas
  filhas (início = o mais cedo, vencimento = o mais tarde; filha só com uma das datas conta como um ponto nela; sem
  hora compara pelo dia, o ClickUp grava às 04:00 e a tela ao meio-dia). **Pai cujo vencimento foi recalculado empurra
  as dependentes dele** pela mesma distância (a etapa atrasou, a próxima etapa atrasa junto), o que vale para tarefas
  principais ligadas entre si, como as etapas do Onboarding v2. A
  data que a pessoa escolheu fica como ela escolheu; concluídas e arquivadas não andam. Regra pura em
  `src/lib/cascata.js` (`planejarCascata`); `src/hooks/useCascata.js` lê a família e as dependentes
  (`carregarGrafoCascata`), pergunta antes ("Mover N tarefas" / "Só esta tarefa" / Cancelar; só o pai mudando =
  grava e avisa a nova entrega) e grava cada tarefa, que segue para o ClickUp pela outbox. Entra no `onAtualizar`
  do `AreaTarefas`; edição em massa, webhook e rodada não passam por ela. Ligada para todos desde 2026-10-30. Sem login: `/dev/cascata`
  (só em DEV), o template Landing Page em memória, com Gantt, "Hoje simulado" (troca o `Date` da página), início do
  template e "mudança vinda do ClickUp" (grava sem cascata).
  **Bloco Entrega** (`EntregaPainel`, prop `entrega` do `TarefaPanel`) em toda tarefa com família: data de entrega
  (pai mais alto) e dois alertas: **Entrega em risco** (só no painel da tarefa pai; abertas vencidas; "Replanejar a partir de hoje" =
  `planejarReplanejamento`, cada atrasada que nenhuma outra alcança passa a vencer hoje e a cascata leva as seguintes)
  e **dependência fora de ordem** (dependente que vence antes de quem a bloqueia, típico de data mudada no ClickUp;
  "Ajustar dependências" = `planejarAjusteConflitos`).
  **Templates v2 (30/10/2026)**, ao lado dos originais, que continuam iguais (o Intake/`pedidoTipos.js` ainda aponta
  para os originais): **Criativo Estático v2** (cadeia completa, como o Vídeo), **Criativo de Vídeo v2** e o Estático v2
  com "Trazer insight" fora da entrega (tarefa principal que espera "Publicar criativo", senão a entrega viraria D+9),
  e **Onboarding do cliente (Geral) v2** (etapas em sequência: Kick-off → Acessos → Estratégia → Primeira campanha →
  Subir Google/Meta, agora D+9 → Entrega e NPS; "Apresentar estratégia" espera as outras 10 da etapa; copy → implementação
  → reunião e roteiros → criativos na primeira campanha; "Solicitar ativos de imagens" passou para a primeira campanha). Testes da regra: copiar `cascata.js`/`tarefas.js`/`utils.js` como módulos com extensão.
- **Plano de 29/10 (`docs/plano-sincronizacao-clickup.md`, para não estourar as 100 chamadas/min do token):**
  - **Push agrupado por tarefa (item 1):** `agruparFila()` em `api/_tarefas_push_core.js` (pura) junta os
    `atualizar` reivindicados da mesma tarefa numa unidade (união dos `campos`, um PUT, uma leitura de
    responsáveis, na posição do último item); `criar`/`excluir`/`comentar` seguem sozinhos e `atualizar` de
    tarefa com `excluir` na mesma rodada vira `cancelado` (erro "tarefa excluída na mesma rodada"). Todos os
    itens da unidade recebem o mesmo resultado (`marcar(ids)`). O GET depois do PUT só acontece com tags,
    campos personalizados ou checklist (o PUT já devolve `date_updated`). A reivindicação pega até 120
    itens (era 40) para juntar mais. A fila real de 28/10 (382 itens) cairia de ~906 chamadas para ~376
    só pelo agrupamento. `resumo.agrupadas`/`canceladas` no retorno.
  - **Envio em paralelo (`PARALELO = 3`):** o gargalo é a espera do ClickUp (~6 a 8 s por PUT/POST/DELETE,
    até 19 s, medido em 29/10 na Africa PET STORE), não o limite. Até 3 unidades ao mesmo tempo, nunca duas
    da mesma tarefa; criação também, exceto subtarefa cujo pai é criado na mesma rodada e tarefa em lista sem
    `clickup_list_id`, que esperam tudo em voo e rodam sozinhas. Avisos por unidade via `AsyncLocalStorage`
    (o push roda em Node). Medido: edição em massa de 80 itens em 20 tarefas 166 s → 74 s, exclusão de 20
    108 s → 39 s, template de 6 + 12 subtarefas em 97 s com 12 de 12 no pai certo.
  - **Criação que falhou depois de criar:** no teste, o ClickUp criou uma tarefa e devolveu erro; a nova
    tentativa criou outra e o webhook gravou uma cópia da primeira. Agora, em `tentativas > 0` sem id, o
    push procura na lista (`acharCriadaAntes`: mesmo nome, criada pelo dono do token depois do pedido,
    não ligada a outra tarefa com pedido de criação) e reaproveita; a cópia do webhook é absorvida no
    `gravarEspelho`. O erro da tentativa anterior vira aviso do item (o `erro` é limpo no sucesso).
  - **Rodada que morre no meio (18/12/2026, migration 182):** o `fetch` ao ClickUp aborta no prazo da invocação
    (`AbortSignal.timeout`) e a RPC `tarefas_outbox_reivindicar` devolve o item morto com `tentativas + 1`, para
    `acharCriadaAntes` rodar em vez de criar a tarefa de novo. Comentário cujo eco do webhook chegou antes do vínculo
    (unique em `clickup_comment_id`): a cópia é apagada e o original fica com o id.
  - **Rodada com prazo (item 2):** o `fazClickup(token, prazo)` de `api/_tarefas_sync_core.js` tem o mesmo
    `semTempo` do push (exportado; `ignora()` local nos `.catch`); o pull ganha no máximo 40 s depois dos
    15 s do push. `ultimo_inicio` **só é gravado no fim**, e só se `resumo.incompleto` for falso
    (paginação cortada por tempo ou por `maxPaginas`): senão fica o anterior e a próxima rodada cobre o
    mesmo intervalo. O script local segue a mesma regra.
  - **Saúde do webhook (item 3):** a rodada do cron chama `conferirWebhook()`
    (`api/_tarefas_webhook_saude.js`: `GET /team/{team}/webhook`, acha por `CLICKUP_WEBHOOK_ID` ou pelo
    endpoint, e se não estiver `active` reativa com `PUT /webhook/{id}`); resultado em
    `tarefas_sync.resumo.webhook` + aviso, exibido no botão "ClickUp há X min" (ícone amarelo) e na faixa
    do painel. Aos domingos (São Paulo) a rodada do cron também reconcilia. O webhook usa
    `fazClickup(TOKEN, agora + 18 s)` (a função tem 30 s; morrer por timeout contava como falha).
  - **Eco do push sem leitura:** `processarEventoTarefa` olha a fila **antes** do `GET /task` (push em
    andamento = `ignorado`) e compara a data do evento (`history_items[].date`, `dataDoEvento`) com o
    `clickup_updated_at` da linha: não mais nova = `sem_mudanca` sem ler o ClickUp. Sem data, data mais
    nova ou evento de comentário, lê como antes. Cada envio nosso deixava de 1 a 3 leituras de eco.
  - **Rodada leve (item 4):** botão e abertura da página rodam sem comentários, anexos e arquivados (o
    cron e `--completo` trazem). A abertura só dispara se o webhook está calado há +30 min (e a última
    rodada tem +30 min) ou se a última rodada tem +3 h (`useSyncClickup` em `Tarefas.jsx`, que agora lê as
    linhas `clickup` e `clickup_webhook`). O rótulo usa `ultimo_fim`. Quem disparou vai em `resumo.por`.
  - **Não feito:** webhook em duas fases (item 5, só se o resto não bastar) e o conflito silencioso do item 7
    (registrado no plano).
- **Imagem na descrição e nos comentários (2026-12-21, pedido do Matheus):** colar (Ctrl+V), arrastar ou o botão de imagem da
  barra do editor (seletor de arquivos, insere no cursor) na descrição ou no comentário da tarefa (`onImagem` do `MarkdownEditor`,
  `ImagensPlugin`, só no modo Visual) sobe o arquivo
  como anexo da tarefa (`useEnviarImagem` no `TarefaPanel`, que grava os anexos um de cada vez e não grava se não conseguir ler a
  lista) e põe `![nome](<origem>/vt-anexo/<caminho>)` no texto. **Endereço completo de propósito:** o ClickUp devolve igual pela
  sincronização; um caminho relativo ele troca por um ícone genérico (conferido em 21/12/2026) e a imagem sumiria daqui. Regras
  puras em `src/lib/imagensTexto.js` (self-check `node scripts/imagens_texto.check.mjs [textos.json]`, que também confere a ida e
  volta pelo editor). No editor é o nó `ImagemNode` (transformador `IMAGEM` em `markdownConfig.js`; enquanto sobe, fica esmaecida
  com um `blob:` que não vai para o Markdown); na leitura, `ImagemNoTexto` troca `…/vt-anexo/…` pelo link assinado, abre a
  pré-visualização dos anexos (`AnexoPreview`) no clique (no editor o clique só seleciona) e mostra qualquer imagem que não carrega (as antigas do ClickUp, com link vencido) como link com o nome. `/vt-anexo/*` é rota do app
  (`AbrirImagem`, com login; vale também para o restrito) que assina e redireciona: é o que abre ao clicar na imagem no ClickUp. O
  `vercel.json` tem uma regra própria para ela, porque a geral só manda ao app caminho sem ponto. No comentário enviado ao
  ClickUp a imagem vira "📎 nome" (`imagensParaTexto`); o link público da lista assina só as imagens que são anexo da tarefa.
  Fora: a tarefa nova (`NovaTarefaPanel`, ainda sem id) e o modo Markdown. Apagar a imagem do texto não apaga o anexo.
- **Anexos (2026-10-18):** `src/lib/anexos.js` (tipo, tamanho, URL assinada) e
  `src/components/UI/AnexoPreview.jsx` (pré-visualização em tela cheia: imagem, vídeo, áudio, PDF em
  iframe, texto; o resto cartão com Baixar; ← → navegam, Esc fecha). Nas **tarefas**, o
  painel abre o mesmo preview e mostra também os anexos vindos do ClickUp (`anexos[]` com
  `source:'clickup'`, `url`, `thumbnail`): a sincronização relê
  `GET /task/{id}` das abertas que mudaram (`maxAnexos`, 40 por rodada no endpoint) e o script
  aceita `--anexos=N` / `--anexos-de-todas` (mais `--anexos-das-fechadas`, ~2h20). A policy antiga do
  bucket `task-attachments` olhava a tabela legada `tasks`; a 102 liberou a pasta `<id da tarefa em
  tarefas_itens>` para o time.
  - **O VertaTask é a fonte dos arquivos (2026-12-21; antes, desde a migration 127, era o ClickUp):** o anexo escolhido
    no painel fica no bucket `task-attachments` (`<id da tarefa>/<data>-<nome>`) e o preview abre pela URL assinada.
    Enquanto a sincronização existir, o trigger põe `anexar` na fila e o push manda **uma cópia** ao ClickUp e grava o id
    de lá na entrada (`clickup_id`); o arquivo daqui não é apagado. A volta (`comAnexosDoClickup` em
    `api/_tarefas_clickup_map.js`, self-check `node scripts/anexos_clickup.check.mjs`) só traz do ClickUp o que nenhuma
    entrada daqui cobre: entrada local com o mesmo `clickup_id` ou exclusão `{ excluido: true, clickup_id }`. **Excluir é no
    VertaTask** (com confirmação): apaga o arquivo do Storage e, se ele estava no ClickUp, deixa a exclusão na lista (a API
    não exclui anexo, a cópia de lá fica). Quem lê `anexos` esconde as entradas com `excluido` (painel, Quadro,
    `api/tarefas-publico.js`). Limite de `LIMITE_ANEXO_MB` (50 MB) no painel; é também o limite de upload do projeto
    no Supabase (testado em 21/12/2026: 60 MB recusado).
  - **Links do ClickUp não abrem mais sem login (21/12/2026):** o `url` de cada anexo traz um `authz_token` que vale **um
    uso e ~5 minutos**; depois disso (e sem o token) o link devolve a página do app (HTML, status 200). Por isso o anexo de
    `source: 'clickup'` guardado na coluna não abre no preview. A cópia para o Storage tem de ler `GET /task/{id}` e baixar
    na hora: `node scripts/migrar_anexos_clickup.mjs [--dry] [--abertas] [--limite-mb=500] [--limite=N] [--tarefa=<uuid>] [--por-minuto=50] [--de-novo]`
    (lê todas as tarefas ligadas ao ClickUp, ~15,7 mil, uma leitura por tarefa; retoma por `.migrar-anexos.json`; rodar de
    novo com `--de-novo` antes de desligar o ClickUp, para trazer o que entrou lá depois). A coluna `anexos` só tinha os
    anexos das tarefas relidas com GET (929 em 307 tarefas em 21/12); o ClickUp tem bem mais. Imagens coladas na descrição
    ou num comentário são anexos da tarefa lá e vêm junto, mas o markdown continua apontando para o ClickUp (345 links em
    247 descrições e 10 em comentários em 21/12/2026). O webhook e a rodada ainda gravam anexo novo do ClickUp como
    `source: 'clickup'`, que só vira arquivo daqui na próxima rodada do script.
  - **Migrar ao clicar (22/12/2026, pedido do Matheus):** clicar num anexo de `source: 'clickup'` no painel da tarefa chama
    `POST /api/tarefas-push?acao=migrar-anexo { tarefa, anexo }` (JWT; a tarefa é lida com o token da pessoa, então a RLS
    decide o acesso), que lê `GET /task/{id}`, traz esse anexo para o Storage, responde e abre o preview; os outros anexos
    antigos da tarefa vêm em segundo plano (`waitUntil`). O script e a ação usam o mesmo `migrarAnexo`
    (`api/_anexos_migrar.js`). Acima de 50 MB, tarefa ou anexo que sumiu do ClickUp e 429 viram aviso (`tarefaPainel.migrar.*`).
    Medido em 22/12/2026 (`--dry`): 4.782 anexos e 77,6 GB a trazer, só 247 e 0,62 GB nas 1.991 tarefas abertas; antes de
    desligar ou rebaixar o ClickUp ainda é preciso rodar o script para o que ninguém abriu.
    **Abertas migradas em 22/12/2026** (`--abertas`): 240 anexos, 0,62 GB. O limite de upload do Supabase subiu para 500 MB
    no mesmo dia; o script aceita arquivo grande com `--limite-mb=500` (o clique e o envio pelo painel seguem em 50 MB, pela
    função de 60 s e pelo envio ao ClickUp).
- **Chat:** a sincronização com o ClickUp Chat foi desligada em 2026-10-29 e o Chat inteiro saiu do VertaTask em
  2026-12-04 (ver "Chat (removido)").
- **Atividades / Capacidade do time lê o espelho (2026-10-18):** `api/atividades.js` deixou de
  chamar a API do ClickUp para `carga`, `sugerir`, `concluidas` e `listas`; lê `tarefas_*` via
  `api/_atividades_fonte.js`, que converte cada linha para o formato de tarefa do ClickUp que o
  motor (`_atividades_engine.js`) já entendia. Tarefas em lista/pasta arquivada ficam de fora
  (como no ClickUp). `assignees` aceita `clickup_user_id` ou o uuid do perfil (quem não tem
  ClickUp também entra na Capacidade); a resposta ecoa a chave enviada em `chave` e traz
  `profileId`. Desde 21/12/2026 as escritas (`criar`, `estimar`, `tipar`) também são no VertaTask, ver
  "Atividades". Conferido em 2026-10-18: 8 pessoas em ~7 s (antes "lendo o ClickUp 3 de 8" com rate limit).
- **Painel Sincronização (`?aba=sincronizacao`, 2026-10-28, migration 121):** auditoria da ida e da volta com o
  ClickUp, nascida dos incidentes de 23/10 (template + edição em massa duplicando) e 28/10 (193 alterações que levaram
  34 min para chegar). Item "Sincronização" na coluna do VertaTask, com contador de itens da fila em erro.
  - **Ida:** `tarefas_outbox` agrupada em **lotes** (`agruparLotes` em `src/lib/sincronizacao.js`: mesma pessoa,
    escritas a até 30 s uma da outra = um template ou uma edição em massa), com progresso, quanto o lote levou para
    chegar inteiro e cada item com campos, situação, erro traduzido (`traduzirErro`) e avisos do push. A 121 deu à fila
    `ator_id` (gravado pelo trigger), `avisos` (o push guarda o que avisou sobre o item; sem a coluna grava sem eles) e
    `resolvido_por`/`resolvido_em`. Ações: "Tentar de novo" (`tarefas_outbox_reenviar`), "Ignorar"
    (`tarefas_outbox_ignorar`, vira `cancelado` com `resolvido_por`) e, no histórico da tarefa, "Forçar envio ao
    ClickUp" (`tarefas_outbox_forcar`: um `atualizar` com todos os campos). Depois de reenviar o painel chama o push.
  - **Volta:** `tarefas_sync_log`. Origem `clickup` = trigger `tarefas_sync_log_mudanca` em `tarefas_itens`: toda
    escrita **sem pessoa logada** (webhook, rodada, scripts, push) que mudou um campo, com `detalhe` `{ campo: { de,
    para } }` (descrição e checklists só como "mudou"); origem `webhook` = evento que não virou escrita (`ignorado`
    com o motivo, `sem_mudanca` = eco, `pulada_conflito`, `erro`), gravado por `api/clickup-webhook.js` via
    `api/_tarefas_sync_log.js`; origem `rodada` = resumo de cada `/api/tarefas-sync` e as tarefas puladas por conflito
    ou sem pai (`sincronizar({ eventos })`), com quem disparou (`detalhe.por`), rodada incompleta, webhook
    reativado e reconciliação; o script local também grava a rodada dele. A rodada apaga o que passa de 30
    dias (`tarefas_sync_log_limpar`).
  - **Histórico de uma tarefa** (`&sync_tarefa=<id>`, também pelo menu ⋯ do painel da tarefa): edições de pessoa
    (`tarefas_atividade`), envios e recebidos numa linha do tempo só.
  - Dados por `useSincronizacao` (relê a cada 15 s com a aba visível, sem realtime). Sem a 121 o painel mostra os
    envios e avisa que o rastro da volta não está ligado. Preview sem login: `/dev/sincronizacao` (só em DEV, dados em
    memória no formato dos incidentes; o hook lê `window.__DEV_SYNC`).
- **Ainda não feito:** ligar a Central de Otimizações e o playbook ao Intake. **Sair do ClickUp:** decidido em 21/12/2026 (Matheus); o que falta, os números e o plano em fases estão em `docs/plano-saida-clickup.md`.

#### Pastas e listas nascem no VertaTask (2026-12-21, migration 185)

Passo para largar o ClickUp: a estrutura deixou de nascer lá.
- **Sidebar** (`TarefasSidebar`): "Nova lista" no fim de cada pasta e no "⋯" da pasta; o "⋯" da lista tem Renomear, Editar
  status e Arquivar. Fechado para o usuário só VertaTask.
- **Ida ao ClickUp pela fila:** o gatilho `tarefas_outbox_estrutura` põe na `tarefas_outbox` (só com pessoa logada; lista
  pessoal nunca) `operacao = 'pasta' | 'lista'`, `payload { pasta_id | lista_id }`, `campos` `criar` | `nome` | `arquivada`.
  O push (`estrutura()` em `api/_tarefas_push_core.js`) cria (`garantirPasta`/`garantirLista`), renomeia (`PUT /folder`,
  `PUT /list`) e arquiva lista (`PUT /list {archived}`); itens da mesma pasta/lista viram uma unidade e rodam sozinhos (nada
  em paralelo: a pasta seria criada duas vezes). Pasta criada com `project_id` preenche `projects_v2.clickup_folder_id` e a
  lista "Geral" o `clickup_list_id`/`url`, se o cliente ainda não tem. Antes a lista só ia com a primeira tarefa, e renomear
  aqui era desfeito pela próxima rodada.
- **Arquivar pasta não chega ao ClickUp** (a API v2 ignora `archived` na pasta; testado em 21/12/2026): o gatilho não
  enfileira, e a rodada não desarquiva pasta arquivada aqui. Lista arquiva nos dois.
- **Editor de status** (`StatusesLista.jsx`, regras em `src/lib/statusesLista.js`, self-check `node scripts/statuses_lista.check.mjs`):
  nome, cor, tipo, ordem, novo e remover. A `key` nunca muda (é o valor na tarefa e o nome no ClickUp): renomear troca só o
  `label`. Status novo ganha `local: true` e o push não o manda (aviso de sempre); a API do ClickUp não edita status de lista.
  Lista com ClickUp trava o tipo dos status que vieram de lá. Remover status com tarefas pede o destino e regrava as tarefas
  (`salvarStatuses` do `useTarefas`, pela outbox). Salvar marca `tarefas_listas.statuses_local`: a rodada e o `garantirLista`
  param de regravar os status com os do ClickUp. Limite enquanto o ClickUp existir: tarefa num status local fica com o antigo
  lá, e uma edição feita lá pode trazê-lo de volta.
- **Onboarding** (`NewOnboarding.jsx` → `criarClienteNoVertaTask` em `src/lib/onboardingVertaTask.js`): cria a pasta com
  `project_id`, a lista Geral e aplica o template `Onboarding do cliente (Geral) v2` com a data de assinatura (mesmo
  `planejarAplicacao` do "Aplicar template", dependências como `bloqueia`), e chama o push. O Slack leva "Abrir no VertaTask"
  (`/tarefas?pasta=`). O `create_client_folder` do `/api/clickup` (template "ONBOARDING (LISTA GERAL)" do ClickUp) foi apagado.

#### Lista pessoal e timer das tarefas (2026-11-26, migration 145, pedido do Matheus)

- **Lista pessoal:** item "Lista pessoal" na coluna do VertaTask (abaixo de Minhas tarefas). Cada pessoa tem uma
  `tarefas_listas` com `dono_id` = ela, sem pasta e sem ClickUp, criada no primeiro clique (`garantirListaPessoal`
  em `useTarefas`; índice único por dono). A tela é a mesma área de tarefas (`?lista=<id>`), com cadeado e o selo
  "Só você vê" no breadcrumb, sem Compartilhar, e a tarefa nova já vem com a pessoa de responsável.
  - **Privacidade é a RLS:** `tarefas_itens.privada_de` (trigger `trg_tarefas_itens_privada` copia o `dono_id` da
    lista a cada insert/troca de lista; o cliente não consegue alterar). Políticas restritivas `*_pessoal` em
    `tarefas_listas`, `tarefas_itens` e, por `tarefas_privadas_de_outros()` (security definer, avaliada uma vez por
    consulta), em comentários, histórico (`tarefas_atividade`), seguidores e relações. Outra pessoa não lê nem grava.
  - **Nunca vai para o ClickUp:** `trg_tarefas_outbox_sem_pessoal` descarta na entrada da `tarefas_outbox` qualquer
    item de tarefa com `privada_de`. Mover uma tarefa da lista pessoal para a lista de um cliente cria a tarefa no
    ClickUp normalmente; o contrário é recusado em `moverTarefa` quando a tarefa já existe no ClickUp.
  - **Leituras com a chave de serviço** não passam pela RLS: o Atividades (`api/_atividades_fonte.js`, `listaViva`)
    ignora listas com `dono_id`. Código novo que leia `tarefas_itens` no servidor e mostre ao time precisa do mesmo
    filtro (`privada_de is null`).
  - Seletores de lista (tarefa nova, Mover para lista) ganham o grupo "Lista pessoal" no topo (`grupoPessoal` em
    `AreaTarefas`, `rotulo`/`pessoal` em `ListasBusca`). A árvore de Clientes não mostra listas com `dono_id`.
- **Timer:** tabela `tarefas_tempo` (`tarefa_id`, `user_id`, `inicio`, `fim`, `segundos` gerado, `origem`
  timer/manual, `nota`), um timer rodando por pessoa (índice único com `fim` nulo). RPCs `tarefas_timer_iniciar(p_tarefa)`
  (para o que estiver rodando e abre outro, com o relógio do banco) e `tarefas_timer_parar()`. Leitura liberada ao
  time; cada um grava/apaga só o próprio tempo; fechada para o usuário só VertaTask (o timer some para ele).
  - Tela: linha "Tempo" no painel da tarefa (`TimerTarefa.jsx`: iniciar/parar, total, registros de todo o time,
    adicionar tempo à mão com "1h30"/"45min"/"1:15", excluir o próprio registro) e a pílula vermelha do timer rodando no
    cabeçalho do VertaTask (`TimerAtivo`, clique abre a tarefa). Estado compartilhado em `src/hooks/useTimer.js` (um
    canal realtime por página).
  - **Dashboard "Horas"** (`?aba=horas`, `HorasView.jsx`): período (hoje, esta semana, 7/30 dias, este mês, mês
    passado), pessoa, KPIs, horas por dia, por tipo de atividade (`tipo_tarefa`; subtarefa sem tipo herda o da mãe), por
    pessoa, por cliente (pasta) e tabela por atividade com estimado × registrado; clicar numa barra filtra; "Baixar CSV".
    Timer que passa da meia-noite conta em cada dia a parte dele (`partesPorDia` em `src/lib/tempo.js`). Horas de
    tarefa da lista pessoal de outra pessoa entram no total como "Lista pessoal (privada)", sem título.
  - O tempo não vai para o time tracking do ClickUp.
  - Sem login: `/dev/horas` (DEV) roda o timer e o dashboard com um banco em memória.

#### Add-on do Google Workspace: preview de tarefa no Google Chat e smart chip no Docs (2026-12-03)

Pedido do Matheus. Quem cola `https://app.revenuelab.com.br/tarefas?tarefa=<uuid>` no Google Chat vê um card com
status (na cor da lista), responsáveis, vencimento (atrasada em vermelho, hoje, amanhã), prioridade, subtarefas e o
botão "Abrir no VertaTask"; no Google Docs o link vira smart chip com o mesmo card. **É um Workspace add-on com
runtime HTTP** (decisão de 03/12/2026: o roadmap segue para notificações e ações no Chat, Gmail, Calendar, Meet e
Drive, que usam o mesmo app), não um Chat app clássico: a resposta do Chat é
`hostAppDataAction.chatDataAction.updateInlinePreviewAction.cardsV2`, não `actionResponse: UPDATE_USER_MESSAGE_CARDS`.

- **Código:** `api/gworkspace.js` (edge, `iad1`; atende Chat e Docs pelo tipo de evento: `chat.messagePayload.message.matchedUrl`
  ou `docs.matchedUrl`), `api/_gworkspace_auth.js` (confere o ID token RS256 do Google só com WebCrypto: chaves de
  `oauth2/v3/certs`, emissor accounts.google.com, `aud` = `GWORKSPACE_AUDIENCE`, `email` = `GWORKSPACE_SA_EMAIL`;
  sem as duas variáveis recusa tudo com 401) e `api/_gworkspace_card.js` (puro: `montarCard`, `respostaChat`,
  `respostaDocs`; textos pt/en no próprio arquivo, idioma pelo `commonEventObject.userLocale`).
- **Exposição:** a função lê com a chave de serviço e o card aparece para o espaço inteiro, não só para quem colou.
  Tarefa da lista pessoal (`privada_de`) = card "Tarefa privada" sem título. **Card completo só no Chat, com o espaço
  inteiro no evento (`name` + `spaceType`) e sem `externalUserAllowed: true`** (`cardResumido`): o Google manda o
  evento em JSON do proto3, que omite booleano falso, então o campo só aparece quando o espaço aceita gente de fora
  (com a regra `=== false` o card da DM saía sempre resumido, 03/12/2026). Exigir o `spaceType` impede que um espaço
  incompleto (só o nome) passe por interno. Sem o espaço completo, com convidados de fora ou no Docs (o arquivo pode
  estar compartilhado fora) = só título, status e botão. Cada preview do Chat loga `[gworkspace] chat: {tipo, externo}`
  para conferir. Link sem tarefa ou de outra rota = `{}`; erro de leitura também devolve `{}`. A cor do
  status passa por `corSegura` (só hex) porque vai num atributo do HTML do card. **A v1 não confere quem colou o
  link** (exige o escopo `userinfo.email`): a proteção é o add-on instalado só no domínio, o id ser uuid e o card
  resumido fora do time. Conferir a pessoa (perfil ativo, não restrito ao VertaTask) entra na fase 2.
- **Configuração no Google (feita em 03/12/2026 pela conta matheus.assis@revenuelab.com.br):** projeto
  **`vertatask-workspace`** (número 685674325820) na organização revenuelab.com.br, com Google Chat API, Google
  Workspace Marketplace SDK e **Google Workspace Add-ons API** (exigida pelos deploys HTTP). Tela de permissão OAuth
  **Interna** (app "VertaTask"; sem ela o deploy não ganha cliente OAuth e não instala). Marketplace SDK → *Implantações
  HTTP*: deploy **`vertatask-preview`** com o manifesto `docs/gworkspace-addon.json` (escopo `workspace.linkpreview`,
  gatilho do Docs), instalado na conta. Chat API → *Configuração*: "Criar este app do Chat como um complemento do
  Workspace" marcado, nome/avatar/descrição, participar de espaços, **um endpoint comum para todos os gatilhos**
  (`https://app.revenuelab.com.br/api/gworkspace`), *Visualizações de links* com host `app.revenuelab.com.br` e
  **prefixo vazio** (o Chat exige prefixo terminado em `/`, e `tarefas/` não casa com `/tarefas?tarefa=`; a função
  devolve `{}` para link que não é de tarefa). Na Vercel (Production,
  tipo Config): `GWORKSPACE_AUDIENCE` = `https://app.revenuelab.com.br/api/gworkspace` e `GWORKSPACE_SA_EMAIL` =
  `service-685674325820@gcp-sa-gsuiteaddons.iam.gserviceaccount.com` (*Implantações HTTP → Recurso de autorização*).
- **Páginas públicas exigidas pelo Marketplace** (2026-12-03): `/vertatask/privacidade`, `/vertatask/termos` e
  `/vertatask/suporte` (`src/pages/VertaTaskLegal.jsx`, rotas públicas: não renomear, os links estão na ficha do app).
  Texto em markdown no dicionário `vertataskLegal` (pt/en), adaptado da Política de Privacidade e dos Termos de Uso da
  Verta (Drive, pasta de políticas); razão social, CNPJ, endereço, encarregado e e-mails em `src/lib/empresa.js`.
  Mudou o texto: atualize `EMPRESA.atualizado`.
- **Quem não tem o app instalado no Chat não gera preview** (o Chat nem chama a função; o *Install* do Marketplace SDK
  vale só para o Docs do desenvolvedor). **Publicado e instalado para todos em 03/12/2026:** Marketplace SDK →
  *Configuração do app* com visibilidade **Particular** (só o domínio; não muda depois de salva), instalação por
  usuário ou administrador, integração "HTTP ou outras implantações" com o deploy `vertatask-preview` (sem "App do
  Chat independente": o Chat vem pela Chat API marcada como add-on) e escopo `workspace.linkpreview`; *Detalhes do app*
  com os três links acima. Instalação do administrador feita pela conta **matheus@revenuelab.com.br** (a
  matheus.assis@ não é admin do Workspace) para a unidade organizacional raiz: Admin Console → Apps → Apps do Google
  Workspace Marketplace → VertaTask. Gente nova no domínio recebe o app sozinha. A restrição da *Visibilidade* da Chat API
  (só as contas de teste, de antes da publicação) foi desmarcada no mesmo dia; o card seguiu aparecendo na DM com o app.
- **Testado em 03/12/2026:** local, verificação do token com chaves geradas (válido; audience, e-mail, emissor,
  assinatura, kid e validade errados; sem env) e leitura das chaves reais do Google; a função devolve 405/401/400 nos
  casos certos; card montado com tarefas reais (atrasada, concluída com subtarefas, privada, inexistente) em pt e en.
  **Com o Google:** na DM com o app o card completo apareceu (responsável, vencimento, prioridade, subtarefas) e o
  log trouxe `{"tipo":"DIRECT_MESSAGE","externo":null}`. Falta conferir um espaço com outras pessoas e o smart chip
  do Docs (o prefixo `tarefas` do manifesto do Docs não foi testado).
- **Gravar pelo app:** a escrita com a chave de serviço não passa pela `tarefas_outbox` nem pelo histórico (os triggers
  exigem `auth.uid()`). Ação feita pelo Chat grava por uma RPC só da chave de serviço que põe o `sub` da pessoa em
  `request.jwt.claims` antes do insert (`set_config(..., true)`), como a `gworkspace_criar_tarefa` (migration 151): os
  triggers veem a pessoa, a tarefa entra na outbox e vai ao ClickUp. A RPC confere o perfil ativo e recusa o restrito.
- **Ação "Criar tarefa no VertaTask" no menu (⋮) da mensagem (2026-12-03, pedido do Matheus):** comando id `1`
  (`COMANDO_CRIAR_TAREFA`), tipo "Ação de mensagem" com "Abrir uma caixa de diálogo", em Chat API → Configuração →
  Comandos. Abre um formulário (título = 1ª linha da mensagem, lista, responsável = quem clicou, vencimento, descrição =
  texto da mensagem); "Criar tarefa" volta com `acao=criarTarefa` e os dados da mensagem nos `parameters` do botão. A
  descrição ganha a origem e o link da mensagem; o app responde na conversa (mesma thread) com o card da tarefa
  (resumido em espaço com gente de fora). Quem clicou = `chat.user.email` entre os perfis ativos (`gworkspace_usuario`).
  **Lista sugerida:** a pasta escolhida da última vez nesse espaço (`gworkspace_espacos`, gravada a cada criação), senão
  a pasta cujo nome (pasta, projeto ou canal do chat ligado ao projeto) é igual ao nome do espaço ou aparece inteiro nele
  (`pastaPeloNome`, o mais longo vence, empate não sugere). Envio repetido pelo Google em 30 min devolve a mesma tarefa
  (`gworkspace_tarefas.chave`). Depois de criar, chama `/api/tarefas-push` com o `CRON_SECRET`. Código puro em
  `api/_gworkspace_acao.js`.
  **Limites do Chat (achados no teste):** lista suspensa com mais de 100 opções e `type` no botão fazem o Chat recusar o
  formulário com "Ocorreu um erro no servidor" (a função responde 200 e não registra nada): a lista mostra as listas do
  cliente sugerido e só a principal de cada outro cliente (`MAX_ITENS`, 73 a 74 opções em 03/12). O app usa Markdown
  padrão no Chat (Configuração → Sintaxe de marcação), então negrito é `**x**`.
  **Primeira vez num espaço sem o app = erro do Google:** o Chat adiciona o app ao espaço e a ação falha na mesma hora
  (às vezes nem chama a função); a segunda tentativa funciona. Não há resposta nossa que evite. Por isso o VertaTask foi
  adicionado em 03/12/2026 aos 60 espaços existentes (Apps e integrações → Adicionar apps; conferido um a um). **Espaço
  novo:** adicionar o app ao criar; se esquecerem, a primeira tentativa dá erro e o app entra sozinho. Cada entrada do app
  num espaço gera um evento `addedToSpacePayload`, registrado no log `[gworkspace] outro evento`.
  **Testado em 03/12/2026 no Google Chat** (grupo multichat360): formulário com lista sugerida, tarefa criada como quem
  clicou (Matheus De Assis), resposta com o card na conversa, reenvio sem duplicar e envio ao ClickUp; a tarefa de teste
  foi arquivada. O e-mail de quem clicou vem em `chat.user.email` (o evento traz `name`, `displayName`, `avatarUrl`,
  `email`, `type`, `domainId`) e `appCommandType` chega como `MESSAGE_ACTION`.
- **Card que acompanha a tarefa (2026-12-07, migration 159, pedido do Matheus):** a resposta "X criou uma tarefa" do
  formulário saía como `createMessageAction`, que não devolve o nome da mensagem, e o card ficava parado (tarefa concluída
  pelo `/registrar-task` seguia BACKLOG no Chat). Agora `criarDoDialogo` publica a resposta pela Chat API com a conta do
  `GCHAT_SA_KEY` (`publicarCardCriado` em `api/_gworkspace_cards.js`, na thread da mensagem de origem), guarda o nome em
  `gworkspace_tarefas.card_mensagem` (com `card_resumido` e `card_idioma`) e fecha o formulário com `CLOSE_DIALOG`; sem a
  chave ou com erro, volta ao `createMessageAction` (card parado). Os gatilhos `trg_gworkspace_card_*` em `tarefas_itens`
  marcam `card_pendente` quando muda um campo do card na tarefa ou numa subtarefa dela, e `atualizarCardsChat` edita os
  cards (`PATCH …?updateMask=cardsV2`) no fim de `/api/tarefas-push`, do webhook do ClickUp e da rodada de
  `/api/tarefas-sync`. 404 (mensagem apagada) para de tentar; 429/5xx voltam para a fila. `api/_gchat.js` deixou de usar
  `Buffer` (roda também no edge). `dadosDaTarefa` mudou de `api/gworkspace.js` para `api/_gworkspace_cards.js`. Cards
  criados antes de 07/12 não têm o nome e seguem parados. Testado só com o Google e o banco simulados
  (`fecharDialogo`, publicar, reenvio, editar, 503, 404) e o gatilho numa transação desfeita; não visto no Chat.
- **Comando `/tarefa` (2026-12-04, pedido do Matheus):** comando id `2` (`COMANDO_NOVA_TAREFA`), tipo "Comando de barra"
  com "Abrir uma caixa de diálogo". Abre o mesmo formulário da ação de mensagem, com o título = o texto depois do comando
  (`message.argumentText`), descrição vazia e a mesma lista sugerida pelo espaço. A mensagem do comando não é publicada,
  então não há link de origem: a descrição ganha só "Criada no Google Chat com o comando /tarefa em {espaço}". A
  resposta ("**Nome** criou uma tarefa no VertaTask.") vai na thread só se o comando foi digitado numa thread que já
  existe (`threadReply`). O reenvio do Google não duplica: a chave usa um id gerado ao abrir o formulário (`pedido`).
- **Espaço do cliente novo (2026-12-04, pedido do Matheus):** o onboarding (`/cliente/novo`) chama
  `api/gchat-espaco.js` (edge) junto com a pasta do ClickUp, no lugar do antigo canal do ClickUp Chat (o
  `/api/clickup` não cria mais canal; a coluna `clickup_chat_channel_id` ficou, sem uso). A conta de serviço do
  `GCHAT_SA_KEY` cria o espaço com o nome do cliente (igual ao da pasta, então o `/tarefa` sugere a pasta pelo
  nome; o app já entra no espaço) e põe quem cadastrou (tenta como administradora do espaço) e os membros do squad
  que têm `profiles.google_chat_id`. Quem ficou de fora aparece no console. O espaço nasce **só para o domínio**
  (sem `externalUserAllowed`). Usa os escopos `chat.app.spaces.create` e `chat.app.memberships`
  (`ESCOPOS_ESPACO` em `api/_gchat.js`), declarados no Marketplace SDK (Configuração do app → Escopos do OAuth) e
  aprovados pelo admin do Workspace (matheus@) em Admin Console → Apps → Marketplace → VertaTask → Acesso aos dados
  em 04/12/2026. Escopo novo no app passa pelos mesmos dois passos; sem a aprovação o Google recusa e o onboarding
  segue sem o espaço (fail-soft). Ainda não testado criando um espaço de verdade.
- **Grupo do cliente pelo id (2026-12-16, pedido do Matheus, migration 180):** `projects_v2.gchat_espaco` (`spaces/…`) e
  `gchat_espaco_nome` (só para exibir), escolhidos em Cliente › Links (`src/components/GrupoChat.jsx`) e gravados sozinhos no
  onboarding. Vários projetos podem ter o mesmo grupo. A lista vem do GET de `api/gchat-espaco.js` (só grupos em que o app
  está; o que aceita gente de fora aparece bloqueado). Vinculado sem o app ou com gente de fora = aviso ao Account Manager.
  `GCHAT_SA_KEY` só existe em produção: no local a lista vem da fixture gitignored `src/dev/fixtures/gchat-grupos.json`.
- **`CRON_SECRET` (criado na Vercel em 03/12/2026):** não existia, e por isso as rotinas diárias do `vercel.json`
  (sincronização com o ClickUp, Clarity e preenchimento automático dos Resultados) eram recusadas com 401. É segredo:
  não dá para ler o valor depois; para trocar, `vercel env add CRON_SECRET production --force`.

### Chat (removido em 2026-12-04, pedido do Matheus)

O VertaTask teve um Chat (réplica do ClickUp Chat, 2026-09-15 a 2026-12-04; o time conversava pelos
comentários das tarefas). Saíram o item da coluna, `src/components/Chat/`, `useChat`, `src/lib/chat.js`,
`api/chat-sync.js` + `api/_chat_sync_core.js` e os scripts de importação/sincronização do ClickUp Chat; a
notificação de menção do chat já tinha saído na migration 153. `?aba=chat` cai nas tarefas e `/chat` redireciona
para `/tarefas`. O que as menções dos comentários usavam ficou em `src/lib/pessoas.js` (`corDe`, `iniciaisDe`,
`slugDe`, `extrairMencoes`) e `src/components/UI/PessoaAvatar.jsx`.
**O banco ficou como estava:** tabelas `chat_channels`, `chat_channel_members`, `chat_messages` (~23 mil
mensagens), `chat_outbox`, `chat_sync`, as RPCs `chat_unread_counts`/`chat_toggle_reaction`, o bucket
`chat-attachments` e as policies da 142. Rotinas de fora deste repositório que ainda gravem em `chat_messages`
(ex.: `tools/chat_clickup.py`) gravam onde ninguém lê.

#### Notificações no Google Chat (2026-12-04, migration 156, pedido do Matheus)

Os avisos das tarefas (`notifications.type` = `tarefa_mencao`, `tarefa_comentario`, `tarefa_atribuida`, gravados
pelos gatilhos de sempre) chegam como **mensagem direta do app VertaTask no Google Chat**, com o card (quem, tarefa,
cliente, vencimento, trecho do comentário) e o botão "Abrir tarefa" (`n.link`). Os avisos da mesma tarefa ficam no
mesmo fio da conversa (`threadKey` = `tarefa-<id>`). Saíram do app o popup (`NotificationCenter`), o botão
"Menções" da sidebar (`MencoesSino`, `useMencoes`) e a leitura ao abrir a tarefa. Antes (migration 153) já tinham
saído a notificação de menção do chat, a de ata nova e o popup de ata sem assinatura.

- **Fila:** a própria `notifications`. `chat_status` nulo = a enviar; `enviando` | `enviada` | `desligada`
  (preferência) | `sem_chat` (sem id do Chat ou sem conversa com o app) | `expirada` (mais de 2 h na fila) | `erro`
  | `antiga` (o que existia antes da 156). A RPC `notificacoes_chat_reivindicar` (só chave de serviço, `skip
  locked`; `enviando` há 5 min volta) entrega os itens a `enviarNotificacoesChat` (`api/_notificacoes_chat.js`),
  chamada no fim de `/api/tarefas-push` (toda escrita do front), do webhook do ClickUp e da rodada de
  `/api/tarefas-sync`. Erro do Chat volta para a fila até 30 min, depois `erro`. Conferir:
  `select chat_status, count(*) from notifications where created_at > now() - interval '1 day' group by 1`.
- **Google:** conta de serviço `vertatask-chat@vertatask-workspace.iam.gserviceaccount.com` (projeto
  `vertatask-workspace`, o mesmo do add-on), escopo `chat.bot`, chave em **`GCHAT_SA_KEY`** (o JSON inteiro da
  chave; sem ela o envio é pulado). Código em `api/_gchat.js` (JWT RS256 com WebCrypto + Buffer: só função Node).
  Com autenticação de app o `spaces:findDirectMessage` **não aceita e-mail**, só o id numérico da pessoa:
  `profiles.google_chat_id`, gravado pelo `api/gworkspace.js` a cada evento da pessoa no add-on
  (`lembrarIdDoChat`) e, para os 7 do time em 04/12/2026, à mão. Quem não tem conta no Workspace (perfis "Cliente"
  e Marcela) fica `sem_chat`. A conversa com o app existe para todo o domínio porque o app foi instalado pelo admin.
- **Preferências:** menu do avatar → "Notificações" (`NotificacoesModal`, dicionário `notificacoes`), um liga/desliga
  por tipo em `profiles.notificacoes` (`false` = desligado; chave ausente = ligado). O idioma da mensagem é o de
  `profiles.idioma`.
- **Teste:** `node scripts/testar_gchat.mjs <chave.json> <id-numérico> [--enviar]`. Testado em 04/12/2026: um
  `tarefa_comentario` chegou na DM do Matheus De Assis; a tela de preferências conferida logada (pt, en, escuro).
- **Travas (migrations 157 e 158):** o usuário logado não altera mais `notifications` (só apaga; quem escreve são os
  gatilhos e a chave de serviço), porque editar `data.tarefa_id` e zerar `chat_status` fazia o Chat mandar o título
  de uma tarefa que ele não vê; e o `google_chat_id` só muda pela chave de serviço ou SQL direto (o gatilho
  `trg_profiles_google_chat_id_trava` mantém o valor antigo quando vem com o token do usuário e, no INSERT, deixa vazio). O botão da mensagem
  só usa `link` que é caminho do app.

- **Comentário de tarefa:** `tarefas_comentarios.mencionados uuid[]`. No VertaTask o `@` do editor
  (`MencoesPlugin`, `LexicalTypeaheadMenuPlugin`, prop `mencoes` do `MarkdownEditor`, só no modo Visual) insere
  `@Nome_Sobrenome` (o formato do chat antigo), e `criarComentario(tarefaId, texto, mencionados)` grava os ids
  (`extrairMencoes`). Do ClickUp vêm dos blocos `{ type: 'tag', user: { id } }` do comentário
  (`mencionadosDoComentario` em `_tarefas_clickup_map.js`, usado pela rodada e pelo webhook). No push, o
  `@Nome_Sobrenome` vira bloco `tag` (`blocosComMencoes` em `_tarefas_push_core.js`), então a pessoa é avisada
  no ClickUp também (testado em 25/11/2026; 400 cai para `comment_text`). Na tela o comentário mostra
  `**@Nome Sobrenome**`.
- **Triggers:** `tarefas_comentario_mencao_notifica` (insert ou update de `mencionados`; só os ids novos;
  ignora comentário com mais de 3 dias, porque o ClickUp chega com a data de lá) e
  `tarefas_comentario_notifica` não manda o "comentou" genérico para quem já foi marcado.

### Otimizações (`/otimizacoes`): sugestões do playbook de todos os clientes

**Tela (redesenho de 2026-12-17, pedido do Matheus):** quatro abas por quem precisa agir (`?aba=`): **Aprovar** (críticas
do agente), **Fazer** (modo manual, vira tarefa no ClickUp; agrupa por cliente ou tipo de trabalho), **Agente** (falhou, vai
executar, feito em 7 dias) e **Histórico** (tabela). Sem `?aba=`, abre na primeira com algo esperando. Lista à esquerda e
decisão à direita (no celular, a decisão abre num `Modal`); decidir abre a próxima. Teclado: J/K, X, A, R.
- **Em massa (2026-12-23, pedido do Matheus):** caixa em cada linha, no cliente e "Selecionar todas" (sem os pedidos antigos). Com algo
  marcado, a barra de decisão vira a `EmMassa.jsx`: uma justificativa para todas (obrigatória para recusar, opcional para aprovar;
  vai para `motivo` de cada decisão, que o agente lê) e um botão por tipo de decisão (`acoesEmMassa` em `otimizacoesTela.js`). Grava uma
  por vez (`GRAVAR` na `Central`); o que falhar continua marcado com o erro na tela. Marcado escondido por filtro não é decidido, trocar
  de aba limpa a seleção, e A/R ficam desligados enquanto houver marcados. "Criar tarefa" em massa cria direto, sem o formulário da
  página do cliente. Aprovar troca de vídeo de topo fica de fora (`umaPorVez`: a pessoa escolhe o Reel), reprovar entra; troca em
  andamento não tem caixa (`temDecisaoEmMassa`). O painel do Dashboard de Tráfego não tem seleção em massa.
- **A mesma tela em três lugares:** a Central, a aba **Sugestões** da página do cliente (`Central` com `projeto`: agrupa por conta,
  aba em estado local, altura até o fim da tela; "Criar tarefa" abre o `NovaTarefaClickUpModal` por `onCriarTarefa`) e o painel do
  Dashboard de Tráfego (HTML do viewer, com as regras e os textos copiados para `vendor/` pelo `sync-playbook-vendor.mjs`).
  Quem cai em cada aba, o número principal e o que cada botão faz (`acoesDoItem`) ficam só em `otimizacoesTela.js`.
- Arquivos: `src/pages/Otimizacoes.jsx` (dados), `src/components/Otimizacoes/` (tela em `Central.jsx`) e as regras
  puras em `src/lib/otimizacoesTela.js` (`separarItens`, `acoesDoItem`, `metricaPrincipal`; self-check `node scripts/otimizacoes_tela.check.mjs`).
  **Regra nova no motor:** ícone em `comum.js` e título curto em `otimizacoes.acoes` (sem eles, aparece o título do motor); se o
  número que importa não for o custo, um caso em `metricaPrincipal`.
- **Vencidas:** crítica ou erro que o motor não sugere mais (`sg.vigentes`, Map `project_id|chave` → sugestão de hoje) sai da lista
  e do contador, e vai para o rodapé com "Arquivar N" (`descartada` com `valida_ate` de hoje: volta se a regra disparar de novo).
  `vigentes` é null enquanto o dash ou os orçamentos não carregaram; pedidos do time (`REGRAS_DO_TIME`) e projeto sem dado nunca vencem.
- A crítica ainda vigente mostra os números de hoje, não os do dia em que foi criada; a recomendação do agente leva a data dela.
- **Ajuda e tour (2026-12-17, pedido do Matheus):** botão "Como usar" no cabeçalho abre o painel `Ajuda.jsx` (textos em `otimizacoesAjuda`,
  fora do `otimizacoes` para não ir ao viewer), que também inicia o tour. O tour abre sozinho uma vez por navegador, só na Central
  (`localStorage['otimizacoes.tourVisto']`); no Dashboard de Tráfego o link leva a `/otimizacoes?ajuda=1`. **Mudou aba, botão ou regra, atualize os textos.**
- O contador da Inicial (`CriativosAoVivo` → `onCriticas`) e a faixa de `/clientes` (`OtimizacoesBanner`) usam o mesmo `separarItens`,
  então batem com as abas Aprovar e Fazer, para onde cada um leva.
- Sem login: `/dev/otimizacoes` (só em DEV), com a fixture gitignored de `node --env-file=.env scripts/fixture_otimizacoes.mjs`.


Central que junta as sugestões do playbook (mesmo motor `playbookSugestoes.js` da página
do cliente) de **todos** os clientes, agrupadas por cliente e ordenadas pela urgência.
Cada cartão diz a **Otimização** (ação em uma frase), o **Onde está** (Campanha → Conjunto
→ Anúncio + `ad_id`) e o **Por quê** (contexto + evidências dos últimos 7 dias).

- **Dados:** `useDashboardData({ source: 'api', dias: 20 })` (o mesmo fetch da home, que
  agora vive no `Dashboard` e é passado por prop ao `ProjectListView` e ao
  `OtimizacoesBanner`) + `useSugestoesGlobais(dash)`, que agrupa as linhas do dash por
  projeto pelo vínculo conta → projeto e roda `gerarSugestoesProjeto` por projeto.
- **Janela = 7 dias FECHADOS, igual ao Gerenciador e ao Google Ads** (`janelas()` em
  `playbookSugestoes.js`): termina em ontem (America/Sao_Paulo), nunca em hoje, porque o dia
  parcial fazia o card divergir dos dois. Validado em 2026-10-08 contra a API do Meta (Nomus,
  Bio Cosméticos, Nectar: gasto, impressões, cliques no link e leads idênticos por anúncio,
  nas duas semanas) e contra o Google Ads (Nomus: gasto, cliques e impressões idênticos por
  campanha; conversões diferem em até 0,01 pelo arredondamento por linha). Única métrica que
  NÃO é reproduzível: frequência (o dash guarda a frequência diária; a de 7 dias do Meta usa
  alcance único). `janelaAnalise()` devolve a janela exibida nas telas. Script de conferência:
  comparar `dash_insights` somado por `ad_id` com `/act_<id>/insights?level=ad` no mesmo
  intervalo.
- **Anúncio é identificado pelo `ad_id`**, nunca pelo nome: o mesmo nome ("01") existe em
  vários conjuntos e até dentro do mesmo conjunto. Agrupar por nome soma métricas de
  anúncios diferentes e dá veredito errado. Fallback campanha + conjunto + nome só pra
  linha sem `ad_id`.
- **Decisão** (migration 092): `projeto_sugestoes` aceita `aceita | recusada | descartada`,
  com `motivo`, `canal`, `conta`, `campanha`, `conjunto`, `anuncio`, `ad_id`, `acao`,
  `decidida_em`, `decidida_por` e a fila da automação `execucao_status`
  (`pendente` ao aceitar na central → o robô marca `executada`/`erro` + `executada_em` +
  `execucao_log`). `linhaDecisao()` em `useSugestoesGlobais.js` monta a linha; o hub da
  página do cliente usa a mesma função, mas aceitar lá vira tarefa no ClickUp pra uma
  pessoa e grava `execucao_status = null` (fora da fila do robô).
- **Aceitar na central cria a tarefa no VertaTask do cliente** (`criarTarefaDaSugestao` em
  `src/lib/aceitarSugestao.js`, sem modal): lista "Geral" da pasta, tipo e horas da própria
  sugestão, responsável = quem o squad do cliente designou ao departamento do tipo (cai em
  quem está aceitando se o squad não define), data pela carga real do time (`sugerir`), e a
  descrição em markdown com o caminho e o link do gerenciador. Desde 21/12/2026 a tarefa nasce no
  VertaTask (`criar` de `/api/atividades`, vai ao ClickUp pela outbox) e a decisão grava `tarefa_id`
  (migration 184) e `atividade_id`; as antigas têm `clickup_task_id`/`clickup_task_url`. O link é
  `linkDaTarefa(d)` de `otimizacoesTela.js` (também no viewer). Responsável sem ClickUp vale. Se a criação
  falhar (cliente sem pasta no VertaTask, sem responsável), a decisão é gravada mesmo assim com
  `execucao_log.erro_tarefa` e o histórico oferece "Criar tarefa" pra tentar de novo. Continua entrando na fila da
  automação (`execucao_status = 'pendente'`). Validado em produção em 2026-10-08 criando e
  apagando uma tarefa de teste no projeto Revenue Lab.
- **Fila pra automação:** `select * from projeto_sugestoes where execucao_status = 'pendente'`
  (índice parcial `idx_projeto_sugestoes_fila`); o `payload` tem a sugestão inteira
  (caminho, evidências, passos, regra).
- **Link direto no gerenciador:** `linkGerenciador(canal, ids)` em `playbookSugestoes.js`
  monta a URL no nível mais específico da regra (Meta: `adsmanager/manage/ads?act=<account_id>
  &selected_ad_ids=` | `selected_adset_ids=` | `adsets?...&selected_campaign_ids=`; Google:
  `ads.google.com/aw/adgroups?campaignId=<id>&__e=<customer_id>`). Os IDs vêm do jsonb do
  `dash_insights` (`account_id`, `campaign_id`, `adset_id`, `ad_id` no Meta; `customer_id`,
  `campaign_id` no Google), gravados pelo coletor `dashboard-api` desde 2026-10-08; linha
  antiga sem ID = sugestão sem botão. O link abre no perfil logado do navegador, que precisa
  ter acesso à conta. Vai também na descrição do ClickUp e no `payload.caminho.url`.
  **Google via MCC não respeita o deep link** (testado em 2026-10-08): abre o seletor de
  contas e, escolhida a MCC, cai no nível da gerenciadora sem a campanha; só o `ocid`
  interno (que não vem pela API) pularia isso. Por isso o card mostra o CID formatado
  (`fmtCid`) pra colar na busca do seletor.
- **Gestor de tráfego autônomo (2026-11-24, migration 137, pedido do Matheus).** O agente `gestor-trafego` do
  Escritório dos Agentes roda a Central sozinho. Quem faz cada regra está em `src/lib/otimizacoesAgente.js`
  (`modoDoAgente`, arquivo puro que o Escritório importa da main): **auto** = o agente executa na rodada diária
  (pausar anúncio por `ad_id` + `_TESTADO`, `conj_remanejar`, Google `camp_cpl_alto` −20%); **critica** = vai para a
  aba **Aprovar** (até 17/12 chamada Crítico) e só é executada depois de aprovada (`conj_desligar`, `escalar`, `camp_remanejar`, `trocar_verba`, Google `perda_orcamento`: desligar
  estrutura e aumentar verba); **manual** = precisa de pessoa (criativo, investigação, campanha nova). Status novo
  `critica` em `projeto_sugestoes` (com `critica_motivo`; não aparece entre as pendentes porque `pendente()` só devolve
  sugestão sem decisão); Aprovar = `aceita` + `execucao_status = 'pendente'` + `aprovada_por/em`; Reprovar =
  `recusada` com motivo. "Aceitar" de sugestão auto ou crítica (na Central e no painel do viewer) **não cria tarefa
  no ClickUp**: vai direto para a fila do agente (`aceitarComTarefa` devolve `agente: true`). Comentários por
  sugestão em `projeto_sugestoes_comentarios` (casados por `project_id` + `chave`, valem sem decisão; realtime),
  no detalhe da sugestão, em qualquer aba; o agente lê os de pessoa com `tratado_em` vazio, responde e marca.
  O agente calcula as mesmas sugestões fora do navegador com `scripts/otimizacoes_pendentes.mjs` (mesmo motor
  vendor, mesmas views e o mesmo recorte de 20 dias do `dash_insights`, valores como texto como no CSV de
  `/api/dash-data`; conferido em 24/11: 158 pendentes em 53 clientes, igual à tela) e devolve também `vigentes`
  (tudo que a regra dispara hoje): item antigo da fila cuja regra não vale mais é cancelado, não executado. As
  travas da execução (último anúncio do conjunto, +20% de verba no dia, orçamento compartilhado do Google) estão
  em `Escritorio dos Agentes/lib/otimizacoes.mjs`. `reconciliar_fila_otimizacoes` (137) não mexe mais nas regras
  não-anúncio que o agente executa. **Regra nova no motor: classifique em `MODO_POR_REGRA`** (sem entrada = manual).
- **Troca do vídeo de topo por Reel do cliente (2026-12-23, migration 189, pedido do Matheus).** Em `meta:topo_gancho` e
  `meta:ad_trocar` de topo (`s.topo`; `conj_desligar` fica de fora), o agente procura no Instagram do anúncio atual antes de
  pausar. Regras puras em `src/lib/topoSubstituto.js` (o Escritório importa da main, e **a existência do arquivo na main é o
  que liga o fluxo**; self-check `node scripts/topo_substituto.check.mjs`): Reels de até 90 dias, 200+ visualizações, sem os
  já anunciados na conta nem os de data ou campanha vencida, ordenados pelo gancho orgânico (100 − `reels_skip_rate`).
  Personagem licenciado e oferta velha são julgados pelo agente, que lê a legenda e olha a capa.
  Estados em `projeto_sugestoes`: `critica` com `payload.substitutos` (até 3) e `payload.busca` → a pessoa escolhe em
  Aprovar (`OpcoesTopo.jsx`; no viewer, `otmTrocaHTML`) e grava `payload.substituto_escolhido` → o agente sobe o Reel e grava
  `execucao_log.troca` (segue `pendente`, "trocando") → o antigo só é pausado com o novo entregando; reprovado pelo Meta ou
  48 h sem entregar vira `erro` e o antigo fica no ar. Sem Reel que sirva, `execucao_log.gravar` põe o item em **Fazer**. A
  189 impede o `reconciliar_fila_otimizacoes` de fechar uma troca em andamento.
  Conta que não aceita anúncio de visita ao perfil pela API (erro 2016153, ex.: Nomus e Neuroexperts) é descoberta na busca
  e vira trabalho no Gerenciador, com os links. Execução em `Escritorio dos Agentes/lib/topoSubstituto.mjs`.
- **Negativar termo pelo Dashboard de Tráfego (2026-12-08, migration 161, pedido do Matheus).** Na aba Termos de
  pesquisa de uma conta Google, a coluna "Negativar" abre um formulário na própria linha: campanhas onde o termo
  apareceu (com cliques, gasto e conversões; todas marcadas), correspondência **Exata** (padrão, volta a ela a cada
  abertura) ou Frase, e Enviar. Cada campanha vira uma decisão em `projeto_sugestoes` (`aceita` + `execucao_status =
  'pendente'`, `origem: 'dashboard'`) com a chave `<conta>|google:negativar_termo:<campaignId>:<termo normalizado>`
  e `payload.negativa = { termo, correspondencia }`, gravada pela ponte `__rlOtimizacoes.negativar` (sessão do app;
  sem ponte ou sem projeto o botão fica desabilitado, e no link compartilhado a coluna não aparece). A linha mostra
  "Na fila", "Negativado" ou "Falhou" pelo `execucao_status`. A regra não vem do motor: `google:negativar_termo` é
  `auto` em `MODO_POR_REGRA` (manual se faltar termo, conta ou campanha), a reconciliação (161) não mexe nela e o
  executor do Escritório (`REGRAS_DO_TIME` em `lib/otimizacoes.mjs`) a roda sem conferir se a regra "ainda vale":
  confere se a negativa já existe (conta como feita), acha a campanha pelo nome se faltar o id, faz o dry-run e
  aplica com `add-negative`. Conta `5341331280` é recusada.
- **Pausar anúncio pelo Dashboard de Tráfego (2026-12-09, migration 162, pedido do Matheus).** Na tabela de anúncios
  do Meta, a coluna Status ganha o botão **Pausar** nos anúncios ativos (também nos ativos sem entrega e nos cartões do
  celular). Ele abre uma janela com campanha, conjunto, ID e gasto/conversões/CPL do período, motivo opcional e, quando
  o snapshot diz que é o **último anúncio ativo do conjunto**, um aviso com a caixa "Pausar mesmo assim" (sem ela o
  botão fica travado). Enviar grava pela ponte `__rlOtimizacoes.pausar` uma decisão em `projeto_sugestoes`
  (`aceita` + `execucao_status = 'pendente'`, `origem: 'dashboard'`) com a chave `<conta>|meta:ad_pausar:<ad_id>`,
  `caminho` completo (ids de conta, campanha, conjunto e anúncio), `forcarUltimo` e `motivoPessoa`. A linha mostra
  "Pausando" (fila), "Pausado pelo agente" (executada; a linha fica apagada até o status do Meta mudar) ou "Não
  pausou" (motivo no title), e relê as decisões a cada 20 s enquanto houver pedido na fila. Sem ponte ou sem projeto a
  janela explica e não envia; no link compartilhado o botão não aparece. `meta:ad_pausar` é `auto` em
  `MODO_POR_REGRA`; a reconciliação (162) só tira o pedido da fila quando o anúncio já está pausado (conversão depois
  do pedido não bloqueia: a pessoa decidiu). No Escritório (`lib/otimizacoes.mjs`) a regra está em `REGRAS_DO_TIME` e
  em `REGRAS_IMEDIATAS`: o runner chama `executarPedidosImediatos` a cada minuto, então a pausa sai em até ~1 min com
  o Escritório ligado (sem esperar a rodada de hora em hora), pelo mesmo `pausarAnuncio` do agente (renomeia com
  `_TESTADO`; trava do último anúncio, salvo `forcarUltimo`), e o agente comenta o resultado na sugestão.
- **Conta oculta no dashboard não gera sugestão (2026-11-24, pedido do Matheus):** cliente que saiu ou que não
  operamos mais. `gerarSugestoesProjeto` pula `accounts[conta].hidden` (depois de contar `varias`, então as chaves
  das outras contas do projeto não mudam) e o painel do viewer devolve vazio para conta oculta. Vale para a Central,
  a página do cliente, o dashboard e o agente.
- Recusar exige motivo. "Reabrir" apaga a decisão (volta a aparecer se a regra ainda valer);
  não aparece em decisão já executada. Item "Otimizações" na seção Operação da sidebar e
  atalho na home (`src/components/Dashboard/OtimizacoesBanner.jsx`).
- **Painel de Otimizações dentro do Dashboard de Tráfego** (substituiu o card "Análise IA" do
  viewer, em 2026-10-12). Aparece na aba Campanhas de toda conta Meta e Google, no fim da
  página, e **acompanha o escopo**: conta inteira, campanha (`drillCampaign`), conjunto/grupo
  (`drillAdset`) ou um anúncio (selo ✨ n ao lado do nome na tabela de anúncios, que filtra o
  painel só nele). Mostra só o que pertence ao escopo, via `caminho` da sugestão
  (`otmEscopo()` em `viewer.html`). Google só gera sugestão de campanha e conta, então no nível
  do grupo o painel explica isso. Desde 17/12/2026 tem as quatro abas da Central (Aprovar, Fazer, Agente, Histórico), com
  lista à esquerda e decisão à direita; abaixo de 900 px a decisão abre embaixo da linha. Textos por `tt('otimizacoes.…')`,
  do dicionário gerado. Não aparece no link compartilhado (`?shared=1`).
  - **Motor único:** o viewer é HTML estático em `public/` e não importa de `src/`, então usa
    `public/dash-teste/vendor/playbookSugestoes.js`, **gerado** de `src/lib/playbookSugestoes.js`
    por `scripts/sync-playbook-vendor.mjs` (roda no `predev` e no `prebuild`). Nunca edite a cópia.
    A janela é fixa, 7 dias fechados contra os 7 anteriores, e não segue o filtro de período.
  - **Mesmas decisões da Central:** lê/grava `projeto_sugestoes` (leitura direta por REST com o
    token da sessão; gravação pela ponte). A chave da sugestão leva o prefixo `conta|` quando o
    projeto tem mais de uma conta com dado nos últimos 20 dias (`otmVarias()`, espelha
    `gerarSugestoesProjeto`); se isso divergir, a mesma sugestão aparece pendente num lugar e
    decidida no outro. `gerarSugestoesConta()` é o ponto comum entre projeto e conta única.
  - **Ponte `window.parent.__rlOtimizacoes`** (`src/components/OtimizacoesBridge.jsx`, montada no
    `AppLayout`): `aceitar`, `recusar`, `aprovar`, `reprovar`, `arquivar`, `comentar`, `criarTarefa`, `reabrir`. Reaproveita
    `aceitarComTarefa()` (`src/lib/aceitarSugestao.js`), o mesmo caminho da página /otimizacoes
    (cria a atividade no ClickUp pelo squad do cliente e entra na fila da automação). O viewer não
    reimplementa nada disso. Sem a ponte (viewer aberto direto, sem login, conta sem projeto
    vinculado) o painel fica só de leitura e diz o motivo.

### Página do cliente (`/cliente/:id`): hub em 2 colunas

`ClientProfile.jsx` abre na seção `hub` (visão geral) com layout inspirado em CRM: **esquerda**
(340px; 380px a partir de `2xl`) cartão do cliente (logo, contrato, LTV, squad, risco, momento, links), ações rápidas
(Otimização / Anotação / Tarefa / Reunião) e `HubInformacoes` (dados cadastrais); **centro** o menu da página e,
abaixo, `HubCentro` (abas do hub) ou o módulo aberto com breadcrumb "Visão geral › Menu › Grupo › Módulo",
ocupando o resto da largura. A antiga coluna
direita (`HubDireita`: resumo de Jornada, Central de anúncios, LPs, Campanhas, Anexos, Links, NPS e
Atas) foi removida em 2026-10-26 a pedido do Matheus. Abaixo de `xl` as colunas empilham e os módulos viram drawer pelo hambúrguer.

- **Menu da página** (`src/components/ProjetoHub/MenuCliente.jsx`, 2026-10-27): substituiu a barra de abas do
  `HubCentro` e o antigo menu de Módulos. "Visão geral" + cinco menus suspensos, nesta ordem (pedido do Matheus):
  **Cliente** (Cadastro: Dados, Banco de Mídia, Links, Anexos · Estratégia: Kickoff, Produto/Serviço, Personas,
  Oferta, Estratégia, Ferramentas), **Projetos** (Tarefas, Reuniões, Anotações, Jornada, NPS), **Resultados**
  (Desempenho: Tráfego, Funil · Otimização: Sugestões, Otimizações · Leads e vendas: CRM, Banco de Dados; numa
  coluna só, `colunas: 1`), **Planejamento** (ROI, Plan. de campanhas, Labs Meta/Google) e **Criação** (Anúncios ·
  Landing pages). A estrutura é a constante `MENU_CLIENTE`: item `'aba:<id>'` abre uma aba do hub (estado `abaHub`
  no `ClientProfile`, que agora controla o `HubCentro` por `tab`/`onAbrirTab`), o resto é id de seção; o rótulo do
  menu é livre, o id não muda. Não há gaveta "Outros": item em teste leva `beta: true` (selo no item). O painel abre
  para a direita do botão e recua só o que passar da tela (`Painel`). A lupa no fim busca em todos os itens; no
  mobile o drawer mostra a mesma hierarquia (`MenuClienteLista`). O número de sugestões pendentes vem de
  `useSugestoesGlobais(dash, { projectId })` + `separarItens` (aprovar + fazer + falhas; no `ClientProfile`, pra aparecer com um módulo aberto). Trocar de seção leva ao topo da página.
- **Coluna do cliente recolhível em todas as visões** (botão no começo do menu, `localStorage['rl:cliente-info-recolhida']`):
  recolhida, o Voltar e o nome do cliente vão para a barra do menu.

- **Timeline** (`src/hooks/useProjetoHub.js`): união de `projeto_otimizacoes` (otimizações
  feitas + anotações, migration 089), `atividades_planejadas` do projeto, `tarefas_itens`
  da pasta do cliente (réplica do ClickUp) e `meeting_minutes`, agrupada por mês. Abas do hub (escolhidas pelo
  menu): Resumo (= Visão geral), Tarefas, Sugestões, Otimizações e Anotações; Reuniões virou o módulo de atas e
  Resultados virou os módulos de Tráfego e Funil. A aba **Tarefas** é a área do VertaTask
  (`TarefasDoCliente` → `AreaTarefas`, carregada sob demanda): a linha do tempo de tarefas, as tarefas planejadas e
  o filtro de período que a aba tinha saíram (2026-10-26). Com `?tarefa=`, `?view=` ou `?lista=` na URL a página abre
  nessa aba; sair dela limpa esses parâmetros. Para não haver dois scrolls na mesma região, nessa aba a área vai do
  ponto onde começa até o fim da tela (`useAlturaAteOFim`, margem de 24 px) e a coluna esquerda fica `sticky` com
  rolagem própria (`travarRolagem` no `ClientProfile`, que guarda a aba aberta): a página não rola.
- **Resumo do cliente** (`ResumoCliente.jsx`, topo da Visão geral, 2026-11-27, pedido do Matheus): produtos
  contratados (`services` + entregáveis de `servicesData`), MRR (assessoria) ou valor único (aceleração; "parcelado"
  se `contract_payment_type = 'mensal'`), cliente desde (`client_since`, senão `contract_date`), investimento em mídia
  e parâmetros + metas da Calculadora de ROI principal (`roiCalc`, metas por `calcularResultadoRoi`), distribuição da
  verba pelos canais da 1ª conta do Planejamento de Campanhas (`%` × orçamento do plano; avisa se o ROI diverge) e as
  observações do projeto, editáveis ali (`updateProject({ observacoes })`, o mesmo campo da coluna esquerda).
- **Sugestões do playbook** (`src/lib/playbookSugestoes.js`, puro): regras do Roadmap Ads e
  dos guardrails aplicadas aos últimos 7 dias do `dash_insights` (via `useDashboardData`
  com `projectId` e `dias: 16`) vs. os 7 anteriores, por conta vinculada. **Toda regra de
  CPL / conversão / escala olha só campanhas de FUNDO e MEIO** (`classifyFunnel`); topo de
  funil nunca é julgado por CPL, e o "CPL da conta" também exclui topo. Meta (fundo/meio):
  sem entrega, meta de CPL indefinida, anúncio sem conversão (≥ 2× CPL ideal ou R$ 35, ≥ 3
  dias), anúncio com CPL ≥ 2× meta, CTR link < 0,5% (não vale pra topo), saturação (freq ≥
  3,5 + CTR caindo), fundo com < 3 criativos ativos, escalar conjunto (CPL ≤ 0,8× meta,
  estável 3 dias), CPL fundo+meio +30%, sem campanha FUNDO, sem TOPO com verba ≥ R$ 2k.
  Meta (topo): a régua do Protocolo é vídeo (taxa de gancho = 3 s / impressões ≥ 30%,
  tempo médio > 10 s, retenção 25% / ThruPlay) e visita ao perfil / seguidores, que o dash
  não traz; a regra `meta:topo_gancho` troca vídeo com gancho < 30% (≥ R$ 35, ≥ 2k
  impressões, ≥ 3 dias). Google: campanha sem conversão, CPL ≥ 2× meta, perda por
  orçamento ≥ 30%, CTR < 2%, taxa de conversão < 5%. Conversão Meta = coluna `Conversões`
  (fallback CFG). Cada sugestão tem `chave` estável; o estado vive em `projeto_sugestoes`
  (aceita ou recusada com motivo → some; descartada/arquivada → volta após `valida_ate`).
  **Régua de custo (2026-11-14, `reguaDeCusto`):** as regras de custo alto, sem conversão e perda
  por orçamento comparam com a meta da calculadora **ou com o custo médio real da conta** (14 dias,
  fundo + meio, mesma métrica; no Google, a conta inteira), quando a meta está vazia ou a média
  passa de 1,5× a meta (`DIVERGENCIA_MEDIA`) e há ≥ 5 conversões (`MIN_CONV_MEDIA`). Com a média
  como régua, custo alto = ≥ 1,5× a média (`FATOR_ACIMA_MEDIA`), e o anúncio abaixo da média fica no
  ar mesmo acima da meta. Textos `adCplAltoMedia` / `gCampCplAltoMedia` e `T.regua` em
  `playbookTextos.js`; a chave da sugestão não muda. Escalar continua só pela meta.
  Desde 2026-12-29 isso vale só no Google (`reguaDoGoogle`, `GOOGLE_*`).
  **Corte em 1× com a calculadora de teto (2026-12-29, `reguaDeCusto(meta, media, propria)`, Meta, fundo e meio):** corte =
  `FATOR_CORTE` (1) × a calculadora; se a média própria está abaixo dela, o corte é a média × 1,2 (`MARGEM_MEDIA`, 2026-12-30), limitado à calculadora. `mediaPropria`: a do conjunto com 2+
  conjuntos ativos, a da campanha com 1, sempre com ≥ 5 conversões em 7 dias. A média da conta (14 dias) só é teto com a
  calculadora vazia, também × 1,2. Piso de R$ 35 (`GASTO_MINIMO_SEM_RESULTADO`) e 72 h em qualquer régua. Textos `adCplAltoPropria`.
  `ad_ctr_baixo` usa calculadora ou média da conta; `escalar`, só a calculadora. Teste: `node scripts/regua_campanha.check.mjs`.
  `conj_remanejar` vem depois: conjunto com anúncio para cortar não cede verba, e cede também quem passa da calculadora e da média.
  **Pedir criativo por conjunto (2026-12-29, `meta:poucos_criativos:<adset_id>`):** conjunto de fundo com < 3 ativos
  (`ALVO_CRIATIVOS`, zero incluído) e gaveta vazia. A contagem vem do coletor (`dashboard-api`, `contar_gaveta`) pela
  `dash_orcamentos_meta` (migration 192); sem ela a regra não roda.
  **Campanha de um anúncio só:** `conj_desligar` com `paraCampanha` é `critica` e o gatilho `avisar_campanha_parando`
  (migration 193) avisa AM, gestor e Matheus pela fila `notifications` (tipo `otimizacao_campanha`, entregue no Google Chat
  pelo GET /api/ata-ia a cada 10 min). Aprovado, o Escritório pausa anúncio, conjunto e campanha.
  **Calculadora de e-commerce às segundas (`api/_calculadora_ecom.js`):** pg_cron `calculadora-ecom` chama
  `/api/resultados-autofill?calculadora=1` (`&dry=1` só mostra) e grava as taxas do funil dos últimos 7 dias; o anterior fica em
  `result.taxasAuto`. E-commerce também fica fora de `google:conv_rate` e do bloco de landing pages da Inicial.
  **Conjunto de um anúncio só acima do corte (2026-12-24):** se o último anúncio ativo do conjunto cai em
  `ad_cpl_alto` ou `ad_sem_conv`, sai `meta:conj_desligar` com `porCusto: true` mesmo sem conjunto melhor (a verba vai
  pro melhor, se houver), e `modoDoAgente` devolve `auto`. Se era o único conjunto ativo da campanha
  (`paraCampanha: true`), fica `critica`. CTR baixo e gancho seguem a regra do último anúncio (abaixo).
  **Conjunto só sai com a gaveta testada (2026-12-28, pedido do Matheus, fundo e meio):** o motor não enxerga a gaveta (anúncio
  pausado que nunca gastou não tem linha no dash), então quem confere é o executor do Escritório, no Meta, na hora de executar
  `meta:conj_desligar`: com anúncio sem teste no conjunto, ativa esse, pausa o reprovado e mantém o conjunto, também quando o modo
  é `critica`. Se só sobrou anúncio que depende de uma pessoa, vai para a aba Aprovar (`payload.gavetaPresa` guarda os IDs que a
  pessoa viu). Por isso uma `conj_desligar` executada pode ter deixado o conjunto no ar: vale o `execucao_log`.
  **Último anúncio do conjunto (2026-11-14, `MIN_ADS_CONJUNTO = 1`, `separarPausaTroca`):** antes
  de sugerir pausa (`ad_sem_conv`, `ad_cpl_alto`, `ad_ctr_baixo`, `topo_gancho`), o motor conta os anúncios ativos do
  conjunto (`adset_id`, senão campanha + conjunto) e desconta do pior pro menos pior (sem conversão
  antes de custo alto). O último ativo nunca é pausado sozinho: se outro conjunto ativo da mesma
  campanha está melhor (com conversão, custo menor que o do anúncio e abaixo do corte da régua; no
  topo, gancho ≥ 30%), vira `meta:conj_desligar:<ad_id>` (`T.regras.conjDesligar`: pausa anúncio e
  conjunto, verba pro conjunto melhor); senão vira `meta:ad_trocar:<ad_id>` (`T.regras.adTrocar`,
  sobe o substituto e só depois pausa). As duas chaves ficam fora de `REGRA_AUTOMATICA` (sempre
  `manual`).
  **Anúncio com CTR baixo (2026-12-15, `meta:ad_ctr_baixo:<ad_id>`, `T.regras.adCtrBaixo`):** anúncio
  ativo de fundo/meio que otimiza para conversão, ≥ 3 dias, que gastou ≥ 1× a régua (`reguaDeCusto`) com
  CTR de link ≤ 0,5% (`CTR_MIN_ANUNCIO`) e zero conversão é pausado com `_TESTADO`. Com
  conversão, quem decide é `ad_cpl_alto`. Sem régua a regra não dispara. Entra depois de `ad_sem_conv` e `ad_cpl_alto` (o anúncio nunca sai em
  duas regras) e respeita o último anúncio do conjunto. Modo `auto` em `otimizacoesAgente.js`; fila na
  migration 176.
  **Conjunto caro remaneja verba (2026-11-21, `meta:conj_remanejar:<adset_id>`, `T.regras.conjRemanejar`):**
  conjunto ativo de fundo/meio em **ABO**, ≥ 3 dias, com custo por resultado ≥ 1,5× a **média dos conjuntos
  ativos da própria campanha** em 7 dias (`FATOR_MEDIA_CAMPANHA`; gasto ÷ conversões somados, mesma métrica), ou
  que gastou isso sem converter, perde 20% do orçamento diário para o conjunto ativo da mesma campanha com menor
  custo (com conversão e abaixo da média). Desde 2026-12-23 a meta da calculadora não entra nesta regra. Fora:
  campanha com 1 conjunto ativo ou < 5 conversões na janela (`MIN_CONV_CAMPANHA`), CBO e conjunto já em
  `conj_desligar`. A decisão desta regra vence em 3 dias (`DIAS_REABRE_REMANEJAR`, em `pendente()`): a sugestão
  volta se o conjunto seguir caro, menos quando uma pessoa recusou (`created_by`) ou a execução está na fila.
  Teste: `node scripts/remanejar_verba.check.mjs`. ABO/CBO e a verba diária vêm do snapshot `meta_status` (`orcamentosDoStatus` →
  parâmetro `orcamentos` de `gerarSugestoes*`, `metaStatus` em `gerarSugestoesProjeto`): o
  `useDashboardData({ status: true })` lê o orçamento do snapshot em segundo plano, pela RPC `dash_orcamentos_meta` (migration 150) (`dash.metaStatus`; ligado na home,
  em /otimizacoes e na página do cliente) e o viewer monta o mapa do `state.statusSnap` da conta. Sem
  snapshot, só campanha com ABO no nome entra (e o cartão sai sem os valores em reais). A sugestão leva
  `remanejar: { de, para, valor, pct }` no payload; fica fora de `REGRA_AUTOMATICA` (`manual`).
  **Verba entre campanhas (2026-12-24, `meta:camp_remanejar:<campaign_id>`, `T.regras.campRemanejar`, migration 190, pedido do
  Matheus):** sempre `critica`. Só Meta e só dentro da mesma conta. Compara campanhas ativas da mesma etapa do funil (remarketing à parte), mesma
  métrica e mesmo `Tipo de resultado`, com 5+ conversões somadas em 7 dias. **Cede** a que custa ≥ 1,5× a média do grupo
  (`FATOR_MEDIA_GRUPO`), ou não converteu, com gasto ≥ 2× essa média e ≥ 3 dias; **recebe** a mais barata com 5+ conversões, custo
  abaixo da média em 7 e em 3 dias e, em vendas, ROAS maior. Move 20% da **menor** das duas verbas (`PCT_REMANEJAR_CAMP`: nenhum lado
  muda mais que isso), uma troca por grupo por vez. Fora: `CONTAS_VERBA_FIXA` (Nacional Kart, Tetralite), vaga, orçamento
  vitalício ou desconhecido, conta sem dado há 3 dias. "Mesma oferta" não está nos dados: quem aprova confere. Em ABO, o snapshot
  traz na campanha a soma dos conjuntos, por isso `verbaDaCampanha` olha o tipo; `remanejar.de/para.conjuntos` = os que rodaram, e o
  agente só mexe neles. A decisão reabre 3 dias depois do último passo. O agente (`lib/otimizacoes.mjs` do Escritório) relê as verbas,
  usa o valor aprovado como teto e não move nada se o destino mudou. Teste: `node scripts/remanejar_campanha.check.mjs`.
  **Aumento de verba só em duas condições (2026-12-25, migration 191, pedido do Matheus):** vale para `meta:escalar` e Google
  `perda_orcamento`. (1) `condicao: 'pace'`: o +20% cabe na folga do orçamento do cliente e a chave antiga continua. (2) `condicao:
  'troca'`: não cabe, então a verba sai de outra campanha ou conjunto da mesma conta (`meta:trocar_verba:<dono da verba>` ou
  `google:trocar_verba:<campaign_id>`, com `remanejar`; o total não muda). Sem folga e sem de quem tirar, nada é sugerido. As duas são
  `critica`. **Folga** (`src/lib/paceVerba.js`, usado também pela Inicial): (orçamento − gasto do período) ÷ dias que faltam − média dos
  últimos 3 dias, no cartão (Meta com o imposto), dividida entre as contas pelo ritmo de cada uma e consumida pelos aumentos, do melhor
  para o pior. Os números vêm da RPC `verba_pace(p_projetos)`. **Cliente com orçamento por unidade (Nacional Kart):** vale a aba, com uma
  folga por unidade e canal (`pacePorUnidade`/`bolsaDaCampanha`): no Meta pelo nome da unidade no nome da campanha, no Google pela
  `contaGoogle`, só a parte de anúncio e com o imposto da aba. Campanha sem unidade no nome, ou com duas, não recebe aumento. `pace` no motor: `undefined` = não carregou, nenhum aumento; `null` = sem
  orçamento cadastrado, só troca. **Quem cede** (`repartirVerba`): mesma etapa e tipo de resultado, 3+ dias, gasto ≥ max(R$ 35, 2× o custo
  de quem recebe), custo ≥ 1,5× o de quem recebe (mesmo dentro da meta) ou zero conversão, ROAS menor em vendas, e fica com pelo menos
  R$ 6 por dia. O valor é 20% da menor das duas verbas. Fora: `CONTAS_VERBA_FIXA`, vaga, institucional e orçamento compartilhado no Google.
  Aprovar grava os números que a pessoa viu (`patchAprovar(..., vista)`). O `otimizacoes_pendentes.mjs` falha sem a RPC: aplique a 191
  antes de publicar. Teste: `node scripts/verba_pace_troca.check.mjs`.
- **Resultados de Tráfego** (seção `trafego`, slug `resultados-de-trafego`; `TrafegoModule` em
  `src/components/ResultadosModule.jsx`): `ContasVinculadas` (vincular/desvincular contas de anúncio,
  `dashboard_accounts.project_id`, busca e aviso quando a conta está em outro cliente) e
  `ProjectTrafficDashboard`, iframe do mesmo `public/dash-teste/viewer.html` em modo
  `?embed=1&cliente=<conta>&canal=meta|google` (autenticado como o `/dashboard`, travado na conta). Uma pílula por
  conta/canal quando há mais de uma. Só funciona logado e com as rotas `/api` (vercel dev ou produção).
- **Resultados de Funil** (seção `resultados`, que é a chave do portal; `ResultadosModule`): B2B (semanal) e
  B2C (diário/semanal/por loja). Faixa "Funil do mês" (`FunilDoMes`: cada etapa marcada **API** = investimento e
  leads do autofill ou **Lançado** = MQL/SQL/vendas/receita), tabela por período com cabeçalho API · Lançado ·
  Calculado e o lançamento abrindo na própria linha ("Lançar vendas" em semana com API e sem venda), gráfico único
  `GraficosEvolucao` (investido e receita em barras no eixo de reais, leads em linha no eixo da direita; cores
  `.viz` em `src/index.css`, validadas para daltonismo), Plano vs Realizado e Meta × Google. Sem conta vinculada
  aparece um aviso com atalho para Tráfego.
- **Preview do Resultados sem login**: `/dev/resultados` (só em DEV) com dados fictícios
  (`src/dev/mockResultados.js`): alterna Tráfego/Funil, B2B/B2C e claro/escuro. O tráfego vem de
  `public/dash-teste/mock/*.csv`, gerados por `scripts/gerar_mock_dash.mjs` no `predev` (gitignored; datas até
  ontem); o viewer lê esses arquivos com `?mock=1` (ignora a sessão). Edições e vínculos ficam em memória.
- **Tema visual**: o do app. Dois utilitários nasceram aqui: `.fx-hero` (faixa azul do cartão do cliente) e
  `.fx-soft` (fundo azul suave com ícone). As variáveis `--fx-*` deles ficam no `:root` e no `.dark`: cor nova se
  declara nos dois, não na regra.
- **Preview sem login**: `/dev/hub` (só em DEV) renderiza `ClientProfile` com projeto
  fictício, `AppContext` falso e fixture `src/dev/fixtures/hub_meta.json` (gitignored;
  gerar com `json_agg(data)` de `dash_insights` de uma conta). `useProjetoHub` e o dash
  leem `window.__DEV_HUB` quando existe.
- **Criar tarefa** (no VertaTask) (aba Fazer das Sugestões) abre `NovaTarefaClickUpModal`, que reaproveita `usePlanejador` (mesmo fluxo
  do /atividades: lista "Geral" da pasta, responsável sugerido pelo squad, data pela carga
  real, `criar` no VertaTask) pré-preenchido com título, briefing em markdown, tipo, horas e
  prioridade da sugestão. Exige pasta do cliente no VertaTask (`pl.semPasta` quando não há lista).
- Testar o motor com Node: copiar `playbookSugestoes.js` e `dashboardData.js` como `.mjs`
  no scratchpad e alimentar com `json_agg(data)` de `dash_insights` de uma conta.

### Orçamento por unidade (Planejamento do cliente, 2026-12-09, migration 164)

Planejamento mensal de conta com várias unidades, copiado da planilha "Projeção de Orçamento" da Nacional Kart
(pedido do Matheus): mídia por unidade com imposto, disparo e atendimento, histórico de quem alterou e quanto de
boleto / Pix gerar em cada conta de anúncio no mês.

- **Onde aparece:** seção Planejamento (`campaign`, slug `campanhas`) do cliente. `src/components/PlanejamentoSecao.jsx`
  confere `temOrcamentoUnidades(project.id)`: sem linha em `orcamento_unidades` a seção é o `CampaignPlanner` de sempre;
  com linha, ganha as abas "Orçamento por unidade" (padrão) e "Campanhas e funil" (`localStorage['rl_planejamento_aba']`).
  **Hoje só a Nacional Kart tem linha** e não há botão para ligar em outro cliente: para ligar, insira o primeiro mês
  na tabela (o JSON de `src/dev/orcamentoUnidadesPlanilha.js` serve de modelo).
- **Dados:** `orcamento_unidades` (PK `project_id` + `mes` 'YYYY-MM', `dados` jsonb, `atualizado_por`,
  `atualizado_por_nome`) e `orcamento_unidades_historico` (`antes`, `depois`, `alterado_por`, `alterado_por_nome`).
  RLS como a de `campaign_plans` (admin por `app_metadata.role`, membro pelo squad do projeto); o histórico é só leitura
  para a tela. Formato de `dados`: `{ versao, custoWhatsapp, custoToken, contaMeta, unidades: [{ id, nome, meta,
  metaImposto, metaCpl, google, googleImposto, googleCpl, contaGoogle, disparoQtd, disparoUnit, atendimentoQtd }] }`
  (`disparoQtd`/`atendimentoQtd` nulos = automático: leads do Meta + do Google).
- **Histórico é do banco, não da tela:** o gatilho `orcamento_unidades_carimbo` grava quem alterou a partir de
  `auth.uid()` + `profiles.name` (o nome mandado pelo navegador é ignorado) e o `orcamento_unidades_registrar` escreve
  o histórico. Edições seguidas da mesma pessoa em até 10 minutos viram uma entrada só (o `antes` da primeira, o
  `depois` da última; se o valor volta ao `antes`, a entrada some). Usa `clock_timestamp()`: com `now()` duas gravações
  na mesma transação empatavam. Escrita com a chave de serviço entra como o nome passado ou "Sistema".
- **Contas (cópia literal da planilha, `src/lib/orcamentoUnidades.js`, puro, roda no Node):** imposto = valor × %;
  plataforma = valor − imposto; leads = plataforma ÷ CPL; disparo = qtd × valor unitário; atendimentos = qtd × custo
  WhatsApp + qtd × custo do token; total = Meta + Google + disparo + atendimentos; tráfego mensal = Meta + Google;
  semanal = mensal ÷ 4. **O imposto aqui é valor × %, por unidade e por canal** (na planilha: Meta 13,5% em Goiânia e
  13% nas outras, Google 13%), diferente do Planejamento de Campanhas, que usa cartão ÷ 1,135; as duas telas não se
  falam. A coluna "Total do grupo" é a soma real das unidades (CPL e % ponderados); a da planilha refazia a conta com
  13% sobre o total e contava disparo de unidade zerada, por isso 4 linhas dela não batem com a planilha.
- **Boleto / Pix do mês (`boletosDoMes`):** Meta = uma linha só, a soma de todas as unidades (conta única, nome em
  `contaMeta`); Google = uma linha por `contaGoogle` (unidades com o mesmo nome de conta somam). Disparo, conversa e
  token ficam em "Fora dos boletos".
- **Tela** (`src/components/OrcamentoUnidades/`): `OrcamentoUnidades` (cabeçalho, navegador de mês, resumo, parâmetros),
  `TabelaUnidades` (uma coluna por unidade, primeira coluna e total do grupo presos), `BoletosDoMes`,
  `HistoricoOrcamento` (restaurar uma versão = gravar o `depois` dela, o que gera entrada nova), `campos`. Dados em
  `src/hooks/useOrcamentoUnidades.js`: salva sozinho 1,2 s depois da última tecla, uma gravação por vez, e descarrega
  ao trocar de mês, esconder a aba ou sair. **Mês sem plano** mostra a cópia do mês salvo mais próximo (`mesBase`) e só
  grava na primeira edição ou em "Salvar como está".
- **Exportar PDF (2026-12-30):** botão ao lado do mês, `src/lib/orcamentoUnidadesPDF.js`. A4 deitado: resumo e planilha
  do mês (mais de 7 unidades continua em outra página), detalhe de cada unidade (duas por página) e quanto gerar em cada
  conta. Sai o que está na tela, inclusive edição ainda não salva. As linhas da planilha são a constante `LINHAS` de
  `src/lib/orcamentoUnidades.js`, a mesma da `TabelaUnidades`: linha nova entra nas duas.
- **Conferir:** `node scripts/testar_orcamento_unidades.mjs` (as 5 unidades, o grupo, os boletos e o texto do histórico
  contra a planilha). Sem login: `/dev/orcamento-unidades` (só em DEV, dados em memória com a planilha).
- **Não ligado ainda:** o total do mês não conversa com o orçamento do Planejamento de Campanhas nem com a Calculadora
  de ROI (`orcamentoSync.js`), e o pace da Inicial continua lendo os dois antigos. As sugestões de aumento de verba da Central leem
  esta aba desde 25/12/2026 (ver "Aumento de verba só em duas condições").

### Contratação (`/contratacao`): entrevista pontuada + banco de talentos (2026-11-12)

Só admin (rotas com `RequireAdmin`, item "Contratação" na seção Time da sidebar e RLS por
`app_metadata.role = 'admin'`), porque guarda dados pessoais de candidatos.

- **Cargos e régua:** `src/lib/contratacao.js` (`CARGOS`). Hoje só Gestor de Tráfego, montado a
  partir do playbook do cargo (salário, carteira e clientes por nível). Cada pergunta tem peso
  (1 a 3) e régua de 0 a 3 (não demonstrou / Júnior / Pleno / Sênior). `calcularResultado`
  devolve pontuação 0-100 (média ponderada; pergunta sem nota fica fora), nível, médias e selos
  por competência e "o que faltou". Nível = pontuação mínima (Jr 25, Pl 55, Sr 75) **e portões**:
  Pleno exige nota ≥ 2 em multicanal e jornada; Sênior exige nota 3 em 2 de CRM / planejamento
  ROI / teste A/B. Novo cargo = nova entrada em `CARGOS`.
- **Telas** (`src/components/Contratacao/`, despachadas por `src/pages/Contratacao.jsx`): cargos
  em quadrados → hub do cargo → `nova` (candidato + currículo) → `entrevista/:id` (Aquecimento,
  Atividades, Transcrição e IA, Resultado, com placar fixo, selos e "+N" ao pontuar; grava sozinho
  com debounce) → `talentos` (filtros, chave "Já empregado?") → `candidato/:id` (perfil e histórico).
- **IA:** `ResumoIA.jsx` manda transcrição + notas + régua para `/api/anthropic`
  (`MODELO_RESUMO = claude-opus-5-5`). A resposta é markdown + bloco ```json com as notas
  sugeridas e o nível (`separarResumo`); vai para `resumo_ia` / `sugestao_ia`. As notas da IA
  podem preencher as perguntas sem nota ou substituir todas.
- **Banco (migration 133):** `contratacao_candidatos` (status, `empregado` + `empregado_onde` +
  `empregado_atualizado_em`, currículo) e `contratacao_entrevistas` (`respostas`, `contexto`,
  `pontuacao`, `nivel`, `detalhe`, `transcricao`, `resumo_ia`, `sugestao_ia`, `finalizada`).
  Currículo no bucket privado `contratacao` (`<candidato_id>/<arquivo>`, URL assinada).
- **Inscritos (migration 134, 2026-11-12):** status `inscrito` = veio do formulário da vaga e ainda não
  foi entrevistado; vira `entrevistado` ao abrir a primeira entrevista (perfil ou "Nova entrevista" com
  candidato existente). As respostas da inscrição ficam em `formulario` jsonb (`respostas` = última,
  `inscricoes[]` = todas com data, lead e plataforma; campos em `CAMPOS_FORMULARIO`), mostradas no quadro
  "Formulário de inscrição" do perfil e no filtro/coluna "Presencial" do banco de talentos. Os 101 da
  campanha Vaga_Gesto_Forms (Meta, anúncio VAGA_GESTOR_IMG_29.07) entraram assim.
- **Formulário da vaga + triagem (migration 135, 2026-11-12):** página pública `/vaga/:cargo`
  (`VagaPublica.jsx`, sem login) é a 1ª etapa do processo. Perguntas, pontos, eliminatórias e cortes
  (Avança ≥ 60, Talvez 35 a 59, Não avança < 35) em `src/lib/triagemVaga.js` (`TRIAGENS`, um por cargo),
  lido também por `api/vaga-publica.js` (edge, chave de serviço), que valida, recalcula e grava em
  `contratacao_candidatos.triagem` (jsonb; resposta repetida guarda as anteriores em `anteriores`). Quem é o
  candidato: `?ref=<id>` do link → mesmo e-mail ou mesmos 8 últimos dígitos do celular no cargo → candidato
  novo `inscrito`. O time vê a triagem no perfil (quadro com respostas, pontos por pergunta, eliminatórias
  e alertas), na coluna/filtro "Triagem" e na ordem "Melhor triagem" do banco. **Número no perfil** abre o
  WhatsApp com `MENSAGEM_CONVITE` ({nome} = primeiro nome, {vaga}, {link} com `?ref`); depois de responder,
  abre sem texto. O hub do cargo tem o link aberto (sem `ref`) para anúncio e bio. Limite: 40 respostas/h
  por cargo, campo escondido `site` contra robô.

### Testes A/B das landing pages (`/testes-ab`, 2026-11-25, migration 141)

Substitui o teste A/B do Greatpages para as LPs do Lovable (ou qualquer página). O teste mora na Área do
Cliente, não na LP: a página recebe uma vez o kit `public/ab.js` e daí em diante variação, exibição (%),
pausa e vencedor são decididos na tela.

- **Tabelas:** `ab_experimentos` (`slug` público que vai no script, `project_id`, `url`, `tipo` texto |
  pagina, `status` rascunho | rodando | pausado | encerrado, `conversao` todas | lead | clique,
  `vencedor_id`), `ab_variantes` (`original`, `peso` 0 a 100, `conteudo` jsonb `{ slot: texto }` ou `url`,
  `arquivada`) e `ab_eventos` (impressao | conversao, `visitante` anônimo, `origem` lead | clique,
  `registro_id` do lead em `bancos_dados_registros`, UTMs, dispositivo). Uma conversão por visitante por
  teste (índice único parcial). View `ab_resumo_variantes` (security_invoker): impressões = carregamentos,
  visitas = visitantes únicos, conversões. RLS: o time gerencia testes/variantes e só lê eventos; eventos
  entram só pela API com a chave de serviço. **Duas FKs ligam as tabelas** (variantes e vencedor): o embed
  do PostgREST precisa de `ab_variantes!ab_variantes_experimento_id_fkey(...)`, senão dá erro de ambiguidade.
- **API pública `api/ab.js` (edge):** `GET ?e=<slug>` devolve status, tipo, conversão, vencedor e variantes
  (CDN 30 s, então mudar peso ou pausar chega às LPs em ~1 min); `POST` grava impressão/conversão (aceita
  `text/plain` do `sendBeacon`, ignora bot e teste que não está rodando). Helpers em `api/_ab.js`.
- **Lead-capture:** o kit põe `_ab: [{ e, v, vis, d, u }]` no corpo do POST para `/api/lead-capture`
  (intercepta o `fetch`; em `<form>` nativo, campo escondido). O lead-capture tira `_ab` do payload e grava a
  conversão com o `registro_id`, o que permite MQL por variante depois. Se a conversão já existia (evento
  Lead do GTM ou clique antes), liga o registro nela.
- **Kit `public/ab.js`:** `<script src="<área>/ab.js" data-e="<slug>" async></script>` no `<head>`. Sorteia
  pelo peso, guarda a variante no `localStorage` (`vab_<slug>`, visitante em `vab_vid`), troca o texto de
  `[data-ab="headline"]` etc. (aceita `**negrito**` e quebra de linha; `MutationObserver` reaplica quando o
  React desenha depois) e esconde esses elementos até 800 ms para não piscar. Tipo página: manda para a URL
  da variante com os parâmetros e `?vab=<variante>.<visitante>`. Conversões: lead-capture, evento
  `Lead`/`generate_lead` no dataLayer e clique em link de WhatsApp ou `[data-ab-convert]`. Empurra
  `ab_exposicao` no dataLayer. `?ab_variante=<id>` mostra uma variante sem contar (botão "Ver na página").
  Pausado = Original sem contar; encerrado com vencedor = vencedor sem contar.
- **Tela `src/pages/TestesAB.jsx`** (dados em `src/lib/testesAB.js`): lista com filtro de status/cliente e
  detalhe no formato do Greatpages (experimento, relevância estatística, variações com taxa, visitas,
  impressões, conversões lead/clique, **chance de vencer** bayesiana por amostragem Beta contra o Original,
  lift e exibição editável que precisa somar 100%), instalação com o script para copiar. Mínimo para ler:
  100 visitas e 10 conversões em cada variante com tráfego; vencedor = 95%+. Declarar vencedora põe 100%
  nela e encerra. Variação nova nasce com 0%.
- **Período da análise (migration 163, 09/12/2026, pedido do Matheus):** seletor ao lado de "Variações" no detalhe
  (Todo o período, Hoje, Ontem, 7/14/30 dias, Personalizado com De/até), na URL (`?periodo=7d` ou
  `?periodo=custom&de=yyyy-mm-dd&ate=yyyy-mm-dd`). "Todo o período" lê a view; o resto chama a RPC
  `ab_resumo_periodo(p_experimento, p_de, p_ate)` (security invoker, mesmas colunas da view, dias de São Paulo, os
  dois inclusive; data nula = sem limite). Taxa, chance de vencer, relevância e veredito são recalculados só com o
  período. Visitas = visitantes únicos dentro do período, então somar dias não fecha com o total. Regras puras em
  `intervaloAB`/`carregarResumo` (`src/lib/testesAB.js`). Conferido em 09/12 no teste da captura de médicos: RPC sem
  datas = view; hoje + até ontem = total.
- Sem login: `/dev/testes-ab` (só em DEV, banco em memória via `AmbienteAB`; a RPC do período devolve uma fatia
  fictícia do total, proporcional aos dias). Testado em 25/11/2026 no
  `vercel dev` com um teste e um banco de leads de teste (apagados): troca de texto com hero desenhado
  depois, impressão com UTM, lead ligado ao registro sem `_ab` no payload, clique do mesmo visitante sem
  contar em dobro, vencedor exibido sem contar.
- **URL por variação (migration 143, 25/11/2026):** pedido do Matheus para saber no banco e no CRM de qual
  variação o lead veio (o formulário manda `window.location.href`). `ab_variantes.codigo` (único por teste,
  `^[a-z0-9][a-z0-9-]{0,39}$`; trigger põe `original` no Original e a próxima letra livre, b, c, d..., nas
  outras). Com o teste rodando, o kit põe `?variacao=<codigo>` na barra de endereço com `replaceState`
  (sem recarregar, guarda o `history.state` do roteador; repõe em popstate/hashchange e por 5 s) e quem
  abre o link com `?variacao=<codigo>` cai direto naquela variante (ordem: `vab` do teste de página, link,
  sorteio guardado, sorteio novo). Nome do parâmetro trocável com `data-param`. Prévia e encerrado não
  marcam a URL. Tela: "Link ?variacao=b" copiável em cada variação e campo "Código na URL" no editor.
  Testado na /captura-medicos local (TanStack Router mantém o parâmetro): banco e n8n receberam
  `...?utm_source=meta&variacao=b`.
