import {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useEffect,
} from "react";
import { mudancasDaLista } from "../lib/gravarLista";
import { supabase } from "../lib/supabase";
import { limparCacheDash } from "../lib/dashCache";
import { t, definirIdioma, idiomaSalvoLocal } from "../i18n";
import { sincronizarOrcamento } from "../lib/orcamentoSync";
import { useToast } from "../hooks/useToast";

const AppContext = createContext();
export { AppContext };

// ─── Cache local dos projetos (offline-first) ─────────────────────────────────
// Cache local só da lista leve (o que a home e as outras listas usam). Guardar o
// projeto inteiro passava de 9 MB, acima da cota do navegador, e a gravação falhava
// em silêncio. A chave antiga é apagada no primeiro carregamento.
const LS_KEY = "rl_projects_lista_v1";
const LS_KEY_ANTIGA = "rl_projects_v2";

// Colunas de projects_v2 que só a página do cliente usa. Ficam fora da lista
// (sbFetchLista) e chegam com o detalhe (sbFetchDetalhe), junto com as tabelas
// filhas. Coluna nova pequena que a home precise ler entra em LISTA_COLS.
const LISTA_COLS = [
  "id", "legacy_id", "company_name", "cnpj", "business_type", "segmento",
  "responsible_name", "responsible_role", "contract_model", "contract_payment_type",
  "contract_value", "contract_date", "client_since", "contract_duration_months", "plan_type", "billing_mode",
  "competitors", "has_sales_team", "digital_maturity", "upsell_potential", "upsell_notes",
  "other_people", "services", "services_data", "raio_x_file_url", "sla_file_url",
  "account_id", "status", "completed_steps", "created_at", "updated_at", "logo_url",
  "squad", "dashboard_url", "risk_level", "momento", "client_share_token", "churn_date",
  "clickup_folder_id", "clickup_list_id", "clickup_list_url", "clickup_chat_channel_id", "gchat_espaco", "gchat_espaco_nome",
  "meta_lab_budget", "meta_lab_audience_type",
].join(",");

// Chaves do projeto montado que dependem do detalhe: saem do cache local.
const CHAVES_DETALHE = [
  "links", "nps", "crm_data", "promessa", "kickoff", "precificacao", "mecanismo_unico",
  "debriefing", "matriz_objecao", "webinars", "roi_cenarios", "proposta_comercial",
  "planejamento_marketing", "observacoes", "regras_marca", "lp_central", "copy_aprovacoes", "metrica_formulario",
  "personas", "roiCalc", "roiResult", "roiCenarios", "ofertas", "ofertaData", "campaignPlan",
  "creatives", "googleAds", "landingPages", "resultados", "attachments", "bancoMidia",
  "brandFotos", "brandVideos", "brandKit", "observacoesMidia", "estrategia", "estrategiaV2",
  "npsMarcos", "crmData", "planejamentoMarketing", "mecanismoUnico", "regrasMarca",
  "lpCentral", "copyAprovacoes", "matrizObjecao", "propostaComercial", "produtos",
  "_completo",
];

// Chaves montadas a partir das tabelas filhas (o realtime de projects_v2 não as traz).
const CHAVES_RELACAO = [
  "personas", "roiCalc", "roiResult", "ofertas", "ofertaData", "campaignPlan", "creatives",
  "googleAds", "landingPages", "resultados", "attachments", "bancoMidia", "brandFotos",
  "brandVideos", "brandKit", "observacoesMidia", "estrategia", "estrategiaV2", "npsMarcos",
  "produtos",
];

function aliviar(p) {
  const leve = { ...p };
  for (const k of CHAVES_DETALHE) delete leve[k];
  return leve;
}

function loadFromStorage() {
  try {
    localStorage.removeItem(LS_KEY_ANTIGA);
    const raw = localStorage.getItem(LS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveToStorage(data) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(data.map(aliviar)));
  } catch { /* quota exceeded — ignorar */ }
}

// ─── Helpers de usuário ────────────────────────────────────────────────────────
function enrichUser(authUser) {
  if (!authUser) return null;
  const meta    = authUser.user_metadata || {};
  const appMeta = authUser.app_metadata  || {};
  return {
    id:     authUser.id,
    email:  authUser.email,
    name:   meta.name   || authUser.email.split("@")[0],
    avatar: meta.avatar || authUser.email.slice(0, 2).toUpperCase(),
    role:   appMeta.role || "member",
    // Acesso só ao VertaTask, só dos clientes de vertatask_acessos (migration 142).
    // A RLS é quem bloqueia de verdade; isto só esconde o resto da tela.
    restrito: appMeta.role === "vertatask",
  };
}

// ─── Normaliza `answers` de persona para { [id]: string[] } ────────────────────
// O PersonaCreator assume que cada resposta é um array de strings. Dados colados/
// importados podem chegar como string (texto com \n) — coagimos para array pra não
// quebrar o render (`.map`/`.some` de string derruba o módulo inteiro).
function normalizePersonaAnswers(answers) {
  if (!answers || typeof answers !== "object") return {};
  const out = {};
  for (const [key, value] of Object.entries(answers)) {
    if (Array.isArray(value)) {
      out[key] = value;
    } else if (typeof value === "string") {
      const parts = value.split("\n").map((s) => s.trim()).filter(Boolean);
      out[key] = parts.length ? parts : [""];
    } else if (value == null) {
      out[key] = [""];
    } else {
      out[key] = [String(value)];
    }
  }
  return out;
}

