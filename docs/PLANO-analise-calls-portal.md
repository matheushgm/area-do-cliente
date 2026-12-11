# Plano: análise de calls de vendas (sales-coach-ai) no portal do cliente

Data: 10/12/2026 · Status: decisões tomadas em 10/12/2026 (seção 5). Fases 1 a 4 implementadas e testadas em 10/12/2026 (branch `analise-calls-portal`)

## 1. O que existe hoje

### sales-coach-ai (`dev_projects/sales-coach-ai/sales-coach-ai`)
- SaaS próprio e multi-tenant: Express + tRPC + React 19 + Drizzle. Tem login próprio (JWT) e roda num Supabase **separado** (`ipekqxjzekkpwafqzexv`); a AC usa outro projeto (`dwbdzoljmdmihitssxhn`).
- O CLAUDE.md dele está desatualizado. Ele fala em MySQL e Gemini, mas o código já usa Postgres e `claude-sonnet-4-6` via `@anthropic-ai/sdk` (`server/_core/llm.ts`).
- **O núcleo que interessa cabe em cerca de 200 linhas:** `analyzeCallWithAI` em `server/callProcessor.ts:47-242`. Ele faz isto:
  - recebe a transcrição, o tipo (SDR ou Closer), a metodologia, os critérios com peso e uma rubrica opcional de 4 faixas, e um contexto;
  - para transcrições de até 200 mil caracteres, envia o texto inteiro; até 500 mil, resume em 3 partes; acima disso, usa amostras;
  - devolve `{ overallScore 0-100, summary, scores[{criteriaName, score 0-10, justification}], feedback[{type: strength|improvement|critical_moment|missed_question|next_step}] }`;
  - tem critérios padrão para SDR (6) e Closer (7) quando não há metodologia;
  - classifica a nota: excelente ≥85, forte ≥70, mediana ≥50, crítica <50.
- Ao redor do núcleo existem: o editor de metodologias (etapas, scripts, perguntas, critérios e rubricas geradas por IA), o "Pergunte ao Coach" (chat em streaming sobre a call), ranking e gamificação por vendedor, os assistentes de WhatsApp, Objeções, Funil e Playbooks, e a extensão do Chrome. Há ainda uma base de conhecimento (`shared/knowledge-base.ts`) tirada de PDFs da **XPN Digital**.

### Área do cliente: o Compartilhar
- Cada `projects_v2` tem um link fixo `/portal/:projectId`, com **chaves de acesso** (`project_shares`) que guardam senha, validade e a matriz módulo × nível (`none|view|edit`).
- Os módulos liberáveis ficam numa lista única, `src/lib/portalModules.js`, usada pelo front e pela API. Acrescentar um id ali já faz ele aparecer na matriz do Compartilhar.
- A sessão do portal é um token HMAC de 7 dias (`api/_portal_auth.js`, `readPortalSession`).
- O caso mais parecido com o que vamos fazer é **`criativos`** (IA no portal):
  - endpoint edge `api/criativos-public.js`, que valida a sessão, exige `permissions.criativos === 'edit'`, monta o prompt **só no servidor**, faz proxy SSE para a Anthropic e grava o histórico com `user_email = portal:<share_id>`;
  - o renderizador fica registrado em `RENDERERS` (`src/components/Portal/PortalModule.jsx`).
- A Anthropic já está configurada (`ANTHROPIC_API_KEY`, `fetch` direto). `api/anthropic.js` **não pode** ser exposto ao cliente: ele aceita qualquer prompt e exige o JWT do time.

## 2. Abordagem recomendada

**Portar o motor de análise e reescrever a tela no padrão da AC.** Não vamos integrar os dois sistemas.

- Não dá para reaproveitar os componentes do sales-coach-ai. Ele usa tRPC, shadcn, React 19 e auth própria; a AC usa React 18, Tailwind com as classes `rl-*`/`glass-card`, `fetch` e a sessão do portal.
- O que vem de lá é o **prompt, a normalização da resposta, os critérios padrão e as faixas de nota**. Essa é a parte que tem valor e que já foi calibrada.
- Fica tudo dentro da AC e do Supabase dela, com o mesmo login de portal, o mesmo projeto e o mesmo deploy.

## 3. Plano de implementação

