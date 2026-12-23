# Checklist da tradução (português → inglês)

Começou em 09/11/2026. Última atualização: 13/11/2026 (ondas 0 a 4 completas). Como o i18n funciona está no `CLAUDE.md`, seção "Idioma".

## Como usar

- Cada linha é um arquivo com texto de interface. O `~N` é uma **estimativa** de quantos textos em português ainda
  restam nele, contada por `node scripts/i18n_inventario.mjs` (pega texto entre tags e strings com cara de frase,
  então tem algum ruído).
- Ao traduzir um arquivo: troque os textos por `t('…')`, crie as chaves no namespace da tela
  (`src/i18n/locales/pt/<ns>.js` e `src/i18n/locales/en/<ns>.js`, mesmas chaves nos dois; reaproveite `comum`), confira com `node scripts/i18n_inventario.mjs --arquivo <arquivo>` (deve sobrar só o que não é interface) e
  marque `[x]` aqui, no mesmo commit.
- Datas e números: troque o `'pt-BR'` cravado pelo `locale` do `useI18n()`. Moeda continua em reais.
- Uma onda só fecha depois de abrir as telas dela em inglês e procurar o que sobrou em português.
- Nunca traduza valor gravado ou comparado (option value, id, texto salvo no banco): só o rótulo exibido. Os
  helpers `rotulo*` de `src/lib/constants.js` traduzem os valores das constantes de domínio.
- Fora do escopo: rotas `/dev/*` e o texto dos prompts (o prompt fica em português; a resposta segue o idioma,
  ver "Decisões").
- As regras que os tradutores seguiram nas ondas 0 e 1 estão em "Regras para traduzir", no fim deste arquivo:
  vale reaproveitar nas próximas ondas.

## Resumo

| Onda | O quê | Arquivos | Situação | Textos restantes (~) |
|---|---|---:|---|---:|
| 0 | Base, shell e UI compartilhada | 19 | ✅ 09/11/2026 | 0 |
| 1 | Telas internas fora do cliente e do VertaTask | 44 | ✅ 09/11/2026 (Precificação interna em 13/11) | 0 |
| 2 | VertaTask (tarefas, atividades; o Chat saiu) | 70 | ✅ 09/11/2026 | 0 |
| 3 | Página do cliente e módulos | 132 | ✅ 11/11/2026 (PDFs de `exportPDF.js` na onda 6) | 0 |
| 4 | Páginas públicas (portal, formulários, aprovações) | 33 | ✅ 13/11/2026 | 0 |
| 5 | Dashboard de Tráfego | 6 | ✅ 26/11/2026 | 0 |
| 6 | PDFs, mensagens das funções `/api/*`, helpers | 75 | ✅ 26/11/2026 | 0 |
| 7 | Telas que entraram depois de 13/11 (Portal novo, Contratação…) | 19 | | ~240 |

A preferência de idioma fica no perfil (`profiles.idioma`, migration 130) e vale para as ondas 0 a 3 e 5; as
páginas públicas não têm login e seguem a regra da 4.0.

## Decisões (09/11/2026)

- [x] **Idioma das páginas públicas** (4.0): `?lang=` no link → escolha salva no navegador → idioma do navegador →
      português, com seletor PT | EN na própria página.
- [x] **Mensagens das funções `/api/*`** (6.2): a tela manda o idioma e a função responde traduzida. Já pronto na
      base: `apiFetch` e `streamClaude` mandam `X-Idioma`; em `api/_http.js`, `idiomaDe(req)` e
      `msg(req, { pt, en })`. Falta usar em cada função (6.2) e nas páginas públicas, que não passam pelo `apiFetch`.
- [x] **Texto gerado pela IA** segue o idioma de quem gera: `instrucaoDeIdioma()` de `src/lib/claude.js`,
      concatenado ao `system`. **Não é automático**: muitas telas leem a saída por regex em rótulos em português
      (`# DOR`, `**GANCHO:**`, `## ROTEIRO`…), e ligar sem adaptar a leitura quebra a tela. Cada módulo liga quando a
      leitura aceitar os dois idiomas. Ligado em: Roteiros Express (interno, com `{ rotulos: true }`: os rótulos do formato também saem em inglês) e wireframes do Banco de LP/LP (rótulos e chaves do JSON ficam como estão). Testado em 09/11/2026: o Roteiros gerou os 2 cards em inglês, com HOOK/MESSAGE/POST CAPTION.
      O refino de um texto existente (`refinarMarkdown`) mantém o idioma do texto.
- [x] **Conteúdo editorial** (ADS Roadmap, playbook): traduzido junto. Para as próximas ondas (perguntas do
      Kickoff, webinar), seguir o mesmo.
- [x] **`src/components/DashboardTrafego/*`**: apagado.



## Onda 0 — Base

### 0.1 Base

- [x] `src/i18n/index.js`
- [x] `src/i18n/pt.js`
- [x] `src/i18n/en.js`

### 0.2 Shell e globais

- [x] `src/components/AppSidebar.jsx`
- [x] `src/pages/Login.jsx`
- [x] `src/components/UI/RouteFallback.jsx`
- [x] `src/components/NotificacoesModal.jsx` (dicionário `notificacoes`; substituiu o `NotificationCenter`, removido em 04/12/2026)
- [x] `src/components/OtimizacoesBridge.jsx`
- [x] `src/context/AppContext.jsx`

### 0.3 UI compartilhada

- [x] `src/components/UI/AnexoPreview.jsx`
- [x] `src/components/UI/ObservacoesCampo.jsx`
- [x] `src/components/UI/PercentInput.jsx`
- [x] `src/components/UI/ResizeHandle.jsx`
- [x] `src/components/Editor/FloatingToolbarPlugin.jsx`
- [x] `src/components/Editor/MarkdownEditor.jsx`
- [x] `src/components/Editor/TextoEditavelIA.jsx`
- [x] `src/components/VideoGuide.jsx`
- [x] `src/components/RatingSelector.jsx`
- [x] `src/components/Criativos/MarkdownBlock.jsx`
- [x] `src/components/Editor/MarkdownView.jsx`
- [x] `src/components/Editor/ImagemNoTexto.jsx`
- [x] `src/pages/AbrirImagem.jsx`
- [x] `src/components/Editor/LexicalMarkdownEditor.jsx`
- [x] header `X-Idioma` e `instrucaoDeIdioma()` em `src/lib/api.js` e `src/lib/claude.js` (6.3)
- [x] `api/_http.js` (`idiomaDe`, `msg`)

## Onda 1 — Telas internas

### 1.1 Home `/` (lista de clientes e crescimento)