// ─── Monta objeto de projeto em memória a partir da row + relações ─────────────
// Expõe TANTO snake_case (DB) quanto camelCase (compat com componentes existentes)
function assembleProject(row, rel = {}) {
  const {
    rois        = [],
    personas    = [],
    ofertas     = [],
    campaigns   = [],
    criativos   = [],
    googleAds   = [],
    landingPages = [],
    bancoMidia  = null,
    estrategia  = null,
    estrategiaV2 = null,
    attachments = [],
    resultados  = [],
    produtos    = [],
    npsMarcos   = [],
  } = rel;

  const progress = Math.min(
    100,
    Math.round(
      ((row.completed_steps || []).filter((s) => ["roi", "strategy", "oferta"].includes(s)).length / 3) * 100,
    ),
  );

  // Ofertas Matadoras (várias por projeto). Aceita tanto a row bruta do DB
  // (answers + generated_content) quanto o objeto já montado (flat, vindo do
  // handler de realtime / localStorage).
  const ofertasList = [...ofertas]
    .sort((a, b) => new Date(a.created_at || a.createdAt || 0) - new Date(b.created_at || b.createdAt || 0))
    .map((o) => ({
      ...(typeof o.answers === "object" && o.answers !== null ? o.answers : o),
      id:             o.id,
      generatedOffer: o.generated_content ?? o.generatedOffer ?? null,
      createdAt:      o.created_at ?? o.createdAt ?? null,
    }));

  return {
    // ── Campos DB snake_case ────────────────────────────────────────────────
    ...row,
    completed_steps: row.completed_steps || [],
    services:        row.services        || [],
    competitors:     row.competitors     || [],
    other_people:    row.other_people    || [],

    // ── Aliases camelCase para compat com componentes existentes ───────────
    companyName:          row.company_name,
    businessType:         row.business_type,
    segmento:             row.segmento,
    responsibleName:      row.responsible_name,
    responsibleRole:      row.responsible_role,
    contractModel:        row.contract_model,
    contractPaymentType:  row.contract_payment_type,
    contractValue:        row.contract_value,
    contractDate:         row.contract_date,
    clientSince:          row.client_since || null,
    contractDurationMonths: row.contract_duration_months,
    planType:             row.plan_type,
    billingMode:          row.billing_mode,
    hasSalesTeam:         row.has_sales_team,
    digitalMaturity:      row.digital_maturity,
    upsellPotential:      row.upsell_potential,
    upsellNotes:          row.upsell_notes,
    observacoes:          row.observacoes,
    // Tom de voz e regras da marca: entra no topo de toda geração de IA
    regrasMarca:          row.regras_marca ?? "",
    otherPeople:          row.other_people || [],
    servicesData:         row.services_data,
    raioXFileName:        row.raio_x_file_url,
    slaFileName:          row.sla_file_url,
    logoUrl:              row.logo_url,
    dashboardUrl:         row.dashboard_url || null,
    clientShareToken:     row.client_share_token || null,
    squad:                row.squad || null,
    riskLevel:            row.risk_level || null,
    momento:              row.momento || null,
    churnDate:            row.churn_date || null,
    clickupFolderId:      row.clickup_folder_id || null,
    clickupListId:        row.clickup_list_id || null,
    clickupListUrl:       row.clickup_list_url || null,
    clickupChatChannelId: row.clickup_chat_channel_id || null,
    gchatEspaco:          row.gchat_espaco || null,
    gchatEspacoNome:      row.gchat_espaco_nome || null,
    accountId:            row.account_id,
    completedSteps:       row.completed_steps || [],
    createdAt:            row.created_at,
    progress,

    // ── Relações ────────────────────────────────────────────────────────────
    // Personas: mapear generated_content (DB) → generatedProfile (componente).
    // Normalizar `answers`: o PersonaCreator espera { [id]: string[] }, mas dados
    // importados/colados podem vir com valores string (texto com \n). Sem isso o
    // render quebra (`.map`/`.some` de string) e o módulo não carrega.
    personas: personas.map((p) => ({
      ...p,
      answers: normalizePersonaAnswers(p.answers),
      generatedProfile: p.generated_content ?? null,
    })),

    roiCalc: rois[0] ? {
      ...rois[0],
      // aliases camelCase com números — formato esperado pelo ROICalculator
      mediaOrcamento: rois[0].media_orcamento,
      custoMarketing: rois[0].custo_marketing,
      ticketMedio:    rois[0].ticket_medio,
      qtdCompras:     rois[0].qtd_compras,
      margemBruta:    rois[0].margem_bruta,
      roiDesejado:    rois[0].roi_desejado,
      taxaLead2MQL:   rois[0].taxa_lead_mql,
      taxaMQL2SQL:    rois[0].taxa_mql_sql,
      taxaSQL2Venda:  rois[0].taxa_sql_venda,
      benchmarkType:  rois[0].benchmark_type,
      // Funil de e-commerce (migration 166)
      funil:                 rois[0].funil || 'leads',
      // Funil de e-commerce sem carrinho (migration 168): Clique → Checkout → Pagamento → Compra
      taxaClique2Checkout:    rois[0].taxa_clique_checkout,
      taxaCheckout2Pagamento: rois[0].taxa_checkout_pagamento,
      taxaPagamento2Compra:   rois[0].taxa_pagamento_compra,
      // Sem a etapa de pagamento (migration 183): Clique → Checkout → Compra
      etapaPagamento:         rois[0].etapa_pagamento !== false,
      taxaCheckout2Compra:    rois[0].taxa_checkout_compra,
    } : null,
    roiResult:    rois[0]?.result ?? null,
    // Cenários extras de ROI (múltiplas calculadoras) — JSONB em projects_v2
    roiCenarios:  row.roi_cenarios ?? null,
    // Ofertas Matadoras: um projeto pode ter várias. `ofertas` é a lista completa
    // (ordenada da mais antiga p/ a mais nova) e `ofertaData` é a PRINCIPAL — a que
    // alimenta LP, criativos, estratégia e PDFs, que trabalham com uma oferta só.
    ofertas: ofertasList,
    ofertaData: ofertasList.find((o) => o.principal) || ofertasList[0] || null,
    campaignPlan: campaigns[0] ? {
      id:   campaigns[0].id,
      name: campaigns[0].name,
      ...(typeof campaigns[0].answers === 'object' && campaigns[0].answers !== null
        ? campaigns[0].answers
        : campaigns[0]),
    } : null,
    creatives: criativos.map((c) => {
      const a = (typeof c.answers === 'object' && c.answers !== null) ? c.answers : c
      return {
        ...a,
        id:      c.id,
        rating:  c.rating  ?? null,
        content: c.generated_content ?? c.content ?? null,
        // A data vinha sendo gravada em generated_at mas nunca lida de volta, então
        // createdAt voltava undefined (histórico mostrava "—" e a ordenação por data
        // não funcionava). generated_at cobre também os criativos antigos, gerados
        // antes de createdAt entrar no answers.
        createdAt: a.createdAt ?? c.generated_at ?? c.created_at ?? null,
      }
    }),
    googleAds: googleAds.map((g) => ({
      id:      g.id,
      rating:  g.rating  ?? null,
      ...(typeof g.answers === 'object' && g.answers !== null ? g.answers : g),
      content: g.generated_content ?? g.content ?? null,
    })),
    landingPages: landingPages.map((lp) => ({
      id:        lp.id,
      rating:    lp.rating ?? null,
      ...(typeof lp.answers === 'object' && lp.answers !== null ? lp.answers : {}),
      content:   lp.generated_content ?? lp.content ?? null,
      createdAt: lp.generated_at ?? lp.createdAt ?? null,
    })),
    // resultados: usa o campo JSONB `data` que preserva o objeto aninhado do componente
    resultados: resultados[0]?.data ?? {},
    attachments,

    // banco_midia: expõe tanto o objeto completo quanto aliases diretos
    bancoMidia,
    brandFotos:   bancoMidia?.photos       ?? [],
    brandVideos:  bancoMidia?.videos       ?? [],
    brandKit: bancoMidia ? {
      cores:          bancoMidia.color_palette  ?? [],
      logo:           bancoMidia.logo_url        ?? null, // path no Storage; BancoMidiaModule gera signed URL
      fontePrincipal: bancoMidia.fonte_principal ?? "",
      fonteSecundaria:bancoMidia.fonte_secundaria ?? "",
      fonteObs:       bancoMidia.fonte_obs        ?? "",
    } : null,
    observacoesMidia: bancoMidia?.observacoes ?? "",

    // estrategia
    estrategia:   estrategia
      ? { narrativa: estrategia.narrativa, updatedAt: estrategia.generated_at }
      : null,
    // meses_plano (snake_case no DB) → mesesPlano, que é o que EstrategiaV2Module lê
    estrategiaV2: estrategiaV2
      ? { ...estrategiaV2, mesesPlano: estrategiaV2.meses_plano ?? null }
      : null,

    // Links
    links: row.links || {},

    // NPS — marcos dinâmicos por cliente (tabelas nps_marcos/nps_respostas).
    // `nps` (JSONB) segue exposto só para leitura de dados antigos; a migration
    // 080 já copiou tudo para as tabelas e a coluna sai numa migration futura.
    nps: row.nps || null,
    npsMarcos: [...npsMarcos]
      .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
      .map((m) => ({
        id:        m.id,
        label:     m.label,
        descricao: m.descricao,
        ordem:     m.ordem,
        dueAt:     m.due_at,
        origem:    m.origem,
        respostas: (m.nps_respostas || [])
          .map((r) => ({
            id:          r.id,
            score:       r.score,
            name:        r.nome,
            email:       r.email,
            phone:       r.telefone,
            q2: r.q2, q3: r.q3, q4: r.q4, q5: r.q5, q6: r.q6,
            submittedAt: r.submitted_at,
          }))
          .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt)),
      })),

    // CRM
    crmData: row.crm_data ?? null,

    // Planejamento de Marketing
    planejamentoMarketing: row.planejamento_marketing ?? null,

    // Criação de Promessa
    promessa: row.promessa ?? null,

    // Kickoff (diagnóstico inicial)
    kickoff: row.kickoff ?? null,

    // Precificação (calculadora de preço de venda por item)
    precificacao: row.precificacao ?? null,

    // Mecanismo Único (playbook de diferenciação de negócio)
    mecanismoUnico: row.mecanismo_unico ?? null,

    // Debriefing (análise/rastreamento de criativos rodando)
    debriefing: row.debriefing ?? null,

    // Central de Landing Pages (banco de LPs do cliente)
    lpCentral: row.lp_central ?? null,

    // Levas de copy (Criativos com IA) enviadas pro cliente aprovar
    copyAprovacoes: row.copy_aprovacoes ?? null,

    // Matriz de objeção (tabela colaborativa de objeções de venda)
    matrizObjecao: row.matriz_objecao ?? null,

    // Webinars (ferramenta de construção de webinar por etapas)
    webinars: row.webinars ?? null,

    // Proposta Comercial (roteiro da ferramenta de Proposta Comercial)
    propostaComercial: row.proposta_comercial ?? null,

    // Lab. Meta Ads
    metaLabBudget:       row.meta_lab_budget       ?? null,
    metaLabAudienceType: row.meta_lab_audience_type ?? null,

    // Produtos / Serviços
    produtos: produtos.map((p) => ({
      id:      p.id,
      nome:    p.nome    || '',
      tipo:    p.tipo    || 'produto',
      answers: p.answers || {},
      summary: p.summary || null,
    })),
  };
}