### Fase 1: backend (AC) — feita em 10/12/2026
> **Mudança depois da Fase 1 (10/12/2026):** a análise ficou assíncrona. `analisar` responde `202 { id }` na hora e roda em segundo plano (`waitUntil`, Node com `maxDuration` 300); a tela da Fase 2 consulta `get` a cada ~3 s em vez de ler um stream, e fechar a aba não perde a análise. Onde este plano fala em stream/SSE para o navegador, vale isto.
1. **Migration `169_calls_analises.sql`** (aplicada; o 160 já tinha sido usado). Tabela `calls_analises` com estas colunas:
   - `id`, `project_id` (FK `projects_v2`, cascade), `share_id` (nulo quando o time cria), `created_by` (`portal:<share_id>` ou e-mail do time);
   - `titulo`, `tipo` (`sdr|closer`), `vendedor`, `prospect`, `data_call`;
   - `transcricao`, `overall_score`, `score_label`, `resumo`, `scores jsonb`, `feedback jsonb`;
   - `modelo`, `status` (`processing|completed|failed`), `erro`, `created_at`.
   - Sem `deleted_at`: apagar remove a linha de vez, transcrição incluída (D8).
   - RLS ligada. O time lê via policy de admin ou squad (`app_metadata` / `is_squad_member`). O portal acessa só pela service key.