- [x] `src/pages/Dashboard.jsx`
- [x] `src/components/Dashboard/Crescimento.jsx`
- [x] `src/components/Dashboard/OtimizacoesBanner.jsx`
- [x] `src/lib/dashboardCounts.js`
- [x] `src/lib/growth.js`
- [x] `src/lib/constants.js`
- [x] `src/lib/utils.js`

### 1.2 Otimizações `/otimizacoes`

> `playbookSugestoes.js` é copiado para o viewer do Dashboard (`scripts/sync-playbook-vendor.mjs`): traduzir só na origem.
> Os textos ficam em `src/lib/playbookTextos.js` (sem imports, copiado junto), e o idioma vem de
> `localStorage.rl_lang`. `chave`, `tipo` e `prioridade` continuam em português (são gravados). Decisão antiga mostra
> o texto salvo no `payload` (português).

- [x] `src/pages/Otimizacoes.jsx`
- [x] `src/components/Otimizacoes/` (`Central`, `Lista`, `Detalhe`, `EmMassa`, `Historico`, `Comentarios`, `Ajuda`, `OpcoesTopo`, `comum.js`)
- [x] `src/lib/playbookSugestoes.js`
- [x] `src/lib/otimizacoesLeigo.js`
- [x] `src/lib/aceitarSugestao.js`
- [x] `src/hooks/useSugestoesGlobais.js`
- [x] `src/lib/playbookTextos.js` (novo)

### 1.3 Gestão de usuários `/usuarios`

- [x] `src/pages/UserManagement.jsx`

### 1.4 Novo cliente `/cliente/novo`

- [x] `src/pages/NewOnboarding.jsx`

### 1.5 Ferramentas e biblioteca

> `roteirosExpress.js` (perguntas e mensagens de erro) só aparece em português na página pública
> `/roteiros/:token`: fica para a onda 4.4. A tela interna traduz as perguntas no componente.
> `site-plataforma/index.html` tem um mini-i18n próprio (`data-i18n`, dicionário no `<script>`, lê `rl_lang`):
> se o HTML for regerado fora do app, refaça a marcação.
> ADS Roadmap: o conteúdo em inglês fica em `src/lib/adsRoadmap.en.js`, na mesma estrutura do `.js` (mudou um, mude o
> outro). Faixa de verba que só existe na página do ClickUp aparece com a tabela em português.
> O PDF da Calculadora de ROI (`exportPDF.js`) ainda é português: onda 6.1.

- [x] `src/pages/Atividades15min.jsx`
- [x] `src/pages/RoteirosExpress.jsx`
- [x] `src/lib/roteirosExpress.js`
- [x] `src/pages/FunilCanvas.jsx`
- [x] `src/pages/CalculadoraROI.jsx`
- [x] `src/components/ROICalculator.jsx`
- [x] `src/pages/SitePlataforma.jsx`
- [x] `src/pages/FerramentaPrecificacao.jsx`
- [x] `public/ferramentas/precificacao/index.html`
- [x] `public/ferramentas/site-plataforma/index.html`
- [x] `src/pages/BancoDeAnuncios.jsx`
- [x] `src/pages/BancoDeLPs.jsx`
- [x] `src/components/WireframePreview.jsx`
- [x] `src/components/Wireframes/AplicacaoWireframe.jsx`
- [x] `src/components/Wireframes/SaasWireframe.jsx`
- [x] `src/components/Wireframes/VSLWireframe.jsx`
- [x] `src/components/Wireframes/WebinarWireframe.jsx`
- [x] `src/components/Wireframes/aplicacaoGenerate.js`
- [x] `src/components/Wireframes/aplicacaoSchema.js`
- [x] `src/components/Wireframes/index.js`
- [x] `src/components/Wireframes/saasGenerate.js`
- [x] `src/components/Wireframes/saasSchema.js`
- [x] `src/components/Wireframes/vslGenerate.js`
- [x] `src/components/Wireframes/vslSchema.js`
- [x] `src/components/Wireframes/webinarGenerate.js`
- [x] `src/components/Wireframes/webinarSchema.js`
- [x] `src/pages/AdsRoadmap.jsx`
- [x] `src/lib/adsRoadmap.js`
- [x] `src/lib/adsRoadmap.en.js` (novo)
- [x] `src/pages/SquadsReport.jsx`

## Onda 2 — VertaTask

> Valores que vêm do ClickUp (status, tipo de tarefa, dificuldade, departamento, nomes de pasta, lista e view) são
> dados: o valor não muda e a tela traduz os conhecidos por `rotuloStatus`, `rotuloPrioridade`, `rotuloTipoTarefa`,
> `rotuloDificuldade` e `rotuloDepartamento` de `src/lib/tarefas.js`. Em português eles mostram o valor como veio.
> O que vai para o ClickUp pela outbox (título padrão "Nova tarefa"…) continua em português.
> View padrão sem nome digitado mostra o rótulo traduzido; o `nome` gravado continua em pt.

### 2.1 VertaTask: moldura e tarefas

- [x] `src/pages/Tarefas.jsx`
- [x] `src/components/Tarefas/TarefasSidebar.jsx`
- [x] `src/components/Tarefas/AreaTarefas.jsx`
- [x] `src/components/Tarefas/BarraViews.jsx`
- [x] `src/components/Tarefas/BarraSelecao.jsx`
- [x] `src/components/Tarefas/ListaView.jsx`
- [x] `src/components/Tarefas/QuadroView.jsx`
- [x] `src/components/Tarefas/Calendario.jsx`
- [x] `src/components/Tarefas/Recorrencia.jsx`
- [x] `src/components/Tarefas/IndicadoresTarefas.jsx` (namespace `tarefasIndicadores`)
- [x] `src/components/Tarefas/StatusesLista.jsx` (namespace `statusesLista`)
- [x] `src/components/Tarefas/CalendarioView.jsx`
- [x] `src/components/Tarefas/GanttLista.jsx`
- [x] `src/components/Tarefas/GanttView.jsx`
- [x] `src/components/Tarefas/ColunasLista.jsx`
- [x] `src/components/Tarefas/SubtarefasTabela.jsx`
- [x] `src/components/Tarefas/PainelFiltros.jsx`
- [x] `src/components/Tarefas/PainelView.jsx`
- [x] `src/components/Tarefas/Campos.jsx`
- [x] `src/components/Tarefas/Confirmacao.jsx`
- [x] `src/components/Tarefas/TarefaPanel.jsx`
- [x] `src/components/Tarefas/TarefaExtras.jsx`
- [x] `src/components/Tarefas/SecoesTarefa.jsx`
- [x] `src/components/Tarefas/NovaTarefaPanel.jsx`
- [x] `src/components/Tarefas/EntregaPainel.jsx`
- [x] `src/components/Tarefas/ModelosMenu.jsx`
- [x] `src/lib/tarefas.js`
- [x] `src/lib/viewsTarefas.js`
- [x] `src/lib/filtrosTarefas.js`
- [x] `src/lib/cascata.js`
- [x] `src/lib/gantt.js`
- [x] `src/lib/buscaRelacao.js`
- [x] `src/hooks/useTarefas.js`
- [x] `src/hooks/useCascata.js`
- [x] `src/hooks/useBuscaRelacao.js`
- [x] `src/hooks/useBloqueios.js`