// ─── Supabase: lista leve de todos os projetos ─────────────────────────────────
// Só as colunas da lista, sem tabelas filhas (~50 kB em vez de ~9 MB). O projeto
// sai sem `_completo`: a página do cliente chama `carregarDetalhe` antes de abrir.
async function sbFetchLista() {
  const { data: projects, error } = await supabase
    .from("projects_v2")
    .select(LISTA_COLS)
    .order("created_at", { ascending: false });

  if (error) { console.error("[Supabase] fetch projects_v2:", error.message); return null; }
  return projects.map((p) => assembleProject(p));
}

// ─── Supabase: um projeto inteiro (colunas pesadas + relações) ─────────────────
async function sbFetchDetalhe(id) {
  const filhas = (tabela, select = "*") => supabase.from(tabela).select(select).eq("project_id", id);
  const [
    { data: row, error },
    { data: rois },
    { data: personas },
    { data: ofertas },
    { data: campaigns },
    { data: criativos },
    { data: googleAds },
    { data: landingPages },
    { data: bancoMidia },
    { data: estrategia },
    { data: estrategiaV2 },
    { data: attachments },
    { data: resultados },
    { data: produtos },
    { data: npsMarcos },
  ] = await Promise.all([
    supabase.from("projects_v2").select("*").eq("id", id).maybeSingle(),
    filhas("roi_calculators"),
    filhas("personas").order("created_at", { ascending: true }),
    filhas("ofertas"),
    filhas("campaign_plans").order("created_at", { ascending: false }),
    filhas("criativos").order("created_at", { ascending: true }),
    filhas("google_ads").order("created_at", { ascending: true }),
    filhas("landing_pages").order("created_at", { ascending: true }),
    filhas("banco_midia"),
    filhas("estrategia"),
    filhas("estrategia_v2"),
    filhas("attachments").order("created_at", { ascending: true }),
    filhas("resultados"),
    filhas("produtos").order("created_at", { ascending: true }),
    // As respostas vêm aninhadas no marco — uma query em vez de duas
    filhas("nps_marcos", "*, nps_respostas(*)").order("ordem", { ascending: true }),
  ]);

  if (error) { console.error("[Supabase] fetch projeto:", error.message); return null; }
  if (!row) return null;
  return {
    ...assembleProject(row, {
      rois:         rois         || [],
      personas:     personas     || [],
      ofertas:      ofertas      || [],
      campaigns:    campaigns    || [],
      criativos:    criativos    || [],
      googleAds:    googleAds    || [],
      landingPages: landingPages || [],
      bancoMidia:   bancoMidia?.[0]   ?? null,
      estrategia:   estrategia?.[0]   ?? null,
      estrategiaV2: estrategiaV2?.[0] ?? null,
      attachments:  attachments  || [],
      resultados:   resultados   || [],
      produtos:     produtos     || [],
      npsMarcos:    npsMarcos    || [],
    }),
    _completo: true,
  };
}

// ─── Mapeamento patch → coluna projects_v2 ────────────────────────────────────
const PROJECT_FIELD_MAP = {
  // camelCase → snake_case
  companyName:         "company_name",
  businessType:        "business_type",
  segmento:            "segmento",
  responsibleName:     "responsible_name",
  responsibleRole:     "responsible_role",
  contractModel:       "contract_model",
  contractPaymentType: "contract_payment_type",
  contractValue:       "contract_value",
  contractDate:        "contract_date",
  clientSince:         "client_since",
  contractDurationMonths: "contract_duration_months",
  planType:            "plan_type",
  billingMode:         "billing_mode",
  competitors:         "competitors",
  hasSalesTeam:        "has_sales_team",
  digitalMaturity:     "digital_maturity",
  upsellPotential:     "upsell_potential",
  upsellNotes:         "upsell_notes",
  observacoes:         "observacoes",
  regrasMarca:         "regras_marca",
  otherPeople:         "other_people",
  services:            "services",
  servicesData:        "services_data",
  raioXFileName:       "raio_x_file_url",
  slaFileName:         "sla_file_url",
  logoUrl:             "logo_url",
  dashboardUrl:        "dashboard_url",
  clientShareToken:    "client_share_token",
  squad:               "squad",
  status:              "status",
  riskLevel:           "risk_level",
  momento:             "momento",
  churnDate:           "churn_date",
  churn_date:          "churn_date",
  clickupFolderId:     "clickup_folder_id",
  clickupListId:       "clickup_list_id",
  clickupListUrl:      "clickup_list_url",
  clickupChatChannelId: "clickup_chat_channel_id",
  gchatEspaco:         "gchat_espaco",
  gchatEspacoNome:     "gchat_espaco_nome",
  clickup_folder_id:   "clickup_folder_id",
  clickup_list_id:     "clickup_list_id",
  clickup_list_url:    "clickup_list_url",
  clickup_chat_channel_id: "clickup_chat_channel_id",
  completedSteps:      "completed_steps",
  // snake_case passthrough (quando NewOnboarding já envia snake_case)
  company_name:         "company_name",
  business_type:        "business_type",
  responsible_name:     "responsible_name",
  responsible_role:     "responsible_role",
  contract_model:       "contract_model",
  contract_payment_type:"contract_payment_type",
  contract_value:       "contract_value",
  contract_date:        "contract_date",
  client_since:         "client_since",
  contract_duration_months: "contract_duration_months",
  plan_type:            "plan_type",
  billing_mode:         "billing_mode",
  has_sales_team:       "has_sales_team",
  digital_maturity:     "digital_maturity",
  upsell_potential:     "upsell_potential",
  upsell_notes:         "upsell_notes",
  other_people:         "other_people",
  services_data:        "services_data",
  raio_x_file_url:      "raio_x_file_url",
  sla_file_url:         "sla_file_url",
  logo_url:             "logo_url",
  completed_steps:      "completed_steps",
  account_id:           "account_id",
  cnpj:                 "cnpj",
  links:                "links",
  nps:                  "nps",
  crmData:              "crm_data",
  planejamentoMarketing:"planejamento_marketing",
  metaLabBudget:        "meta_lab_budget",
  metaLabAudienceType:  "meta_lab_audience_type",
  promessa:             "promessa",
  kickoff:              "kickoff",
  precificacao:         "precificacao",
  mecanismoUnico:       "mecanismo_unico",
  debriefing:           "debriefing",
  lpCentral:            "lp_central",
  copyAprovacoes:       "copy_aprovacoes",
  matrizObjecao:        "matriz_objecao",
  webinars:             "webinars",
  roiCenarios:          "roi_cenarios",
  propostaComercial:    "proposta_comercial",
};

// Colunas não-textuais de projects_v2 (date / numeric / smallint). O formulário
// envia string vazia ('') quando o campo fica em branco, o que o Postgres
// rejeita ("invalid input syntax for type ..."), abortando o UPDATE inteiro
// — inclusive o contract_value. Para essas colunas, '' precisa virar null.
const EMPTY_TO_NULL_COLS = new Set([
  "contract_date",   // date
  "client_since",    // date
  "churn_date",      // date
  "contract_value",  // numeric
  "meta_lab_budget", // numeric
  "digital_maturity",// smallint
  "contract_duration_months", // smallint
  "plan_type",       // check ('programa' | 'plano')
  "billing_mode",    // check ('pre_pago' | 'pos_pago')
]);

// Normaliza '' → null para colunas não-textuais; demais valores passam direto.
const normalizeCol = (col, val) =>
  EMPTY_TO_NULL_COLS.has(col) && val === "" ? null : val;

// Colunas JSONB que o link do cliente também grava (aprovação de anúncio, LP e copy pelas
// funções /api; o CRM pelo /crm/:token). Um patch com uma delas só grava se a linha ainda estiver
// na versão (`updated_at`) que esta aba conhece; senão a aprovação do cliente voltaria a "pendente"
// e o lead que ele cadastrou sumiria.
const JSONB_CONCORRENTES = ["debriefing", "lp_central", "copy_aprovacoes", "crm_data"];

// Tabelas filhas em lista: o patch traz o array inteiro.
const LISTAS_FILHAS = ["personas", "ofertas", "creatives", "googleAds", "landingPages", "produtos", "attachments"];

// Item novo sem id ganha um aqui, antes de entrar no estado: a tela e o banco ficam com o
// mesmo id e o próximo save atualiza a linha em vez de criar outra.
function comIds(patch) {
  let novo = patch;
  for (const k of LISTAS_FILHAS) {
    const lista = patch[k];
    if (!Array.isArray(lista) || lista.every((x) => x?.id)) continue;
    if (novo === patch) novo = { ...patch };
    novo[k] = lista.map((x) => (x && !x.id ? { ...x, id: crypto.randomUUID() } : x));
  }
  return novo;
}