2. **`api/_calls_prompt.js`.** Porta de `analyzeCallWithAI`: monta o prompt, normaliza o JSON e calcula `scoreLabel`.
   - **A nota geral é calculada pelo código (D15):** média ponderada das notas dos critérios pelo peso, × 10, arredondada. O `overallScore` que a IA devolver é ignorado, e o prompt deixa de pedi-lo.
   - Vem junto um self-check com `assert` (`scripts/calls_prompt.check.mjs`) que cobre a normalização (JSON com ``` e notas fora da faixa), a média ponderada (critério que a IA não pontuou fica fora da conta) e a classificação por faixa.
3. **`api/calls-analise-public.js` (edge).** Segue o molde de `criativos-public.js`:
   - autenticação: `readPortalSession`, mais `permissions.calls` (`view` para listar e abrir, `edit` para analisar e apagar);
   - ações `list`, `get`, `analisar` e `apagar` (o cliente apaga as análises do projeto dele, D8);
   - `analisar`: grava a linha como `processing`, responde `202 { id }` e, em segundo plano (`waitUntil`), lê o stream da Anthropic, valida o JSON e grava a linha como `completed` ou `failed`. A tela consulta `get` até terminar;
   - limites: transcrição de 50 a 200 mil caracteres (na fase 1 não haverá resumo em partes) e **10 análises por dia por cliente** (D7): soma todas as chaves do projeto e zera à meia-noite de São Paulo. Análise que falhou não conta;
   - modelo `claude-sonnet-5-5` (D10).
   - mensagens em PT e EN via `msg(req, …)`.

### Fase 2: front do portal — feita em 10/12/2026
> Testada no build de produção com o `vercel dev` atrás (chave de teste na Verta, apagada depois): lista vazia, formulário, leitura de `.docx` e `.pdf` com acentos, PDF sem texto, `.doc` e formato recusados com aviso, análise real (pronta em ~15 s, dá para sair da tela no meio), detalhe, falha com "Tentar de novo" preenchendo o formulário, filtro por vendedor, apagar em duas etapas, inglês e chave só `view` (sem Nova análise, Apagar nem Tentar de novo). Extração em `src/lib/extrairTexto.js`; `mammoth` e `pdfjs-dist` em chunks próprios (o worker do PDF tem 1,2 MB, só baixa ao escolher um PDF). A tela consulta `list` a cada 6 s e `get` a cada 3 s enquanto há análise em andamento.
4. Em `portalModules.js`: `{ id: 'calls', label: 'Análise de calls (IA)', levels: ['none','view','edit'], editLabel: 'Analisar' }`. **O id fica permanente.** (Já entrou na Fase 1, com os rótulos do Compartilhar: sem ele a sessão do portal descarta a permissão.)
5. Componente `src/components/Portal/CallsAnalise.jsx`, registrado em `RENDERERS`. Ele tem três partes:
   - **Nova análise:** título, tipo, vendedor (campo livre, D6), prospect, data, contexto opcional e a transcrição (D2): colada ou em arquivo `.txt`, `.md`, `.docx` ou `.pdf`.
     - O texto é extraído **no navegador**, para guardar a transcrição e aplicar o limite de caracteres antes de gastar a LLM. `.txt`/`.md` são lidos direto; `.docx` com `mammoth` e `.pdf` com `pdfjs-dist`, os dois carregados só quando a pessoa escolhe um arquivo (dependências novas, fora do pacote de entrada).
     - PDF escaneado (imagem, sem texto) volta com aviso para colar o texto.
     - `.doc` (Word 97-2003) não é aceito (D11); a tela pede para salvar como `.docx` ou PDF.
   - **Histórico:** lista com nota, rótulo e data, mais filtro por vendedor.
   - **Detalhe:** resumo, nota geral, barras por critério com justificativa e feedback agrupado (pontos fortes, melhorias, momentos críticos, perguntas que faltaram, próximos passos), mais **Apagar** para quem tem `edit` (D8).
   - Sem gráfico de "impacto" nesta etapa (D4).
6. Ícone em `ICONS` (`Portal.jsx`), textos em `src/i18n/locales/{pt,en}/` (namespace `callsAnalise` + `compartilhamento.modulos.calls`) e registro em `docs/i18n-checklist.md`.

### Fase 3: back-office e metodologia — feita em 10/12/2026
> **Como ficou (difere do texto abaixo em três pontos):** (1) uma tabela só, `calls_metodologias` (migration 172), com `etapas` e `criterios` em jsonb, em vez de três tabelas: a metodologia é sempre lida e gravada inteira, e a gravação vê a versão (`updated_at`) para o time e o cliente não sobrescreverem um ao outro (409); (2) a etapa não tem peso, porque a análise só usa o peso do critério; (3) o endpoint `api/calls-metodologia.js` é Node (a geração de rubricas leva até ~1 min), não edge. Validação pura em `api/_calls_metodologia.js` (no self-check `scripts/calls_prompt.check.mjs`), autorização compartilhada `acessoCalls` em `api/_portal_auth.js` (sessão do portal ou JWT do time; o `canManage` do `portal.js` mudou para lá como `podeGerirProjeto`). Seção interna `calls` (slug `analise-de-calls`, menu Resultados › Leads e vendas) com as abas Análises (só leitura) e Metodologias; editor em `src/components/Calls/MetodologiaEditor.jsx`, namespace `callsMetodologia`. A análise com metodologia manda ao prompt o nome, a descrição, o "crítico" e a rubrica de cada critério, e grava `metodologia_id`/`metodologia_nome`.
> Testada com Supabase e Anthropic reais (chaves de teste na Verta, apagadas depois): criar do padrão SDR, etapa com perguntas, gerar 6 rubricas com IA (~20 s), salvar com autoria da chave, 409 com versão velha, nome de critério repetido recusado, chave `view` sem botões e com 403 no servidor, inglês, seletor na Nova análise filtrado pelo tipo (metodologia SDR some em Closer), análise com metodologia (nota ponderada conferida à mão). Seção interna conferida logada (admin) no Chrome em 10/12/2026: Análises sem envio, metodologia criada do padrão Closer, 7 rubricas geradas, salva e regravada com autoria do e-mail do time, apagada pela tela. Membro de squad não-admin conferido só no servidor (`podeGerirProjeto`).
7. **Seção interna no ClientProfile** (`clientSections.js`) para o time ver as análises do cliente, **só leitura** (D5). O id da seção é novo e não vira chave do portal.
8. **Editor completo de metodologia por projeto (D3).** Porta o modelo do sales-coach-ai, no padrão da AC:
   - tabelas `metodologias` (projeto, nome, tipo SDR/Closer), `metodologia_etapas` (nome, objetivo, ordem, peso, duração; roteiro e perguntas em jsonb) e `metodologia_criterios` (etapa opcional, nome, descrição, peso, crítico, rubrica de 4 faixas);
   - tela de edição com etapas, roteiro, perguntas e critérios, e o botão de **gerar a rubrica com IA** (como o `MethodologyRubrics` de lá);
   - **o time e o cliente editam (D12):** o mesmo componente aparece na seção interna (JWT do time, RLS de admin/squad) e no portal, como módulo novo `metodologia` em `portalModules.js` (`none | view | edit`, id permanente), com as ações de gravar num endpoint edge que confere `permissions.metodologia === 'edit'`. Gravar registra quem mudou (`portal:<share_id>` ou e-mail do time) e quando, para o time saber se o cliente alterou;
   - na Nova análise, seletor de metodologia (padrão = critérios fixos SDR/Closer); coluna `metodologia_id` em `calls_analises`;
   - isso cobre os itens 1 e 2 da extensão (4b).

### Fase 4: extensão do Chrome (D14) — feita em 10/12/2026
> **Como ficou:** pasta `extensao-chrome/` (MV3, painel lateral, PT/EN no próprio painel, marca da Verta). `scripts/empacotar_extensao.mjs` (roda no `prebuild`) gera `public/extensao/verta-calls.zip` com a origem da AC (`--origem`, `EXTENSAO_ORIGEM` ou `https://app.revenuelab.com.br`) e a versão de `src/lib/extensao.js` (`VERSAO_EXTENSAO`: mudou a extensão, suba a versão). Módulo `extensao` do portal (`none | edit`, "Usar", tela `PortalExtensao.jsx`): download, passo a passo, gerar/regerar/revogar o token. Token `vtx_…` por chave do portal, só o sha-256 fica em `project_shares.ext_token_hash` (migration 173); vale enquanto a chave estiver ativa, na validade e com o módulo `extensao`. API `api/ext.js` (Node): `token_status/gerar/revogar` com a sessão do portal e `me`, `metodologias`, `sessoes`, `salvar_sessao`, `objecao` com o token. Sessões em `calls_checklist_sessoes` (o time lê pela RLS). Depois de salvar, "Analisar a transcrição desta call" abre o portal em `?aba=calls&metodologia=&tipo=&titulo=&vendedor=` e a Nova análise já vem preenchida.
>
> **Mudança em 11/12/2026 (v1.1.0, pedido do Matheus): o token saiu.** A extensão entra com o link do portal e a mesma senha da chave (login de `api/portal.js`) e guarda só a sessão de 7 dias; `api/ext.js` aceita só essa sessão (com `projectId`) e recusa `vtx_` com 401 pedindo a versão nova. O módulo `extensao` do portal mostra o download e o link para copiar. Troca aceita: entrar de novo a cada 7 dias e a senha da chave com cada vendedor (para separar, crie uma chave só com a extensão). As colunas da migration 173 ficaram sem uso.
>
> **Desvios do plano:** sem CORS (a extensão tem `host_permissions` e o token vai no header, sem cookie); só o checklist finalizado é salvo (o progresso fica no `chrome.storage` até finalizar ou cancelar); as 12 objeções prontas da extensão antiga saíram (eram da oferta da XPN/Rev, com preço) e a aba é só a IA, com a base XPN como referência em bloco com cache; o vendedor digita o nome ao salvar (o token é da chave, não da pessoa); objeção sem teto diário (`shortcut:` no código).
>
> **Testado em 10/12/2026:** API rodando o handler no Node com Supabase e Anthropic reais (token só como hash, token falso e sessão do portal recusados, sessão salva só com etapas da metodologia, objeção em PT e EN em 4 a 6 s, token antigo morre ao gerar outro, módulo removido, chave desativada e token revogado = 401); tela do portal e painel da extensão no build local, o painel servido na mesma origem com um simulador de `chrome.storage` (login, aviso de versão nova, checklist que sobrevive ao recarregar, salvar, histórico, objeção, inglês, volta ao login ao revogar) e o link para a Nova análise preenchida. **Não testado:** a extensão instalada de verdade no Chrome (`chrome://extensions`, painel lateral) e o zip baixado de produção.
9. Itens 3 a 7 da seção 4b: token da extensão, `api/ext.js`, ajustes e marca da Verta, distribuição em zip para o modo desenvolvedor (D16) e a ligação checklist → análise. Depende do editor de metodologia da Fase 3.
10. **Base XPN (D9):** o texto de `sales-coach-ai/shared/knowledge-base.ts` (15 kB, ~4 mil tokens) vem como está para `api/_base_vendas_xpn.js` e entra como contexto do **auxílio de objeções** da extensão, que hoje responde sem ele. O protocolo de 16 objeções é exatamente o assunto dessa aba. Vai em bloco com cache de prompt, então o custo extra por chamada é pequeno. O prompt da análise de calls fica sem a base, para não mudar o que já foi calibrado.

### Fase 5: piloto
11. Liberar `calls: edit` (e a extensão) numa chave de 1 cliente piloto, acompanhar custo e qualidade por 2 semanas e só então abrir para os demais.

## 4. Fora do escopo desta fase
Migração de dados do sales-coach-ai (ele continua no ar como está, D1), "Pergunte ao Coach", ranking e gamificação, assistentes de WhatsApp, Objeções (a tela do sales-coach; o auxílio de objeções da extensão entra), Funil e Playbooks, e transcrição de áudio.

Recursos do sales-coach-ai avaliados em 10/12/2026 e deixados de fora por enquanto (decisão do Matheus): painel inicial, ranking por vendedor, gamificação (sequência e medalhas), Pergunte ao Coach, assistente de WhatsApp, página de objeções com histórico, métricas do funil (a AC já tem o Resultados do Funil) e playbooks. Também fica de fora o resumo em partes de transcrições acima de 200 mil caracteres. O sales-coach-ai não transcreve áudio (guarda o `audioUrl`, mas nada o processa), então não há perda nesse ponto.

## 4b. Extensão do Chrome (Fase 4, D14)

A extensão **não analisa transcrições**. É um painel lateral do Chrome que o vendedor usa **durante** a call. Ela não lê o Meet nem o áudio; só pede `storage` e `sidePanel`. Tem três abas:
- **Checklist:** o vendedor escolhe uma metodologia e segue as etapas, cada uma com o roteiro (itens de script) e as perguntas. Marca as etapas concluídas e salva a sessão.
- **Sessões:** histórico dos checklists.
- **Objeções:** o vendedor digita a objeção e a IA devolve interpretação, resposta ideal, pergunta de retorno e risco.

Entra (D14). Com a D3, os itens 1 e 2 abaixo ficam prontos na Fase 3. Para funcionar com a AC, precisa existir:
1. **Metodologia por projeto, com etapas, roteiro e perguntas.** Hoje isso não existe na AC, e sem isso a aba Checklist fica vazia. Tabelas: `metodologias` e `metodologia_etapas` (roteiro e perguntas em jsonb na etapa), mais `checklist_sessoes`. É o "editor de metodologia" da D3.
2. **Tela para montar a metodologia** (time no back-office e/ou cliente no portal).
3. **Token da extensão.** Hoje o vendedor cola um JWT de 1 ano, que vai na URL (`?token=`). Na AC seria um token por chave do portal, gerado pelo cliente no próprio portal, que pode ser revogado e vai no header `Authorization`. A sessão do portal dura 7 dias, então reaproveitá-la obrigaria a colar o token de novo toda semana.
4. **API `api/ext.js` (edge)** com as ações `me`, `metodologias`, `metodologia`, `sessoes` (listar, criar, atualizar) e `objecao`. O CORS deve aceitar só a origem `chrome-extension://<id>`; hoje ele devolve qualquer origem com credenciais.
5. **Ajustes na extensão:** `API_ROOT` e `host_permissions` para o domínio da AC, tela de login apontando para o portal, token no header e nome e marca da Verta (hoje ela se chama "Rev Sales Coaching").
6. **Distribuição (D16): zip instalado no modo desenvolvedor, por enquanto.** O portal oferece o download do zip já apontando para a AC, com um passo a passo (descompactar, `chrome://extensions`, ligar o modo desenvolvedor, "Carregar sem compactação"). Atualização = baixar e carregar de novo; a extensão avisa quando a versão do servidor for mais nova. Chrome Web Store fica para depois.
7. **Ligação com a análise (opcional):** ao salvar o checklist, oferecer "colar transcrição desta call" e abrir a análise já com a metodologia.

## 5. Decisões (tomadas em 10/12/2026)

| # | Decisão | Escolha |
|---|---|---|
| D1 | Destino do sales-coach-ai | Continua no ar como está. Nenhuma migração nem desligamento |
| D2 | Entrada da transcrição | Texto colado, `.txt`, `.md`, `.docx` e `.pdf` (`.doc` saiu na D11) |
| D3 | Critérios de avaliação | Editor completo de metodologia (Fase 3) |
| D4 | "Analisar o impacto" | Ignorado nesta etapa; sem gráfico de evolução |
| D5 | O time vê no back-office? | Sim. Desde 11/12/2026 também analisa e apaga (pedido do Matheus); conta no teto diário do cliente |
| D6 | Identificação do vendedor | Campo livre |
| D7 | Limite de uso | 10 análises por dia por cliente. Desde 11/12/2026 o time muda por cliente (0 a 100, 0 pausa) e zera o consumo do dia no back-office (migration 175) |
| D8 | Retenção das transcrições | O cliente pode apagar |
| D9 | Base de conhecimento XPN Digital | Usar o texto que existe (`knowledge-base.ts`), no auxílio de objeções da extensão |
| D10 | Modelo de LLM | `claude-sonnet-5-5` |
| D11 | Arquivo `.doc` (Word 97-2003) | Não aceito |
| D12 | Quem edita a metodologia | Time (back-office) e cliente (portal) |
| D13 | Prazo de retenção | Sem prazo: a análise só some quando alguém apaga |
| D14 | Extensão do Chrome | Entra, como Fase 4 |
| D15 | Nota geral | Média ponderada das notas dos critérios, calculada pelo código |
| D16 | Distribuição da extensão | Zip no modo desenvolvedor, por enquanto |
| D17 | Metodologia padrão | Todo cliente já tem uma SDR e uma Closer, só leitura e duplicáveis, a partir do "[SDR] Script de Aplicação" e do "Método Rev [1CC] - OFICIAL" do sales-coach-ai, reescritas sem citar a Rev (10/12/2026). Substituem os critérios padrão de 6 e 7 itens |

## 5b. Ainda em aberto
Nada que trave a implementação. Adotado sem pergunta explícita: o token da extensão é gerado pelo cliente no portal.