### 2.2 VertaTask: Intake, Templates, Analytics, Sincronização

- [x] `src/components/Tarefas/IntakeView.jsx`
- [x] `src/components/Tarefas/TemplateEditor.jsx`
- [x] `src/components/Tarefas/TemplatesView.jsx`
- [x] `src/components/Tarefas/AplicarTemplateView.jsx`
- [x] `src/components/Tarefas/AnalyticsView.jsx`
- [x] `src/lib/vertatask.js`
- [x] `src/lib/templates.js`
- [x] `src/lib/rascunhoTemplate.js`
- [x] `src/hooks/useVertaTask.js`

### 2.3 VertaTask: Atividades (capacidade do time)

- [x] `src/components/Atividades/AtividadePanel.jsx`
- [x] `src/components/Atividades/AtividadesModulo.jsx`
- [x] `src/components/Atividades/CargaDiaria.jsx`
- [x] `src/components/Atividades/ConfigModal.jsx`
- [x] `src/components/Atividades/IssueList.jsx`
- [x] `src/components/Atividades/KpiStrip.jsx`
- [x] `src/components/Atividades/NovaAtividadePanel.jsx`
- [x] `src/components/Atividades/PersonPanel.jsx`
- [x] `src/components/Atividades/PlannerFloat.jsx`
- [x] `src/components/Atividades/RelatorioConcluidas.jsx`
- [x] `src/components/Atividades/TeamHeatLine.jsx`
- [x] `src/components/Atividades/TeamTable.jsx`
- [x] `src/lib/atividadesCarga.js`
- [x] `src/lib/atividadesConcluidas.js`
- [x] `src/hooks/usePlanejador.js`
- [x] `src/hooks/useCargaTime.js`
- [x] `src/hooks/useConcluidas.js`

### 2.5 VertaTask: Chat — removido

> O Chat saiu do VertaTask em 04/12/2026 (componentes, `useChat`, `api/chat-sync.js` e scripts apagados).
> O que sobrou e é usado pelas menções dos comentários foi para `src/lib/pessoas.js` e
> `src/components/UI/PessoaAvatar.jsx` (sem texto em português).

- [x] `src/lib/pessoas.js`
- [x] `src/components/UI/PessoaAvatar.jsx`

## Onda 3 — Página do cliente

> **11/11/2026: onda completa.** Os módulos restantes (Cadastro, Oferta, Estratégia, Promessa, Planejamentos,
> Precificação, Mecanismo, Matriz, Proposta, Webinar, Jornada, NPS, Atas, Resultados, Clarity, CRM, Banco de Dados,
> Campanhas, Meta Lab, Google Ads, Central de anúncios, Criativos, Central de LPs e Landing Page) foram traduzidos e
> abertos em inglês no `/dev/hub`. Pontos de atenção:
> - **IA:** Oferta, Promessa e Google Ads geram no idioma de quem usa mantendo os rótulos que a tela lê (`GOM #`,
>   `**Headline:**`, `CAMPANHA:`; o `ResultCard` aceita também os rótulos em inglês). Mecanismo (pitch e posicionamento)
>   com `{ rotulos: true }`. **Criativos com IA continuam gerando em português** (copy lida por regex e enviada ao
>   cliente). LP: só o fallback de 6 dobras.
> - **Ficam em pt por serem gravados:** nomes de etapa padrão do CRM, campos do Banco de Dados, opções de checkbox do
>   Webinar e de NPS (com rótulo traduzido na tela), `MEIO_OPTS` da Oferta, concorrência `Baixo/Médio/Alto` do Google
>   Ads, nomes de leva e de geração dos Criativos, notificações de ata nova.
> - **Nascem no idioma de quem cria (editáveis):** frases-modelo e nomes de exemplo da Oferta, roteiro padrão da
>   Proposta, nomes padrão de grupo, conta, leva e copy de LP.
> - `src/lib/portalModules.js` ficou em pt (a API importa); os rótulos vêm de `compartilhamento.modulos.<id>`. **Módulo
>   novo no portal precisa dessa chave.**
> - Os formulários de valor em reais continuam aceitando vírgula decimal (`parseMoney`), também em inglês.

> **09/11/2026: feito só o que o dono pediu primeiro**: Kickoff, Produto/Serviço, Personas e Cenários de ROI (mais a
> Calculadora de ROI da onda 1), com os PDFs deles em `exportPDF.js` (`exportROIPDF`, `exportMetasSemanaisPDF`,
> `exportPersonasPDF`, `exportProdutoServicoPDF`). A moldura do cliente (cartão, menu, hub) e os outros módulos ficam
> para depois. Depois, no mesmo dia, entrou a moldura inteira (3.1: coluna esquerda, menu, hub, Modo Apresentação).
> Os módulos que o menu abre e ainda não foram traduzidos (Cadastro, Oferta, Resultados…) continuam em português.
> Uma rodada anterior desta onda foi interrompida e revertida; o trabalho parcial não foi aproveitado.
> - As perguntas de `KickoffQuestions.js`, Produto e Persona viraram getters que chamam `t()` na leitura (o portal e
>   a Central também recebem traduzido). O que é **gravado** (`stageLabel`, `nextSteps`, `verdictLabel`) e os
>   **prompts** usam o texto em pt: por isso `KickoffQuestions.js`, `ProdutoServicoModule.jsx` e `PersonaCreator.jsx`
>   importam o dicionário pt direto (`locales/pt/…`), exceção à regra.
> - IA: análise do Kickoff e briefing do Produto seguem o idioma (`{ rotulos: true }`). **Personas continuam gerando
>   em português**: o `generatedProfile` é lido por regex (`PRINCIPAIS DORES`, `- Dor:`, `- Nome:`) em
>   `CriativosModule.parseDores` e em `api/criativos-public.js`; ligar exige adaptar os dois.
> - A pontuação de respostas livres do Kickoff usa regex em português: resposta digitada em inglês pontua menos.

### 3.1 Página do cliente: moldura e hub