// Grava a lista de uma tabela filha sem apagar o que outra aba criou: upsert por id e
// apaga só os ids que estavam na versão de onde esta edição partiu (`antes`) e saíram
// da lista. Até 04/12/2026 era delete de tudo + insert da cópia local, que apagava o
// que um colega tinha criado depois de esta aba abrir e, se o insert falhasse, deixava
// o projeto sem nada. `created_at` segue a ordem do array, que é a ordem da leitura.
async function gravarLista(tabela, id, lista, antes, erros, mapear) {
  // Só o que mudou desde a versão de onde a edição partiu (`antes`): o item que um colega editou
  // nesse meio tempo e esta aba não tocou fica como está no banco (`mudancasDaLista`).
  const { novos, alterados, apagar } = mudancasDaLista(lista.map(mapear), Array.isArray(antes) ? antes.map(mapear) : null);
  const t0 = Date.now();
  const comOrdem = novos.map((r, i) => ({ ...r, created_at: new Date(t0 + i).toISOString() }));
  for (const lote of [comOrdem, alterados]) {
    if (!lote.length) continue;
    const { error } = await supabase.from(tabela).upsert(lote, { onConflict: "id" });
    if (error) { erros.push(`${tabela}: ${error.message}`); return; }
  }
  if (apagar.length) {
    const { error } = await supabase.from(tabela).delete().eq("project_id", id).in("id", apagar);
    if (error) erros.push(`${tabela}: ${error.message}`);
  }
}

// O updated_at mais recente de dois (o da última gravação desta aba e o do estado, que o
// realtime e a carga do detalhe atualizam). Devolve a string original: o filtro é exato.
const maisNova = (a, b) => (!a ? b : !b ? a : Date.parse(a) >= Date.parse(b) ? a : b);