> A seção Dados saiu do `ClientProfile.jsx` em 17/12/2026 e foi para `src/components/DadosCliente/` (namespace `dadosCliente`; os rótulos do formulário seguem em `cliente.dados`).

- [x] `src/pages/ProjectDetail.jsx`
- [x] `src/pages/ClientProfile.jsx`
- [x] `src/components/ProjetoHub/HubCentro.jsx`
- [x] `src/components/ProjetoHub/HubInformacoes.jsx`
- [x] `src/components/ProjetoHub/MenuCliente.jsx`
- [x] `src/components/ProjetoHub/ModulosMenu.jsx`
- [x] `src/components/ProjetoHub/ResumoCliente.jsx`
- [x] `src/components/DadosCliente/DadosCliente.jsx`
- [x] `src/components/DadosCliente/EscopoContratado.jsx`
- [x] `src/components/DadosCliente/EditarDados.jsx`
- [x] `src/components/ProjetoHub/NovaTarefaClickUpModal.jsx`
- [x] `src/components/ProjetoHub/RegistroModal.jsx`
- [x] `src/components/ProjetoHub/ResumoHub.jsx`
- [x] `src/components/Tarefas/TarefasDoCliente.jsx`
- [x] `src/components/ModoApresentacao/ModoApresentacao.jsx`
- [x] `src/components/ModoApresentacao/Telas.jsx` (novo, 23/12/2026: as telas Otimizações e Tarefas, usadas também pelo portal; namespace `apresentacao`)
- [x] `src/components/Debriefing/PendingAdsBanner.jsx`
- [x] `src/lib/clientSections.js`
- [x] `src/lib/resumoProjeto.js`
- [x] `src/hooks/useProjetoHub.js`
- [x] `src/hooks/useApresentacaoTarefas.js`

### 3.2 Cliente › Cadastro

- [x] `src/components/BancoMidiaModule.jsx`
- [x] `src/components/LinksModule.jsx`
- [x] `src/components/SoftwaresConectados.jsx`
- [x] `src/components/UI/CartaoSoftware.jsx`
- [x] `src/components/GrupoChat.jsx`
- [x] `src/components/AnexosModule.jsx`
- [x] `src/components/CompartilhamentoModule.jsx`
- [x] `src/lib/portalModules.js`

### 3.3 Cliente › Estratégia

- [x] `src/components/Kickoff/KickoffAIAnalysisPanel.jsx`
- [x] `src/components/Kickoff/KickoffAnswersModal.jsx`
- [x] `src/components/Kickoff/KickoffFunnelRecommendations.js`
- [x] `src/components/Kickoff/KickoffFunnelRecommendationsPanel.jsx`
- [x] `src/components/Kickoff/KickoffModule.jsx`
- [x] `src/components/Kickoff/KickoffOfertaMatadora.js`
- [x] `src/components/Kickoff/KickoffOfertaMatadoraPanel.jsx`
- [x] `src/components/Kickoff/KickoffPillarBars.jsx`
- [x] `src/components/Kickoff/KickoffQuestionForm.jsx`
- [x] `src/components/Kickoff/KickoffQuestions.js`
- [x] `src/components/Kickoff/KickoffRadar.jsx`
- [x] `src/components/Kickoff/KickoffResultView.jsx`
- [x] `src/components/Kickoff/kickoffViewHelpers.js`
- [x] `src/lib/kickoffPDF.js`
- [x] `src/components/ProdutoServicoModule.jsx`
- [x] `src/pages/PersonaCreator.jsx`
- [x] `src/components/Fichas/FichasModulo.jsx`, `Respostas.jsx` e `Leitura.jsx` (namespace `fichas`, comum às duas telas acima)
- [x] `src/pages/OfertaMatadora.jsx`
- [x] `src/components/OfertaWizard/OfertaWizardShell.jsx`
- [x] `src/components/OfertaWizard/StepComponents.jsx`
- [x] `src/components/OfertaWizard/ofertaShared.js`
- [x] `src/components/EstrategiaV2Module.jsx`
- [x] `src/components/FerramentasModule.jsx`
- [x] `src/components/PromessaModule.jsx`
- [x] `src/components/PlanejamentoMarketingModule.jsx`
- [x] `src/components/Precificacao/PrecificacaoCard.jsx`
- [x] `src/components/Precificacao/PrecificacaoItemModal.jsx`
- [x] `src/components/Precificacao/PrecificacaoModule.jsx`
- [x] `src/components/Precificacao/PrecificacaoProdutoForm.jsx`
- [x] `src/components/Precificacao/PrecificacaoSaasForm.jsx`
- [x] `src/components/Precificacao/PrecificacaoServicoForm.jsx`
- [x] `src/components/Precificacao/precificacaoMath.js`
- [x] `src/components/MecanismoUnico/Fields.jsx`
- [x] `src/components/MecanismoUnico/MecanismoUnicoModule.jsx`
- [x] `src/components/MecanismoUnico/MecanismoWizardShell.jsx`
- [x] `src/components/MecanismoUnico/WizardSteps.jsx`
- [x] `src/components/MecanismoUnico/mecanismoShared.js`
- [x] `src/components/MecanismoUnico/mecanismoUnicoData.js`
- [x] `src/lib/mecanismoUnicoPDF.js`
- [x] `src/components/MatrizObjecao/MatrizObjecaoModule.jsx`
- [x] `src/components/Webinar/WebinarModule.jsx`
- [x] `src/components/Webinar/webinarData.js`
- [x] `src/components/Webinar/webinarData.en.js` (novo)
- [x] `src/components/PropostaComercialModule.jsx`
- [x] `src/lib/propostaComercial.js`

### 3.4 Cliente › Projetos

- [x] `src/components/Jornada/JornadaModule.jsx`
- [x] `src/components/Jornada/jornadaPhases.js`
- [x] `src/components/NPSModule.jsx`
- [x] `src/components/MeetingMinutesModule.jsx`
- [x] `src/components/Atas/AtaIA.jsx` (namespace `atas`)
- [x] `src/components/Atas/TarefasDaAta.jsx` (namespace `atas`)
- [x] `src/components/Atas/TransferirAta.jsx` (namespace `atas`)
- [x] `src/components/Atas/ProjetosDaAta.jsx` (namespace `atas`)
- [x] `src/components/Atas/EscolherClientes.jsx` (namespace `atas`)
- [x] `src/lib/atasTarefas.js` (namespace `atas`)
- [x] `src/lib/retratoAta.js` (sem texto)

### 3.5 Cliente › Resultados

- [x] `src/components/ResultadosModule.jsx`
- [x] `src/components/Resultados/AutofillResultados.jsx`
- [x] `src/components/Resultados/B2BResultados.jsx`
- [x] `src/components/Resultados/B2CResultados.jsx`
- [x] `src/components/Resultados/ComparativoCanais.jsx`
- [x] `src/components/Resultados/ContasVinculadas.jsx`
- [x] `src/components/Resultados/FunilDoMes.jsx`
- [x] `src/components/Resultados/GraficosEvolucao.jsx`
- [x] `src/components/Resultados/ModelSelector.jsx`
- [x] `src/components/Resultados/PlanoVsRealizado.jsx`
- [x] `src/components/Resultados/ProjectTrafficDashboard.jsx`
- [x] `src/components/Resultados/ResultadosCharts.jsx`
- [x] `src/components/Resultados/SaveBar.jsx`
- [x] `src/components/Resultados/VendasPorUnidade.jsx`
- [x] `src/components/Resultados/resultadosHelpers.js`
- [x] `src/lib/autofillResultados.js`
- [x] `src/components/ClarityModule.jsx`
- [x] `src/lib/clarity.js`
- [x] `src/components/CRMModule.jsx`
- [x] `src/components/BancoDeDadosModule.jsx`
- [x] `src/hooks/useResultadosSave.js`

### 3.6 Cliente › Planejamento

- [x] `src/components/ROIScenariosModule.jsx`
- [x] `src/components/CampaignPlanner.jsx`
- [x] `src/components/CampaignPlanner/AdAccountSection.jsx`
- [x] `src/components/CampaignPlanner/CampaignRow.jsx`
- [x] `src/components/CampaignPlanner/ChannelRow.jsx`
- [x] `src/components/CampaignPlanner/FunnelTable.jsx`
- [x] `src/components/CampaignPlanner/PaceCard.jsx`
- [x] `src/components/CampaignPlanner/campaignHelpers.js`
- [x] `src/components/CampaignPlanner/pullFromDashboard.js`
- [x] `src/components/MetaLabModule.jsx`
- [x] `src/lib/metaLabPDF.js`
- [x] `src/components/CriarCampanhaModule.jsx` (nasceu traduzido, 10/12/2026: namespace `criarCampanha`)
- [x] `src/lib/criarCampanha.js` (sem texto de tela: nomes de campanha do Playbook Nomenclatura não se traduzem)
- [x] `src/components/GoogleAdsModule.jsx`
- [x] `src/components/GoogleAds/AdsHistory.jsx`

### 3.7 Cliente › Criação

> `funis.js` e `niveisConsciencia.js` misturam rótulos e trechos de prompt.

- [x] `src/components/CriativosModule.jsx`
- [x] `src/components/Criativos/AdWireframePanel.jsx`
- [x] `src/components/Criativos/ContextPreview.jsx`
- [x] `src/components/Criativos/CopyAprovacaoModal.jsx`
- [x] `src/components/Criativos/CreativeCard.jsx`
- [x] `src/components/Criativos/CreativeHistory.jsx`
- [x] `src/components/Criativos/CreativeResultBlock.jsx`
- [x] `src/components/Criativos/CriativoVisualPanel.jsx`
- [x] `src/components/Criativos/ResultBlock.jsx`
- [x] `src/components/Criativos/adWireframes/destaqueDuasFotos.js`
- [x] `src/components/Criativos/adWireframes/shared.js`
- [x] `src/components/Criativos/adWireframes/textoLateral.js`
- [x] `src/components/Criativos/templates/quote.js`
- [x] `src/components/Criativos/templates/tweet.js`
- [x] `src/lib/creativoPDF.js`
- [x] `src/lib/criativoTemplate.js`
- [x] `src/lib/roteiroVideoPDF.js`
- [x] `src/lib/copyLevas.js`
- [x] `src/lib/funis.js`
- [x] `src/lib/niveisConsciencia.js`
- [x] `src/components/Debriefing/CentralAprovacaoModal.jsx`
- [x] `src/components/Debriefing/CreativeTestModal.jsx`
- [x] `src/components/Debriefing/NovoAnuncioModal.jsx`
- [x] `src/components/Debriefing/anuncioDados.js`
- [x] `src/components/Debriefing/DebriefingModule.jsx`
- [x] `src/components/Debriefing/PainelAnuncio.jsx`
- [x] `src/components/Debriefing/GrupoAnunciosModal.jsx`
- [x] `src/components/Debriefing/debriefingData.js`
- [x] `src/components/LPCentral/LPCentralModal.jsx`
- [x] `src/components/LPCentral/LPCentralModule.jsx`
- [x] `src/components/LPCentral/lpCentralData.js`
- [x] `src/components/LPCentral/PainelLp.jsx`
- [x] `src/hooks/useLpsTrafego.js` (só nomes de coluna do coletor)
- [x] `src/lib/lpsTrafego.js` (sem texto)
- [x] `src/components/LandingPageModule.jsx`

## Onda 4 — Páginas públicas

### 4.0 Base das páginas públicas

> Sem login, o idioma não vem do perfil: `?lang=en` no link (fica salvo) → escolha salva no navegador → idioma do
> navegador (só na visita) → português. Feito em 13/11/2026 por `aplicarIdiomaPublico()` (`src/i18n/index.js`), chamado
> por `<PaginaPublica>` (`src/components/Publico/PaginaPublica.jsx`), que envolve toda rota de `publicRoutes.jsx` (menos
> login e redefinição de senha) e põe o seletor PT | EN (`src/components/UI/SeletorIdioma.jsx`) no canto inferior
> esquerdo; em `/b2b` e `/b2c`, `canto="topo"` (a SaveBar ocupa o rodapé). **Rota pública nova entra dentro de
> `<PaginaPublica>`.** As chamadas às funções públicas mandam `X-Idioma`. Para mandar o link em inglês ao cliente,
> acrescente `?lang=en`.
>
> **13/11/2026: onda completa**, conferida em inglês com a `/api` (vercel dev) em 20 páginas. Continuam em pt:
> mensagens de erro vindas do servidor (onda 6, ex.: "Link inválido." do `/leads`), geração com IA das ferramentas
> públicas de Criativos e Roteiros Express (prompts na API), perguntas da vaga (`triagemVaga.js`), e o que o servidor
> lê de `pedidoTipos.js` (a tarefa do Intake nasce em pt; a página traduz por chave e `locales/pt/pedidoTipos.js` é vazio
> de propósito, a fonte pt é o próprio arquivo).

### 4.1 Portal do cliente