// ─── Supabase: update roteado por tabela ──────────────────────────────────────
// `antes` = o projeto de onde esta leva de edições partiu; `versao` = o updated_at da
// linha que esta aba conhece. Devolve { blocked } ou { versao, conflito, erros }.
async function sbUpdateProjectV2(id, patch, antes = {}, versao = null) {
  const erros = [];
  let conflito = null;
  let versaoNova = null;

  // ── 1. Campos da tabela projects_v2 ────────────────────────────────────────
  const projectCols = {};
  for (const [key, val] of Object.entries(patch)) {
    const col = PROJECT_FIELD_MAP[key];
    if (!col) continue;
    projectCols[col] = normalizeCol(col, val);
  }
  // progress é derivado — não persiste
  if (Object.keys(projectCols).length > 0) {
    const guardar = !!versao && JSONB_CONCORRENTES.some((c) => c in projectCols);
    let q = supabase.from("projects_v2").update(projectCols).eq("id", id);
    if (guardar) q = q.eq("updated_at", versao);
    const { data, error } = await q.select("id, updated_at");
    if (error) {
      // Erro no banco (ex.: dado inválido) — reverte o estado local em vez de
      // manter uma alteração que não foi persistida (o "save fantasma").
      console.error("[Supabase] update projects_v2:", error.message);
      return { blocked: true };
    }
    if (data && data.length === 0) {
      if (!guardar) return { blocked: true };
      // Alguém (o cliente pelo link, ou outra aba) mudou a linha depois da versão que esta
      // aba conhece. Grava o resto do patch e fica com o JSONB do banco.
      const { data: atual } = await supabase
        .from("projects_v2").select(`updated_at, ${JSONB_CONCORRENTES.join(", ")}`).eq("id", id).maybeSingle();
      if (!atual) return { blocked: true };
      const resto = Object.fromEntries(Object.entries(projectCols).filter(([c]) => !JSONB_CONCORRENTES.includes(c)));
      versaoNova = atual.updated_at;
      if (Object.keys(resto).length) {
        const r2 = await supabase.from("projects_v2").update(resto).eq("id", id).select("updated_at");
        if (r2.error || !r2.data?.length) return { blocked: true };
        versaoNova = r2.data[0].updated_at;
      }
      conflito = atual;
    } else {
      versaoNova = data?.[0]?.updated_at ?? null;
    }
  }

  // ── 2. ROI Calculator ────────────────────────────────────────────────────
  if (patch.roiCalc !== undefined) {
    const roi = patch.roiCalc || {};
    // Reaproveita a linha existente do projeto em vez de criar uma nova a cada
    // save — antes, roiCalc não carregava id e o upsert gerava um UUID novo
    // sempre, acumulando dezenas de linhas por projeto.
    let roiId = roi.id;
    if (!roiId) {
      const { data: existing } = await supabase
        .from("roi_calculators")
        .select("id")
        .eq("project_id", id)
        .order("created_at", { ascending: false })
        .limit(1);
      roiId = existing?.[0]?.id || crypto.randomUUID();
    }
    const { error } = await supabase.from("roi_calculators").upsert({
      id:             roiId,
      project_id:     id,
      name:           roi.name           || "Principal",
      media_orcamento:roi.mediaOrcamento  ?? roi.media_orcamento  ?? null,
      custo_marketing:roi.custoMarketing  ?? roi.custo_marketing  ?? null,
      ticket_medio:   roi.ticketMedio     ?? roi.ticket_medio     ?? null,
      qtd_compras:    roi.qtdCompras      ?? roi.qtd_compras      ?? null,
      margem_bruta:   roi.margemBruta     ?? roi.margem_bruta     ?? null,
      roi_desejado:   roi.roiDesejado     ?? roi.roi_desejado     ?? null,
      taxa_lead_mql:  roi.taxaLead2MQL    ?? roi.taxaLeadMql     ?? roi.taxa_lead_mql    ?? null,
      taxa_mql_sql:   roi.taxaMQL2SQL     ?? roi.taxaMqlSql      ?? roi.taxa_mql_sql     ?? null,
      taxa_sql_venda: roi.taxaSQL2Venda   ?? roi.taxaSqlVenda    ?? roi.taxa_sql_venda   ?? null,
      benchmark_type: roi.benchmarkType   ?? roi.benchmark_type   ?? null,
      funil:          roi.funil === 'ecommerce' ? 'ecommerce' : 'leads',
      taxa_clique_checkout:    roi.taxaClique2Checkout    ?? roi.taxa_clique_checkout    ?? null,
      taxa_checkout_pagamento: roi.taxaCheckout2Pagamento ?? roi.taxa_checkout_pagamento ?? null,
      taxa_pagamento_compra:   roi.taxaPagamento2Compra   ?? roi.taxa_pagamento_compra   ?? null,
      etapa_pagamento:         (roi.etapaPagamento ?? roi.etapa_pagamento) !== false,
      taxa_checkout_compra:    roi.taxaCheckout2Compra    ?? roi.taxa_checkout_compra    ?? null,
      result:         patch.roiResult     ?? roi.result           ?? null,
    }, { onConflict: "id" });
    if (error) erros.push(`roi_calculators: ${error.message}`);
  }

  // ── 3. Personas ─────────────────────────────────────────────────────────
  if (patch.personas !== undefined) {
    const lista = Array.isArray(patch.personas) ? patch.personas : [];
    await gravarLista("personas", id, lista, antes.personas, erros, (p) => ({
      id:               p.id,
      project_id:       id,
      name:             p.name             || "Persona",
      answers:          p.answers          || {},
      generated_content:p.generatedProfile  ?? p.generatedContent ?? p.generated_content ?? null,
      generated_at:     p.generatedAt      ?? p.generated_at      ?? null,
    }));
  }

  // ── 4. Ofertas ───────────────────────────────────────────────────────────
  // Um projeto pode ter várias Ofertas Matadoras. O patch traz a lista inteira:
  // dá upsert por `id` e apaga as que saíram da lista (nunca delete+insert, que
  // perderia o created_at usado para ordenar as abas do módulo).
  if (patch.ofertas !== undefined) {
    const list = Array.isArray(patch.ofertas) ? patch.ofertas : [];
    const rows = list.map((o, i) => {
      const {
        id: _id, generatedOffer, generatedContent, generated_content,
        generatedAt, generated_at, createdAt, created_at, answers: _a,
        ...campos
      } = o;
      return {
        id:               o.id || crypto.randomUUID(),
        project_id:       id,
        answers:          (typeof _a === "object" && _a !== null) ? _a : campos,
        generated_content:generatedOffer ?? generatedContent ?? generated_content ?? null,
        generated_at:     generatedAt    ?? generated_at    ?? null,
        created_at:       createdAt      ?? created_at      ?? new Date(Date.now() + i).toISOString(),
      };
    });

    // Upsert antes; depois apaga só as que saíram da lista desta aba (não as que outra
    // aba criou depois). Se o upsert falhar, nada é apagado.
    const { error } = rows.length
      ? await supabase.from("ofertas").upsert(rows, { onConflict: "id" })
      : { error: null };
    if (error) erros.push(`ofertas: ${error.message}`);
    else {
      const ficam = new Set(rows.map((r) => r.id));
      const sairam = (antes.ofertas || []).map((o) => o?.id).filter((x) => x && !ficam.has(x));
      if (sairam.length) {
        const { error: delErr } = await supabase.from("ofertas").delete().eq("project_id", id).in("id", sairam);
        if (delErr) erros.push(`ofertas: ${delErr.message}`);
      }
    }
  }

  // Compat: patch com uma oferta só (ofertaData). Atualiza a linha pelo id —
  // sem id, cai na oferta mais antiga do projeto para não duplicar registro.
  if (patch.ofertaData !== undefined) {
    const oferta = patch.ofertaData || {};
    let ofertaId = oferta.id;
    if (!ofertaId) {
      const { data: existing } = await supabase
        .from("ofertas")
        .select("id")
        .eq("project_id", id)
        .order("created_at", { ascending: true })
        .limit(1);
      ofertaId = existing?.[0]?.id || crypto.randomUUID();
    }
    const { error } = await supabase.from("ofertas").upsert({
      id:               ofertaId,
      project_id:       id,
      answers:          oferta.answers || oferta,
      generated_content:oferta.generatedOffer ?? oferta.generatedContent ?? oferta.generated_content ?? null,
      generated_at:     oferta.generatedAt    ?? oferta.generated_at    ?? null,
    }, { onConflict: "id" });
    if (error) erros.push(`ofertas: ${error.message}`);
  }

  // ── 5. Campaign plan ─────────────────────────────────────────────────────
  // Uma linha por projeto: regrava a mais recente e só depois apaga as outras (antes o
  // delete vinha primeiro e um insert que falhasse deixava o projeto sem plano).
  if (patch.campaignPlan !== undefined) {
    const plan = patch.campaignPlan || {};
    const hasContent = (plan.orcamentoTotal > 0) || (plan.totalBudget > 0) || (Array.isArray(plan.channels) && plan.channels.length > 0) || (Array.isArray(plan.accounts) && plan.accounts.length > 0);
    const { data: atuais } = await supabase
      .from("campaign_plans").select("id").eq("project_id", id).order("created_at", { ascending: false });
    const planId = atuais?.[0]?.id || crypto.randomUUID();
    let manter = null;
    if (hasContent) {
      const { id: _planId, ...answers } = plan;
      const { error } = await supabase.from("campaign_plans").upsert({
        id:         planId,
        project_id: id,
        name:       plan.name || "Principal",
        answers,
      }, { onConflict: "id" });
      if (error) erros.push(`campaign_plans: ${error.message}`);
      else manter = planId;
    }
    if (!hasContent || manter) {
      let del = supabase.from("campaign_plans").delete().eq("project_id", id);
      if (manter) del = del.neq("id", manter);
      const { error } = await del;
      if (error) erros.push(`campaign_plans: ${error.message}`);
    }
  }

  // ── 6. Criativos ─────────────────────────────────────────────────────────
  if (patch.creatives !== undefined) {
    const lista = Array.isArray(patch.creatives) ? patch.creatives : [];
    {
      await gravarLista("criativos", id, lista, antes.creatives, erros,
        (c) => {
          // answers é JSONB: guarda tudo que descreve a geração menos o conteúdo
          // (que vai em generated_content) e os campos que têm coluna própria.
          // Antes só 6 campos eram gravados — type, mode, createdAt, nível e
          // escopo se perdiam no reload, o que fazia todo criativo voltar como
          // "Estático" e sem data.
          // id/content/rating têm coluna própria — fora do answers, senão o
          // spread da leitura sobrescreveria o id da linha.
          const { id: _id, content: _content, rating: _rating, ...answers } = c
          return {
            id:               c.id,
            project_id:       id,
            answers,
            generated_content:c.content       ?? null,
            rating:           c.rating        ?? null,
            generated_at:     c.createdAt     ?? null,
          }
        },
      );
    }
  }

  // ── 7. Google Ads ────────────────────────────────────────────────────────
  if (patch.googleAds !== undefined) {
    const lista = Array.isArray(patch.googleAds) ? patch.googleAds : [];
    {
      await gravarLista("google_ads", id, lista, antes.googleAds, erros,
        (g) => ({
          id:               g.id,
          project_id:       id,
          answers:          { campaignTypes: g.campaignTypes, keywordGroups: g.keywordGroups ?? [], isDraft: g.isDraft ?? false, customNote: g.customNote ?? '' },
          generated_content:g.content    ?? null,
          rating:           g.rating     ?? null,
          generated_at:     g.createdAt  ?? null,
        }),
      );
    }
  }

  // ── 8. Landing Pages ─────────────────────────────────────────────────────
  if (patch.landingPages !== undefined) {
    const lista = Array.isArray(patch.landingPages) ? patch.landingPages : [];
    {
      await gravarLista("landing_pages", id, lista, antes.landingPages, erros,
        (lp) => ({
          id:               lp.id,
          project_id:       id,
          answers:          {
            name:             lp.name             ?? null,
            customNote:       lp.customNote       ?? '',
            productId:        lp.productId        ?? null,
            productName:      lp.productName      ?? null,
            personaId:        lp.personaId        ?? null,
            personaName:      lp.personaName      ?? null,
            ofertaGomNum:     lp.ofertaGomNum     ?? null,
            ofertaText:       lp.ofertaText       ?? null,
            wireframeType:    lp.wireframeType    ?? null,
            wireframeContent: lp.wireframeContent ?? null,
          },
          generated_content:lp.content     ?? lp.generatedContent ?? null,
          rating:           lp.rating      ?? null,
          generated_at:     lp.createdAt   ?? lp.generated_at     ?? null,
        }),
      );
    }
  }

  // ── 9. Banco de Mídia ────────────────────────────────────────────────────
  const bmFields = {};
  if (patch.brandFotos  !== undefined) bmFields.photos = patch.brandFotos;
  if (patch.brandVideos !== undefined) bmFields.videos = patch.brandVideos;
  if (patch.brandKit) {
    const kit = patch.brandKit;
    if (kit.cores           !== undefined) bmFields.color_palette   = kit.cores;
    if (kit.logo            !== undefined) bmFields.logo_url        = kit.logo;
    if (kit.fontePrincipal  !== undefined) bmFields.fonte_principal = kit.fontePrincipal;
    if (kit.fonteSecundaria !== undefined) bmFields.fonte_secundaria= kit.fonteSecundaria;
    if (kit.fonteObs        !== undefined) bmFields.fonte_obs       = kit.fonteObs;
  }
  if (patch.observacoesMidia !== undefined) bmFields.observacoes = patch.observacoesMidia;
  if (Object.keys(bmFields).length > 0) {
    const { error } = await supabase.from("banco_midia").upsert(
      { project_id: id, ...bmFields },
      { onConflict: "project_id" },
    );
    if (error) erros.push(`banco_midia: ${error.message}`);
  }

  // ── 10. Estratégia ───────────────────────────────────────────────────────
  if (patch.estrategia !== undefined) {
    const narrativa = typeof patch.estrategia === "string"
      ? patch.estrategia
      : patch.estrategia?.narrativa ?? null;
    const { error } = await supabase.from("estrategia").upsert(
      { project_id: id, narrativa, generated_at: new Date().toISOString() },
      { onConflict: "project_id" },
    );
    if (error) erros.push(`estrategia: ${error.message}`);
  }

  // ── 11. Estratégia V2 ────────────────────────────────────────────────────
  if (patch.estrategiaV2 !== undefined) {
    const ev2 = patch.estrategiaV2 || {};
    const { error } = await supabase.from("estrategia_v2").upsert(
      {
        project_id:  id,
        problemas:   ev2.problemas    || [],
        swot:        ev2.swot         || {},
        concorrentes:ev2.concorrentes || [],
        riscos:      ev2.riscos       || [],
        funis:       ev2.funis        || [],
        // só envia quando vier no patch, para não zerar o que já está salvo
        ...(ev2.mesesPlano !== undefined && { meses_plano: ev2.mesesPlano }),
      },
      { onConflict: "project_id" },
    );
    if (error) erros.push(`estrategia_v2: ${error.message}`);
  }

  // ── 12. Resultados ───────────────────────────────────────────────────────────
  if (patch.resultados !== undefined) {
    const { error } = await supabase.from("resultados").upsert(
      { project_id: id, period: "1900-01-01", data: patch.resultados },
      { onConflict: "project_id,period" },
    );
    if (error) erros.push(`resultados: ${error.message}`);
  }

  // ── 13. Produtos / Serviços ───────────────────────────────────────────────
  // O id é o do produto (antes era um UUID novo a cada save, e LPs e criativos que
  // guardam o productId perdiam o produto ao recarregar).
  if (patch.produtos !== undefined) {
    const lista = Array.isArray(patch.produtos) ? patch.produtos : [];
    await gravarLista("produtos", id, lista, antes.produtos, erros, (p) => ({
      id:         p.id,
      project_id: id,
      nome:       p.nome    || '',
      tipo:       p.tipo    || 'produto',
      answers:    p.answers || {},
      summary:    p.summary || null,
    }));
  }

  // ── 14. Attachments (base64 por enquanto; storage_path nullable até Phase 5) ──
  if (patch.attachments !== undefined) {
    const valido = (a) => a.name && a.size && a.type;
    const lista = (Array.isArray(patch.attachments) ? patch.attachments : []).filter(valido);
    const base = Array.isArray(antes.attachments) ? antes.attachments.filter(valido) : antes.attachments;
    await gravarLista("attachments", id, lista, base, erros, (a) => ({
      id:           a.id,
      project_id:   id,
      name:         a.name,
      size:         a.size,
      type:         a.type,
      storage_path: a.storage_path ?? null,
      uploaded_at:  a.uploadedAt ?? a.uploaded_at ?? null,
    }));
  }

  // ── 13. Resultados (TODO Phase 5: ResultadosModule devolverá array de rows) ──
  // Por enquanto não persiste: a estrutura legada (nested object) não mapeia
  // diretamente para a tabela normalizada. Será tratado em Phase 5.

  for (const e of erros) console.error("[Supabase]", e);
  return { blocked: false, versao: versaoNova, conflito, erros };
}