- [x] `src/pages/Portal.jsx`
- [x] `src/components/Portal/PortalModule.jsx`
- [x] `src/components/Portal/PortalResultados.jsx`
- [x] `src/lib/portal.js`
- [x] `src/components/Portal/PortalUI.jsx`
- [x] `src/components/Portal/CallsAnalise.jsx` (novo, 10/12/2026: análise de calls, namespace `callsAnalise`)
- [x] `src/lib/extrairTexto.js` (novo: sem texto de tela, os erros voltam com `codigo` e a tela traduz por `callsAnalise.arquivoErros.*`)
- [x] `src/components/Calls/MetodologiaEditor.jsx` (novo, 10/12/2026: metodologia de vendas, namespace `callsMetodologia`)
- [x] `src/components/Calls/CallsSecao.jsx` (novo: seção interna "Análise de calls", namespace `callsMetodologia`)
- [x] `src/lib/callsMetodologiasPadrao.js` (metodologias padrão SDR e Closer; conteúdo de vendas, só em português, como os nomes de critério)
- [x] `src/components/Portal/PortalExtensao.jsx` (novo, 10/12/2026: módulo Extensão do Chrome, namespace `portalExtensao`)
- [x] `src/components/UI/TrocaItem.jsx` (novo, 23/12/2026: seletor de item no cabeçalho do documento; textos em `comum.troca`)
- [x] `src/components/Portal/PortalRoi.jsx` (novo, 23/12/2026: Calculadora de ROI do portal como conta em passos; textos em `portal.roi`)
- [x] `src/components/Portal/PortalLeitor.jsx` (novo, 23/12/2026: leitor dos textos longos do portal; textos em `portal.leitor`)
- [x] `src/components/Portal/PortalApresentacao.jsx` (novo, 23/12/2026: módulos "O que mudou nas campanhas" e "Tarefas e entregas"; sem texto próprio, usa `apresentacao`)
- [x] `extensao-chrome/sidepanel.js` (novo: dicionário PT/EN próprio e seletor no painel; não usa `src/i18n`)

### 4.2 Formulários do cliente

- [x] `src/pages/ResetPassword.jsx`
- [x] `src/pages/ClientForm.jsx` — ~108
- [x] `src/pages/B2CClientForm.jsx`
- [x] `src/pages/B2BClientForm.jsx`
- [x] `src/pages/NPSClientForm.jsx`
- [x] `src/lib/npsOpcoes.js` (novo: opções das perguntas 3 a 5 e `rotuloOpcaoNps`, para o formulário e o portal)
- [x] `src/pages/PedidoPublico.jsx`
- [x] `src/pages/VertaTaskLegal.jsx` (nova: privacidade, termos e suporte do add-on do Google Workspace; texto em markdown no dicionário `vertataskLegal`)
- [x] `src/lib/tituloAba.js`, `src/hooks/useTituloAba.js` (novos: título da aba do navegador; rótulos curtos no dicionário `tituloAba`, nomes de cliente, lista e tarefa entram como estão)
- [x] `src/components/UI/VertaTaskIcon.jsx`, `src/hooks/useFavicon.js` (novos: sem texto)
- [x] `src/pages/VagaPublica.jsx` (nova; as perguntas da vaga, em `src/lib/triagemVaga.js`, ficam em pt) — ~32
- [x] `src/lib/pedidoTipos.js` — ~221 (o arquivo não muda: o servidor monta a tarefa em pt com ele; o inglês fica em `locales/en/pedidoTipos.js`, lido só pela página)
- [x] `src/lib/printDoc.js` (data, "Gerado em", botão e `lang` do documento)

### 4.3 Aprovações

- [x] `src/pages/AprovacaoAnunciosPublico.jsx`
- [x] `src/pages/AprovacaoCopyPublico.jsx`
- [x] `src/pages/RevisaoCopyInterna.jsx`
- [–] `src/lib/copyParaCliente.js` (a API importa; a copy é dado)

### 4.4 Ferramentas públicas

- [x] `src/pages/OfertaMatadoraPublico.jsx`
- [x] `src/pages/MecanismoUnicoPublico.jsx`
- [x] `src/pages/MatrizObjecaoPublico.jsx`
- [x] `src/pages/PrecificacaoPublico.jsx`
- [x] `src/pages/WebinarPublico.jsx`
- [x] `src/pages/CriativosPublico.jsx`
- [x] `src/lib/criativosPublic.js`
- [x] `src/pages/RoteirosExpressPublico.jsx`

### 4.5 Visualizações compartilhadas

- [x] `src/pages/MeetingMinutePublico.jsx` — ~28
- [x] `src/pages/CampanhasPublico.jsx` — ~23
- [x] `src/pages/CRMPublico.jsx` — ~11
- [x] `src/pages/BancoDadosPublico.jsx` — ~12
- [x] `src/pages/BancoDeAnunciosPublico.jsx`
- [x] `src/pages/BancoDeLPsPublico.jsx`

## Onda 5 — Dashboard de Tráfego

> **Feito em 26/11/2026.** Mini-i18n `public/dash-teste/vendor/viewerI18n.js` (lê `rl_lang`; no link público
> `?shared=1` e na página do anúncio vale `?lang=` → salvo → navegador). Dicionários por trecho do viewer em
> `vendor/i18n/{v1,v2,v3,v4,anuncio}.js` (`export default { pt, en }`); no viewer a função chama `tt()` (o `t`
> já era variável local). Troca ao vivo: o evento `storage` dispara `idioma-mudou`, que refaz os rótulos de
> período e redesenha. Toda chamada a `/api/*` do viewer leva `X-Idioma` por um embrulho do `fetch` no topo do
> módulo. `dashboardData.js` (as duas cópias, sem import) e `dashCache.js` leem `rl_lang` como o
> `playbookTextos.js`; `fmtBR` vira mm/dd e os decimais seguem o idioma. Ficam em pt: nomes de coluna do CSV,
> chaves de `CFG`, status comparados (`CRÍTICO`, `QUEDA`…), `BANCO_FUNIS` e nomes de campanha/conta/anúncio.

### 5.1 Dashboard de Tráfego (viewer)

> O viewer é HTML estático (não importa de `src/`): precisa de um mini-i18n próprio que leia `localStorage.rl_lang`, como já faz com o tema, e acompanhe a troca pelo evento `storage`. No link público (`?shared=1`) vale a regra das páginas públicas. `vendor/dashboardData.js` é cópia à mão de `src/lib/dashboardData.js`; `vendor/playbookSugestoes.js` e `vendor/dashCache.js` são gerados (traduzir na origem). O texto das sugestões já segue `rl_lang` no viewer; os rótulos em volta ("Conta:", "O que fazer:") e o
`PRIORIDADE_LABEL` ficam para esta onda (use `rotuloPrioridade`/`rotuloTipo` de `playbookSugestoes.js`).