async function sbDeleteProject(id) {
  const { error } = await supabase.from("projects_v2").delete().eq("id", id);
  if (error) console.error("[Supabase] delete projects_v2:", error.message);
}

async function syncProfileIfExists(authUser) {
  if (!supabase || !authUser) return false;
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", authUser.id)
    .maybeSingle();
  if (error) { console.error("[Supabase] profile check:", error.message); return false; }
  if (!data) return false;
  const profile = enrichUser(authUser);
  await supabase.from("profiles").update({
    name:   profile.name,
    email:  profile.email,
    avatar: profile.avatar,
  }).eq("id", profile.id);
  return true;
}

// ─── Provider ─────────────────────────────────────────────────────────────────
export function AppProvider({ children }) {
  // ── Auth ──────────────────────────────────────────────────────────────────
  const [user, setUser]             = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError]   = useState(null);

  // ── Projects ──────────────────────────────────────────────────────────────
  const [projects, setProjects] = useState(loadFromStorage);

  const [loadingProjects, setLoadingProjects] = useState(true);
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved'
  const pendingWrites    = useRef(0);
  const upsertTimers     = useRef({});
  const saveStatusTimer  = useRef(null);
  // Gravação por projeto: patches acumulados durante o debounce (antes só o último ia
  // para o banco), o projeto de onde a leva partiu, a fila (uma gravação por vez, na
  // ordem) e o updated_at mais recente que esta aba conhece.
  const patchesPendentes = useRef({});
  const basePendente     = useRef({});
  const filaGravacao     = useRef({});
  const versoes          = useRef({});
  const { toast: avisoGravacao, showToast: avisarGravacao } = useToast();

  // ── Team members ──────────────────────────────────────────────────────────
  const [teamMembers, setTeamMembers] = useState([]);

  // ── Squads ────────────────────────────────────────────────────────────────
  const [squads, setSquads] = useState([]);

  // ── Auth session restore + listener ───────────────────────────────────────
  useEffect(() => {

    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(enrichUser(session?.user ?? null));
      setLoadingAuth(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        // Sessão de recovery não deve conceder acesso à plataforma.
        // A página /reset-password gerencia essa sessão de forma independente.
        return;
      }
      // Sessão encerrada por qualquer caminho (Sair, token revogado, outra aba):
      // o cache do Dashboard de Tráfego vai junto.
      if (event === "SIGNED_OUT") limparCacheDash().catch(() => {});
      if (event === "SIGNED_IN" && session?.user) {
        syncProfileIfExists(session.user).then((exists) => {
          if (!exists) {
            supabase.auth.signOut();
            setAuthError(t('login.naoAutorizado'));
          } else {
            setAuthError(null);
            setUser(enrichUser(session.user));
          }
        });
      } else {
        setUser(enrichUser(session?.user ?? null));
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // ── Cloud sync — re-executa quando usuário muda (login/logout) ───────────
  useEffect(() => {
    if (!user) {
      setProjects([]);
      saveToStorage([]);
      setLoadingProjects(false);
      return;
    }

    setLoadingProjects(true);
    sbFetchLista()
      .then((rows) => {
        if (rows !== null) {
          setProjects((prev) => {
            // Projeto cujo detalhe já chegou (ex.: /cliente/:id aberto direto) fica inteiro.
            const completos = new Map(prev.filter((p) => p._completo).map((p) => [p.id, p]));
            const updated = rows.map((r) => completos.get(r.id) || r);
            saveToStorage(updated);
            return updated;
          });
        }
      })
      .catch((err) => console.error("Erro ao carregar projetos:", err))
      .finally(() => setLoadingProjects(false));

    supabase
      .from("profiles")
      .select("*")
      .eq("disabled", false)
      .then(({ data, error }) => {
        if (error) { console.error("Erro ao carregar membros:", error); return; }
        if (data) setTeamMembers(data.map((p) => ({ ...p, clickupUserId: p.clickup_user_id })));
      });

    supabase
      .from("squads")
      .select("*")
      .order("created_at")
      .then(({ data, error }) => {
        if (error) { console.error("Erro ao carregar squads:", error); return; }
        if (data) setSquads(data.map(s => ({
          ...s,
          monthlyCost:           s.monthly_cost,
          isTest:                !!s.is_test,
          departmentAssignments: s.department_assignments || {},
        })));
      });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Real-time subscription (projects_v2) ──────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel("projects-v2-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "projects_v2" },
        ({ new: row }) => {
          const project = assembleProject(row);
          setProjects((prev) => {
            if (prev.some((p) => p.id === row.id)) return prev; // eco do addProject desta aba
            const updated = [project, ...prev];
            saveToStorage(updated);
            return updated;
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "projects_v2" },
        ({ new: row, errors }) => {
          // Linha acima de 1 MB: o Supabase manda só os campos pequenos e avisa em `errors`.
          // Aplicar isso zeraria debriefing e links do cliente aberto (e a próxima gravação
          // passaria pela trava de versão com a Central vazia).
          if (errors?.length) return;
          setProjects((prev) => {
            const updated = prev.map((p) => {
              if (p.id !== row.id) return p;
              // O realtime só traz a row de projects_v2: as relações (tabelas filhas)
              // ficam como estavam. Antes elas eram remontadas a partir do objeto já
              // montado, o que zerava `resultados` e `npsMarcos` a cada UPDATE.
              const rel = {};
              for (const k of CHAVES_RELACAO) if (k in p) rel[k] = p[k];
              // O que esta aba ainda não gravou (debounce) fica por cima do evento: antes o eco
              // da leva anterior devolvia o campo ao texto velho enquanto a pessoa digitava, e
              // enquanto gravava qualquer cliente os eventos dos outros eram jogados fora.
              return { ...assembleProject(row), ...rel, ...(patchesPendentes.current[row.id] || {}), _completo: p._completo };
            });
            saveToStorage(updated);
            return updated;
          });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "projects_v2" },
        ({ old: row }) => {
          setProjects((prev) => {
            const updated = prev.filter((p) => p.id !== row.id);
            saveToStorage(updated);
            return updated;
          });
        },
      )
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, []);

  // Edição no debounce (1 s) ou gravação em curso: fechar a aba perderia a mudança sem aviso.
  useEffect(() => {
    const avisa = (e) => {
      if (Object.keys(patchesPendentes.current).length || pendingWrites.current > 0) { e.preventDefault(); e.returnValue = ""; }
    };
    window.addEventListener("beforeunload", avisa);
    return () => window.removeEventListener("beforeunload", avisa);
  }, []);

  // ── Auth actions ──────────────────────────────────────────────────────────
  const login = useCallback(async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, error: error.message };
    return { ok: true, user: enrichUser(data.user) };
  }, []);

  // ── Idioma da interface (profiles.idioma, migration 130) ──────────────────
  // No login, o que está no perfil vale sobre o do navegador. Perfil sem idioma
  // e navegador com escolha salva: copia a escolha para o perfil.
  const userId = user?.id;
  useEffect(() => {
    if (!supabase || !userId) return;
    let vivo = true;
    supabase
      .from("profiles")
      .select("idioma")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!vivo || error || !data) return;
        if (data.idioma) definirIdioma(data.idioma);
        else if (idiomaSalvoLocal()) {
          supabase.from("profiles").update({ idioma: idiomaSalvoLocal() }).eq("id", userId)
            .then(({ error: e }) => { if (e) console.error("[Supabase] idioma:", e.message); });
        }
      });
    return () => { vivo = false; };
  }, [userId]);

  // Troca pelo menu do avatar: aplica na hora e grava no perfil.
  const mudarIdioma = useCallback(async (id) => {
    definirIdioma(id);
    if (!supabase || !userId) return;
    const { error } = await supabase.from("profiles").update({ idioma: id }).eq("id", userId);
    if (error) console.error("[Supabase] idioma:", error.message);
  }, [userId]);

  const logout = useCallback(async () => {
    localStorage.removeItem(LS_KEY);
    // Linhas de anúncio guardadas pelo Dashboard de Tráfego (IndexedDB).
    await limparCacheDash().catch(() => {});
    if (supabase) await supabase.auth.signOut();
  }, []);

  const loginWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }, []);

  // ── CRUD ──────────────────────────────────────────────────────────────────
  const addProject = useCallback(
    async (data) => {
      const id  = data.id || crypto.randomUUID();
      const now = new Date().toISOString();

      // Aceita tanto snake_case (NewOnboarding atualizado) quanto camelCase (legado)
      const row = {
        id,
        legacy_id:             null,
        company_name:          data.company_name          ?? data.companyName          ?? "",
        cnpj:                  data.cnpj                  ?? null,
        business_type:         data.business_type         ?? data.businessType         ?? "",
        segmento:              data.segmento              ?? null,
        responsible_name:      data.responsible_name      ?? data.responsibleName      ?? "",
        responsible_role:      data.responsible_role      ?? data.responsibleRole      ?? null,
        contract_model:        data.contract_model        ?? data.contractModel        ?? "",
        contract_payment_type: data.contract_payment_type ?? data.contractPaymentType  ?? null,
        contract_value:        normalizeCol("contract_value",   data.contract_value   ?? data.contractValue   ?? null),
        contract_date:         normalizeCol("contract_date",    data.contract_date    ?? data.contractDate    ?? null),
        contract_duration_months: normalizeCol("contract_duration_months", data.contract_duration_months ?? data.contractDurationMonths ?? null),
        plan_type:             normalizeCol("plan_type",    data.plan_type    ?? data.planType    ?? null),
        billing_mode:          normalizeCol("billing_mode", data.billing_mode ?? data.billingMode ?? null),
        competitors:           data.competitors           ?? [],
        has_sales_team:        data.has_sales_team        ?? data.hasSalesTeam         ?? null,
        digital_maturity:      normalizeCol("digital_maturity", data.digital_maturity ?? data.digitalMaturity ?? null),
        upsell_potential:      data.upsell_potential      ?? data.upsellPotential      ?? null,
        upsell_notes:          data.upsell_notes          ?? data.upsellNotes          ?? null,
        other_people:          data.other_people          ?? data.otherPeople          ?? [],
        services:              data.services              ?? [],
        services_data:         data.services_data         ?? data.servicesData         ?? null,
        raio_x_file_url:       data.raio_x_file_url       ?? data.raioXFileName        ?? null,
        sla_file_url:          data.sla_file_url          ?? data.slaFileName          ?? null,
        squad:                 data.squad                 ?? null,
        account_id:            user?.id,
        status:                "onboarding",
        completed_steps:       [],
        created_at:            now,
        updated_at:            now,
      };

      // Projeto novo não tem nada nas tabelas filhas: já nasce completo.
      const project = { ...assembleProject(row), _completo: true };

      setProjects((prev) => {
        const updated = [project, ...prev];
        saveToStorage(updated);
        return updated;
      });

      // Espera o banco: o onboarding só dá "pronto" (e só apaga o rascunho) com a linha gravada.
      pendingWrites.current += 1;
      try {
        const { error } = await supabase.from("projects_v2").insert(row);
        if (error) {
          setProjects((prev) => { const sem = prev.filter((p) => p.id !== row.id); saveToStorage(sem); return sem; });
          throw new Error(error.message);
        }
      } finally { pendingWrites.current -= 1; }

      return project;
    },
    [user],
  );

  // `patchOriginal` pode ser `(projeto) => patch`: a conta parte da versão mais nova, e não da que a tela tinha
  // (texto da IA que chega depois de a pessoa editar outra resposta).
  const updateProject = useCallback((id, patchOriginal) => {
    setProjects((prev) => {
      const before = prev.find((p) => p.id === id);
      // Orçamento do mês: Planejamento de Campanhas e Calculadora de ROI andam juntos.
      const patch = comIds(sincronizarOrcamento(before, typeof patchOriginal === 'function' ? patchOriginal(before || {}) : patchOriginal));
      const updated = prev.map((p) => {
        if (p.id !== id) return p;
        const merged = { ...p, ...patch };
        // Sync snake_case ↔ camelCase para campos de projects_v2
        if (patch.completedSteps !== undefined) merged.completed_steps = patch.completedSteps;
        if (patch.completed_steps !== undefined) merged.completedSteps = patch.completed_steps;
        if (patch.status !== undefined) merged.status = patch.status;
        return merged;
      });

      const merged = updated.find((p) => p.id === id);
      if (merged) {
        if (!patchesPendentes.current[id]) basePendente.current[id] = before || {};
        patchesPendentes.current[id] = { ...patchesPendentes.current[id], ...patch };
        clearTimeout(upsertTimers.current[id]);
        upsertTimers.current[id] = setTimeout(() => {
          const leva = patchesPendentes.current[id];
          const base = basePendente.current[id];
          delete patchesPendentes.current[id];
          delete basePendente.current[id];
          pendingWrites.current += 1;
          setSaveStatus('saving');
          // Uma gravação por projeto de cada vez: duas em paralelo intercalavam os
          // upserts e a versão (updated_at) de uma não chegava à outra.
          filaGravacao.current[id] = (filaGravacao.current[id] || Promise.resolve())
            .then(() => sbUpdateProjectV2(id, leva, base, maisNova(versoes.current[id], base?.updated_at)))
            .then(({ blocked, versao, conflito, erros }) => {
              if (versao) versoes.current[id] = versao;
              if (blocked) {
                setProjects((cur) => {
                  const reverted = cur.map((p) => p.id === id ? { ...p, ...base } : p);
                  saveToStorage(reverted);
                  return reverted;
                });
                avisarGravacao(t('comum.gravacaoErro'), 'error', 6000);
                return;
              }
              if (conflito) {
                setProjects((cur) => {
                  const atual = cur.map((p) => p.id !== id ? p : {
                    ...p,
                    debriefing: conflito.debriefing ?? null,
                    lp_central: conflito.lp_central ?? null, lpCentral: conflito.lp_central ?? null,
                    copy_aprovacoes: conflito.copy_aprovacoes ?? null, copyAprovacoes: conflito.copy_aprovacoes ?? null,
                    crm_data: conflito.crm_data ?? null, crmData: conflito.crm_data ?? null,
                    updated_at: versao ?? p.updated_at,
                  });
                  saveToStorage(atual);
                  return atual;
                });
                avisarGravacao(t('comum.gravacaoConflito'), 'error', 8000);
              } else if (erros?.length) {
                avisarGravacao(t('comum.gravacaoErro'), 'error', 6000);
              }
            })
            .catch((err) => { console.error("Erro ao atualizar:", err); avisarGravacao(t('comum.gravacaoErro'), 'error', 6000); })
            .finally(() => {
              pendingWrites.current -= 1;
              if (pendingWrites.current === 0) {
                setSaveStatus('saved');
                clearTimeout(saveStatusTimer.current);
                saveStatusTimer.current = setTimeout(() => setSaveStatus('idle'), 2500);
              }
            });
        }, 1000);
      }

      saveToStorage(updated);
      return updated;
    });
  }, [avisarGravacao]);

  // Completa um projeto da lista com as colunas pesadas e as tabelas filhas.
  // Quem chama só precisa chamar enquanto o projeto não tem `_completo`; duas
  // chamadas ao mesmo tempo dividem a mesma busca. Depois disso o realtime mantém
  // a row em dia, como antes, quando tudo vinha na carga inicial.
  const detalhesEmCurso = useRef(new Map());
  const carregarDetalhe = useCallback((id) => {
    if (!id || !user) return Promise.resolve(null);
    const emCurso = detalhesEmCurso.current.get(id);
    if (emCurso) return emCurso;
    const busca = sbFetchDetalhe(id)
      .then((full) => {
        if (!full) return null;
        setProjects((prev) => {
          const updated = prev.some((p) => p.id === id)
            ? prev.map((p) => (p.id === id ? (p._completo ? p : full) : p))
            : [full, ...prev];
          saveToStorage(updated);
          return updated;
        });
        return full;
      })
      .catch((err) => { console.error("Erro ao carregar projeto:", err); return null; })
      .finally(() => detalhesEmCurso.current.delete(id));
    detalhesEmCurso.current.set(id, busca);
    return busca;
  }, [user]);

  const deleteProject = useCallback((id) => {
    setProjects((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      saveToStorage(updated);
      return updated;
    });
    sbDeleteProject(id);
  }, []);

  // ── Squads CRUD ───────────────────────────────────────────────────────────
  const addSquad = useCallback(async (data) => {
    const insertCols = {
      name: data.name,
      emoji: data.emoji || null,
      members: data.members || [],
    };
    // monthly_cost só vai se estiver explicitamente presente
    const hasCost = 'monthly_cost' in data || 'monthlyCost' in data;
    if (hasCost) {
      const v = 'monthly_cost' in data ? data.monthly_cost : data.monthlyCost;
      insertCols.monthly_cost = v === null || v === '' || v === undefined ? null : Number(v);
    }
    if ('is_test' in data || 'isTest' in data) {
      const v = 'is_test' in data ? data.is_test : data.isTest;
      insertCols.is_test = !!v;
    }
    if ('department_assignments' in data || 'departmentAssignments' in data) {
      const v = 'department_assignments' in data ? data.department_assignments : data.departmentAssignments;
      insertCols.department_assignments = v && typeof v === 'object' ? v : {};
    }
    const { data: row, error } = await supabase
      .from("squads")
      .insert(insertCols)
      .select()
      .single();
    if (error) return { error: error.message };
    const enriched = {
      ...row,
      monthlyCost:           row.monthly_cost,
      isTest:                !!row.is_test,
      departmentAssignments: row.department_assignments || {},
    };
    setSquads((prev) => [...prev, enriched]);
    return { data: enriched };
  }, []);

  const updateSquad = useCallback(async (id, data) => {
    const updateCols = {
      name: data.name,
      emoji: data.emoji ?? null,
      members: data.members || [],
    };
    if ('monthly_cost' in data || 'monthlyCost' in data) {
      const v = 'monthly_cost' in data ? data.monthly_cost : data.monthlyCost;
      updateCols.monthly_cost = v === null || v === '' || v === undefined ? null : Number(v);
    }
    if ('is_test' in data || 'isTest' in data) {
      const v = 'is_test' in data ? data.is_test : data.isTest;
      updateCols.is_test = !!v;
    }
    if ('department_assignments' in data || 'departmentAssignments' in data) {
      const v = 'department_assignments' in data ? data.department_assignments : data.departmentAssignments;
      updateCols.department_assignments = v && typeof v === 'object' ? v : {};
    }
    const { data: row, error } = await supabase
      .from("squads")
      .update(updateCols)
      .eq("id", id)
      .select()
      .single();
    if (error) return { error: error.message };
    const enriched = {
      ...row,
      monthlyCost:           row.monthly_cost,
      isTest:                !!row.is_test,
      departmentAssignments: row.department_assignments || {},
    };
    setSquads((prev) => prev.map((s) => (s.id === id ? enriched : s)));
    return { data: enriched };
  }, []);

  const deleteSquad = useCallback(async (id) => {
    const { error } = await supabase.from("squads").delete().eq("id", id);
    if (error) return { error: error.message };
    setSquads((prev) => prev.filter((s) => s.id !== id));
    return {};
  }, []);

  // ── NPS — marcos e respostas ──────────────────────────────────────────────
  // Escrita direta no Supabase, como squads, e não via updateProject: o padrão
  // de tabela filha do projeto é delete-all + insert, o que aqui apagaria
  // respostas de clientes a cada save.

  const patchNpsMarcos = useCallback((projectId, fn) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId ? { ...p, npsMarcos: fn(p.npsMarcos || []) } : p,
      ),
    );
  }, []);

  const addNpsMarco = useCallback(async (projectId, data) => {
    const { data: row, error } = await supabase
      .from("nps_marcos")
      .insert({
        project_id: projectId,
        label:      data.label,
        descricao:  data.descricao || null,
        ordem:      data.ordem ?? 0,
        due_at:     data.dueAt || null,
        origem:     "custom",
      })
      .select("*, nps_respostas(*)")
      .single();
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) =>
      [...cur, { id: row.id, label: row.label, descricao: row.descricao, ordem: row.ordem,
                 dueAt: row.due_at, origem: row.origem, respostas: [] }]
        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    );
    return { data: row };
  }, [patchNpsMarcos]);

  const updateNpsMarco = useCallback(async (projectId, marcoId, patch) => {
    const cols = {};
    if ("label"     in patch) cols.label     = patch.label;
    if ("descricao" in patch) cols.descricao = patch.descricao || null;
    if ("ordem"     in patch) cols.ordem     = patch.ordem ?? 0;
    if ("dueAt"     in patch) cols.due_at    = patch.dueAt || null;
    const { error } = await supabase.from("nps_marcos").update(cols).eq("id", marcoId);
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) =>
      cur
        .map((m) => (m.id === marcoId ? { ...m, ...patch } : m))
        .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)),
    );
    return {};
  }, [patchNpsMarcos]);

  // Só marcos 'custom' são removíveis — os três padrão fazem parte da jornada
  const deleteNpsMarco = useCallback(async (projectId, marcoId) => {
    const { error } = await supabase
      .from("nps_marcos").delete().eq("id", marcoId).eq("origem", "custom");
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) => cur.filter((m) => m.id !== marcoId));
    return {};
  }, [patchNpsMarcos]);

  const addNpsResposta = useCallback(async (projectId, marcoId, data) => {
    const { data: row, error } = await supabase
      .from("nps_respostas")
      .insert({
        marco_id: marcoId,
        score:    data.score,
        nome:     data.name  || null,
        email:    data.email || null,
        telefone: data.phone || null,
        q2: data.q2 || null, q3: data.q3 || null, q4: data.q4 || null,
        q5: data.q5 || null, q6: data.q6 || null,
        submitted_at: data.submittedAt || new Date().toISOString(),
      })
      .select()
      .single();
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) =>
      cur.map((m) =>
        m.id === marcoId
          ? { ...m, respostas: [{ id: row.id, score: row.score, name: row.nome,
                                  email: row.email, phone: row.telefone,
                                  q2: row.q2, q3: row.q3, q4: row.q4, q5: row.q5, q6: row.q6,
                                  submittedAt: row.submitted_at }, ...m.respostas] }
          : m,
      ),
    );
    return { data: row };
  }, [patchNpsMarcos]);

  const deleteNpsResposta = useCallback(async (projectId, marcoId, respostaId) => {
    const { error } = await supabase.from("nps_respostas").delete().eq("id", respostaId);
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) =>
      cur.map((m) =>
        m.id === marcoId
          ? { ...m, respostas: m.respostas.filter((r) => r.id !== respostaId) }
          : m,
      ),
    );
    return {};
  }, [patchNpsMarcos]);

  const clearNpsMarco = useCallback(async (projectId, marcoId) => {
    const { error } = await supabase.from("nps_respostas").delete().eq("marco_id", marcoId);
    if (error) return { error: error.message };
    patchNpsMarcos(projectId, (cur) =>
      cur.map((m) => (m.id === marcoId ? { ...m, respostas: [] } : m)),
    );
    return {};
  }, [patchNpsMarcos]);

  // ── Context value ─────────────────────────────────────────────────────────
  const value = {
    user,
    loadingAuth,
    authError,
    projects,
    loadingProjects,
    saveStatus,
    avisoGravacao,
    login,
    logout,
    loginWithGoogle,
    mudarIdioma,
    addProject,
    updateProject,
    carregarDetalhe,
    deleteProject,
    teamMembers,
    squads,
    addSquad,
    updateSquad,
    deleteSquad,
    addNpsMarco,
    updateNpsMarco,
    deleteNpsMarco,
    addNpsResposta,
    deleteNpsResposta,
    clearNpsMarco,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be inside AppProvider");
  return ctx;
};