- [x] `src/pages/DashboardApiTeste.jsx` — ~2
- [x] `public/dash-teste/viewer.html` — ~800
- [x] `public/dash-teste/vendor/dashboardData.js`
- [x] `src/lib/dashboardData.js` — ~33
- [x] `src/lib/dashCache.js` — ~3
- [x] `src/hooks/useDashboardData.js`

## Onda 6 — Transversais

> **Feito em 26/11/2026.** Todos os PDFs de `exportPDF.js` no idioma de quem gera (namespace `pdf`); o
> `semanasPdf` saiu (o PDF monta os rótulos das semanas). Nas funções `/api/*`, só o que volta para a tela usa
> `msg(req, { pt, en })`, inclusive o `getUser` e a sessão do portal. Ficam em pt de propósito: o que é gravado
> no banco (outbox, `tarefas_sync_log`, Intake, descrição de tarefa no ClickUp), logs, cron e webhook, prompts
> de IA e mensagens que chegam de Meta/Google/ClickUp. Os criativos com IA continuam gerados em pt (a saída é
> lida por regex). Os `[–]` abaixo não têm texto de interface.

### 6.1 PDFs

> Ainda em pt em `exportPDF.js` (11/11/2026): `exportOnboardingPDF`, `exportOfertaPDF`, `exportEstrategiaV2PDF`,
> `exportPlanejamentoMarketingPDF`, `exportPropostaComercialPDF`, webinar (usar `webinarNoIdioma(idiomaAtual())`),
> `exportCampaignPDF`, `exportGoogleAdsPDF` (mostra `Baixo/Médio/Alto` cru), `exportResultadosB2BPDF`/`B2CPDF` (hoje
> recebem `semanasPdf`, tirar ao traduzir). Já traduzidas: ROI, metas, Personas, Produto. Também falta `printDoc.js`
> (botão de imprimir, `todayLong()` e `<html lang>` fixos em pt).

> Os outros geradores de PDF estão nas ondas das telas que os usam. O PDF sai no idioma de quem gera.

- [x] `src/utils/exportPDF.js` — ~207

### 6.2 Mensagens que vêm das funções `/api/*`

> Decidido: a tela manda `X-Idioma` e a função responde traduzida com `msg(req, { pt, en })` de `api/_http.js`.

- [x] `api/_atividades_engine.js` — ~24
- [x] `api/_atividades_fonte.js` — ~5
- [x] `api/_clickup_fotos.js` — ~3
- [x] `api/_crm.js` — ~4
- [x] `api/_http.js` — ~3
- [x] `api/_intake.js` — ~1
- [x] `api/_portal_auth.js` — ~4
- [x] `api/_tarefas_clickup_map.js` — ~21
- [x] `api/_tarefas_push_core.js` — ~46
- [x] `api/_tarefas_relacoes.js` — ~5
- [x] `api/_tarefas_sync_core.js` — ~23
- [x] `api/_tarefas_webhook_core.js` — ~8
- [x] `api/_tarefas_webhook_saude.js` — ~5
- [x] `api/activate-ad.js` — ~11
- [x] `api/ad-link.js` — ~5
- [x] `api/ad-media.js` — ~14
- [x] `api/ad-preview-public.js` — ~15
- [x] `api/ad-preview.js` — ~8
- [x] `api/admin-users.js` — ~9
- [x] `api/ads-roadmap.js` — ~4
- [x] `api/anthropic.js` — ~4
- [x] `api/anuncios-aprovacao.js` — ~14
- [x] `api/atividades.js` — ~29
- [x] `api/b2b-results.js` — ~7
- [x] `api/b2c-results.js` — ~7
- [x] `api/banco-dados-public.js` — ~5
- [x] `api/campaign-budgets.js` — ~5
- [x] `api/campanhas-public.js` — ~4
- [x] `api/clarity.js` — ~12
- [x] `api/clickup.js` — ~11
- [x] `api/client-form.js` — ~11
- [x] `api/copy-aprovacao.js` — ~20
- [x] `api/criativos-public.js` — ~114
- [x] `api/criativos-share-token.js` — ~4
- [x] `api/criativos-users.js` — ~16
- [x] `api/crm-assist.js` — ~18
- [x] `api/crm-test.js` — ~4
- [x] `api/dash-benchmark.js` — ~3
- [x] `api/dash-data.js` — ~5
- [x] `api/dash-public.js` — ~7
- [x] `api/dash-rollup.js` — ~11
- [x] `api/dash-share-token.js` — ~5
- [x] `api/intake-publico.js` — ~14
- [x] `api/launch-creative.js` — ~3
- [x] `api/lead-capture.js` — ~6
- [x] `api/matriz-objecao.js` — ~7
- [x] `api/meeting-minute.js` — ~10
- [x] `api/meta-activities.js` — ~14
- [x] `api/meta-pages.js` — ~3
- [x] `api/nps.js` — ~9
- [x] `api/portal.js` — ~23
- [x] `api/precificacao-form.js` — ~7
- [x] `api/resultados-autofill.js` — ~10
- [x] `api/roteiros-express.js` — ~22
- [x] `api/roteiros-validados.js` — ~9
- [x] `api/slack.js` — ~13
- [x] `api/tarefas-push.js` — ~3
- [x] `api/gchat-espaco.js` — mensagens com `msg(req, { pt, en })`
- [x] `api/tarefas-sync.js` — ~3
- [x] `api/transcribe-ad.js` — ~14
- [x] `api/trigger-sync.js` — ~3
- [x] `api/webinar-public.js` — ~7
- [x] `api/meta-campanha.js` (nasceu traduzido, 10/12/2026: `msg(req, { pt, en })`)
- [x] `api/_meta_campanha_core.js` (10/12/2026: textos em português para o gestor do Escritório; a tela traduz pelo `codigo` do `ErroCampanha` em `api/meta-campanha.js`)

### 6.3 Demais helpers e hooks

- [x] `src/lib/api.js`
- [–] `src/lib/buildContext.js` — ~28
- [x] `src/lib/claude.js`
- [–] `src/lib/roasPorUnidade.js` — ~1
- [–] `src/lib/roteiroVideoHabilidade.js` — ~18
- [x] `src/lib/slack.js` — ~1
- [–] `src/lib/supabase.js` — ~1
- [x] `src/lib/wireframeHtml.js` — ~3
- [–] `src/routes/legacyRedirects.jsx` — ~1

## Onda 7 — Telas novas (depois de 13/11/2026)

> Entraram sem tradução antes da regra do `CLAUDE.md` ("todo texto de tela nasce em português e inglês").
> O Portal (Início, Central, Solicitações, Dashboard) é o que o cliente vê; a Contratação é só admin.

- [ ] `src/components/Contratacao/BancoTalentos.jsx` (25)
- [ ] `src/components/Contratacao/CandidatoPerfil.jsx` (30)
- [ ] `src/components/Contratacao/CargosGrid.jsx` (15)
- [ ] `src/components/Contratacao/data.js` (11)
- [ ] `src/components/Contratacao/Entrevista.jsx` (23)
- [ ] `src/components/Contratacao/NovaEntrevista.jsx` (12)
- [ ] `src/components/Contratacao/ResultadoPainel.jsx` (5)
- [ ] `src/components/Contratacao/ResumoIA.jsx` (15)
- [ ] `src/components/Contratacao/ui.jsx` (5)
- [ ] `src/components/Pedido/CampoArquivos.jsx` (6)
- [ ] `src/components/Portal/PortalCentral.jsx` (38)
- [ ] `src/components/Portal/PortalDashboard.jsx` (10)
- [ ] `src/components/Portal/PortalInicio.jsx` (21)
- [ ] `src/components/Portal/PortalResultados.jsx` (1)
- [ ] `src/components/Portal/PortalSolicitacoes.jsx` (16)
- [ ] `src/components/Tarefas/HorasView.jsx` (2)
- [ ] `src/pages/Contratacao.jsx` (1)
- [ ] `src/pages/ListaPublica.jsx` (3)
- [ ] `src/pages/TestesAB.jsx` (1)
- [x] `src/pages/Inicial.jsx` (nasceu traduzida, namespace `inicial`, 27/11/2026)
- [x] `src/pages/Colaboradores.jsx` e `src/components/Colaboradores/` (`pecas`, `VisaoTime`, `PerfilColaborador`; nasceram
      traduzidos, namespace `colaboradores`, 05/12/2026)
- [x] `src/components/Inicial/VisoesInicial.jsx` (nasceu traduzido, chaves `inicial.visoes.*`, 06/12/2026)
- [x] `src/components/Agenda/Reunioes.jsx` e `api/agenda.js` (nasceram traduzidos, namespace `agenda`, 21/12/2026: reuniões
      do Google Agenda em Minhas tarefas e Colaboradores)
- [x] `src/components/BuscaGeral.jsx` (nasceu traduzido, namespace `busca`, 22/12/2026: busca geral do Ctrl+K)
- [x] `api/_gworkspace_card.js` (nasceu traduzido, 03/12/2026: card do add-on do Google Workspace; dicionário pt/en
      no próprio arquivo, idioma pelo `commonEventObject.userLocale` do evento, porque o Google não manda `X-Idioma`)
- [x] `src/components/OrcamentoUnidades/` (`OrcamentoUnidades`, `TabelaUnidades`, `BoletosDoMes`, `HistoricoOrcamento`,
      `campos`) e `src/components/PlanejamentoSecao.jsx` (nasceram traduzidos, namespace `orcamentoUnidades`, 09/12/2026;
      nome de unidade, de conta e de quem alterou são dados e não se traduzem)

## Regras para traduzir

### Regras
1. **Traduza todo texto visível**: conteúdo de tags, `placeholder`, `title`, `aria-label`, `alt`, toasts, `confirm`/`alert`, mensagens de erro mostradas na tela, rótulos de opções, textos de estado vazio, tooltips, cabeçalhos de tabela e o conteúdo de PDF ou documento gerado pela tela. Comentários de código ficam em português e não se traduzem.
2. **Nunca mude dado gravado ou comparado.** Valores de `<option value>`, ids, chaves de objeto, valores salvos no Supabase e strings comparadas com `===` ou usadas como chave continuam iguais. Traduza só o **rótulo** exibido. Se hoje o rótulo e o valor gravado são a mesma string em português (por exemplo, um select que grava "Ativo"), mantenha o valor em português e mostre a tradução: `t(\`ns.status.${valor}\`)` ou um mapa valor → chave.
3. **Constantes exportadas usadas por outros arquivos** (`src/lib/*.js`) não podem mudar de formato: outras telas ainda não traduzidas as consomem. Mantenha o export como está e acrescente um helper de tradução (por exemplo, `rotuloSegmento(id)`) ou traduza no render da sua tela.
4. **Datas e números:** troque `'pt-BR'` cravado por `locale` (do hook) ou `localeAtual()`. A moeda continua `BRL`.
5. **Texto gerado pela IA** deve seguir o idioma de quem gera. `src/lib/claude.js` exporta `instrucaoDeIdioma()`, que devolve `''` em português e uma instrução "write in English" em inglês. Concatene ao `system` **somente** se a saída da IA não for lida por regex ou `split` em rótulos em português. Se for lida assim, adapte o parser para aceitar os dois idiomas ou não ligue; em qualquer caso, diga no relatório o que fez. O prompt em si fica em português.
6. O inglês deve ser natural, de produto SaaS americano, e não tradução literal. Nomes de marca e de produto continuam iguais: VertaTask, Verta, Revenue Lab, Meta Ads, Google Ads, ClickUp, Looker Studio. Termos de tráfego pago seguem o uso do mercado: CPL, CTR, CPM, ROAS, lead, MQL, SQL, funnel, top/middle/bottom of funnel, ad set, campaign, creative.
7. Mantenha o estilo do arquivo (aspas, ponto e vírgula, indentação). Não reformate nem refatore nada além do necessário.
8. Os seus namespaces estão listados na sua tarefa. Crie os dois arquivos de cada um (pt e en) com **as mesmas chaves** e chaves curtas em camelCase português (`titulo`, `semClientes`, `filtros.squad`). No topo do arquivo pt, ponha um comentário de uma linha dizendo a qual tela ele pertence.

### Para conferir antes de terminar
- `npx eslint <seus arquivos>`: zero errors.
- `node scripts/i18n_inventario.mjs --arquivo <arquivo>` para cada arquivo da lista. O script estima os textos em português que sobraram; deve restar só o que não é interface (comentário mal detectado, valor gravado, prompt). Leia o que sobrou e justifique no relatório.
- Confira que pt e en têm as mesmas chaves: `node --input-type=module -e "import a from './src/i18n/locales/pt/NS.js'; import b from './src/i18n/locales/en/NS.js'; const f=(o,p='')=>Object.entries(o).flatMap(([k,v])=>v&&typeof v==='object'&&!('other' in v)?f(v,p+k+'.'):[p+k]); const x=f(a),y=f(b); console.log(x.filter(k=>!y.includes(k)), y.filter(k=>!x.includes(k)))"`, trocando NS pelo namespace.
- Ao fim da onda: `npm run lint`, `npm run build`, abrir as telas em inglês e marcar aqui.

