// Verta · Calls de vendas: painel lateral do Chrome que o vendedor usa durante a call.
// Abas: Checklist (segue as etapas da metodologia do projeto), Histórico (checklists salvos) e
// Objeções (resposta sugerida pela IA). Entra com o link e a senha do portal do cliente (login de
// api/portal.js) e fala com api/ext.js com essa sessão de 7 dias; a senha não é guardada, só a sessão e
// o link. __ORIGEM__ é trocado por
// scripts/empacotar_extensao.mjs ao gerar o zip.
const ORIGEM = '__ORIGEM__'

// ─── Idioma ──────────────────────────────────────────────────────────────────
const TEXTOS = {
  pt: {
    titulo: 'Calls de vendas',
    carregando: 'Carregando...',
    loginDica: 'Entre com o link do portal do cliente e a senha da sua chave.',
    linkPortal: 'Link do portal',
    senha: 'Senha',
    conectar: 'Entrar',
    conectando: 'Entrando...',
    linkInvalido: 'Cole o link do portal do cliente (o endereço que termina em /portal/...).',
    faltaSenha: 'Digite a senha.',
    sessaoExpirada: 'Sua sessão expirou. Entre de novo com a senha do portal.',
    semConexao: 'Não foi possível falar com o servidor. Verifique a conexão.',
    sair: 'Sair',
    versaoNova: 'Há uma versão nova da extensão ({versao}). Baixe no portal, no módulo "Extensão do Chrome".',
    abas: { checklist: 'Checklist', historico: 'Histórico', objecoes: 'Objeções' },
    escolha: 'Escolha a metodologia',
    escolhaDica: 'Siga as etapas da metodologia durante a reunião.',
    tipos: { sdr: 'SDR', closer: 'Closer', universal: 'SDR e Closer' },
    nEtapas: (n) => (n === 1 ? '1 etapa' : `${n} etapas`),
    semEtapas: 'sem etapas: monte no portal',
    nenhumaMetodologia: 'Nenhuma metodologia',
    nenhumaMetodologiaDica: 'Monte uma no portal, no módulo "Metodologia de vendas".',
    erroCarregar: 'Erro ao carregar.',
    tentarDeNovo: 'Tentar de novo',
    progresso: (f, n) => `${f} de ${n} etapas concluídas`,
    cancelar: 'Cancelar',
    confirmaCancelar: 'Descartar este checklist?',
    finalizar: 'Finalizar',
    concluiEtapa: 'Concluí esta etapa',
    finalizarSalvar: 'Finalizar e salvar a reunião',
    roteiro: 'Roteiro',
    perguntas: 'Perguntas',
    fimTitulo: 'Salvar a reunião',
    fimDica: 'Dê um nome a esta reunião para guardar no histórico.',
    nomeReuniao: 'Nome da reunião',
    nomeReuniaoEx: 'Ex.: Reunião com a Empresa XYZ',
    vendedor: 'Vendedor',
    vendedorEx: 'Seu nome',
    salvar: 'Salvar no histórico',
    salvando: 'Salvando...',
    voltarChecklist: 'Voltar ao checklist',
    nomeObrigatorio: 'Dê um nome à reunião.',
    salvo: 'Salvo no histórico',
    salvoDica: 'Quer a nota desta call? Cole a transcrição no portal e a IA avalia com esta metodologia.',
    analisar: 'Analisar a transcrição desta call',
    verHistorico: 'Ver histórico',
    novoChecklist: 'Novo checklist',
    historico: 'Histórico de reuniões',
    historicoDica: 'Checklists salvos pela extensão neste projeto.',
    nenhumaSessao: 'Nenhuma reunião salva',
    nenhumaSessaoDica: 'Finalize um checklist para ele aparecer aqui.',
    completo: 'Completo',
    parcial: 'Parcial',
    objecaoEx: 'Ex.: O preço está alto para o nosso orçamento...',
    contextoEx: 'Contexto (opcional): o que você vende, para quem...',
    analisarObjecao: 'Analisar com IA',
    analisando: 'Analisando...',
    objecaoCurta: 'Escreva a objeção do cliente.',
    interpretacao: 'Interpretação',
    resposta: 'Resposta para dar agora',
    pergunta: 'Pergunta de retorno',
    risco: { baixo: 'Risco baixo', medio: 'Risco médio', alto: 'Risco alto' },
    novaObjecao: 'Nova objeção',
  },
  en: {
    titulo: 'Sales calls',
    carregando: 'Loading...',
    loginDica: 'Sign in with the client portal link and your key password.',
    linkPortal: 'Portal link',
    senha: 'Password',
    conectar: 'Sign in',
    conectando: 'Signing in...',
    linkInvalido: 'Paste the client portal link (the address ending in /portal/...).',
    faltaSenha: 'Type the password.',
    sessaoExpirada: 'Your session expired. Sign in again with the portal password.',
    semConexao: 'Could not reach the server. Check your connection.',
    sair: 'Sign out',
    versaoNova: 'A new version of the extension is available ({versao}). Download it in the portal, in the "Chrome extension" module.',
    abas: { checklist: 'Checklist', historico: 'History', objecoes: 'Objections' },
    escolha: 'Choose the methodology',
    escolhaDica: 'Follow the methodology stages during the meeting.',
    tipos: { sdr: 'SDR', closer: 'Closer', universal: 'SDR and Closer' },
    nEtapas: (n) => (n === 1 ? '1 stage' : `${n} stages`),
    semEtapas: 'no stages: build them in the portal',
    nenhumaMetodologia: 'No methodology',
    nenhumaMetodologiaDica: 'Create one in the portal, in the "Sales methodology" module.',
    erroCarregar: 'Failed to load.',
    tentarDeNovo: 'Try again',
    progresso: (f, n) => `${f} of ${n} stages done`,
    cancelar: 'Cancel',
    confirmaCancelar: 'Discard this checklist?',
    finalizar: 'Finish',
    concluiEtapa: 'I finished this stage',
    finalizarSalvar: 'Finish and save the meeting',
    roteiro: 'Script',
    perguntas: 'Questions',
    fimTitulo: 'Save the meeting',
    fimDica: 'Name this meeting to keep it in the history.',
    nomeReuniao: 'Meeting name',
    nomeReuniaoEx: 'E.g.: Meeting with XYZ Inc.',
    vendedor: 'Seller',
    vendedorEx: 'Your name',
    salvar: 'Save to history',
    salvando: 'Saving...',
    voltarChecklist: 'Back to the checklist',
    nomeObrigatorio: 'Give the meeting a name.',
    salvo: 'Saved to history',
    salvoDica: 'Want a score for this call? Paste the transcript in the portal and the AI grades it with this methodology.',
    analisar: 'Analyze this call transcript',
    verHistorico: 'See history',
    novoChecklist: 'New checklist',
    historico: 'Meeting history',
    historicoDica: 'Checklists saved by the extension in this project.',
    nenhumaSessao: 'No saved meetings',
    nenhumaSessaoDica: 'Finish a checklist for it to show up here.',
    completo: 'Complete',
    parcial: 'Partial',
    objecaoEx: 'E.g.: The price is too high for our budget...',
    contextoEx: 'Context (optional): what you sell, to whom...',
    analisarObjecao: 'Analyze with AI',
    analisando: 'Analyzing...',
    objecaoCurta: "Type the customer's objection.",
    interpretacao: 'Interpretation',
    resposta: 'What to say now',
    pergunta: 'Follow-up question',
    risco: { baixo: 'Low risk', medio: 'Medium risk', alto: 'High risk' },
    novaObjecao: 'New objection',
  },
}

const s = {
  lang: 'pt',
  sessao: null,    // { token, projectId }: sessão do portal (7 dias)
  portal: '',      // último link do portal usado (para não pedir de novo)
  me: null,        // { projectId, projeto, chave, versao }
  aba: 'checklist',
  checklist: null, // { metodologia: { id, nome, tipo, etapas }, concluidas: [{ id, em }], abertas: [id] }
  vendedor: '',
}
const T = () => TEXTOS[s.lang]

// ─── Utilidades ──────────────────────────────────────────────────────────────
const $ = (id) => document.getElementById(id)
const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const guardar = (obj) => chrome.storage.local.set(obj)
const persistirChecklist = () => (s.checklist ? guardar({ vt_checklist: s.checklist }) : chrome.storage.local.remove('vt_checklist'))
const maisNova = (a, b) => {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0)
  return false
}

async function post(caminho, corpo, token) {
  let res
  try {
    res = await fetch(`${ORIGEM}${caminho}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Idioma': s.lang, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(corpo),
    })
  } catch { throw new Error(T().semConexao) }
  const data = await res.json().catch(() => ({}))
  // api/ext.js responde { error: 'texto' }; api/portal.js, { error: { message } }.
  if (!res.ok) { const e = new Error(data.error?.message || data.error || T().erroCarregar); e.status = res.status; throw e }
  return data
}

async function api(action, extra = {}, sessao = s.sessao) {
  try {
    return await post('/api/ext', { action, projectId: sessao.projectId, ...extra }, sessao.token)
  } catch (e) {
    // Sessão vencida ou senha trocada no meio do uso: volta para o login (quem chamou ignora o 401).
    if (e.status === 401 && s.sessao && sessao === s.sessao) sair(T().sessaoExpirada)
    throw e
  }
}

// Id do projeto a partir do link do portal (…/portal/<uuid>…) ou do próprio id.
const projetoDoLink = (link) => (String(link).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [])[0]?.toLowerCase() || null

function trocaIdioma(raiz) {
  raiz.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
    s.lang = b.dataset.lang
    guardar({ vt_lang: s.lang })
    s.me ? renderApp() : renderLogin()
  }))
}
const botoesIdioma = () => `<div class="lang-toggle">${['pt', 'en'].map((l) => `<button data-lang="${l}" class="${s.lang === l ? 'active' : ''}">${l.toUpperCase()}</button>`).join('')}</div>`

function sair(mensagem) {
  s.sessao = null; s.me = null
  chrome.storage.local.remove('vt_sessao')
  renderLogin(mensagem)
}

// ─── Login ───────────────────────────────────────────────────────────────────
function renderLogin(erro) {
  const t = T()
  $('app').innerHTML = `
    <div class="login-screen">
      ${botoesIdioma()}
      <div class="login-logo"><img src="icons/icon128.png" alt=""></div>
      <div>
        <div class="login-title">Verta · ${esc(t.titulo)}</div>
        <div class="login-subtitle">${esc(t.loginDica)}</div>
      </div>
      ${erro ? `<div class="msg-error" style="width:100%;max-width:320px;">${esc(erro)}</div>` : ''}
      <div class="login-form">
        <div class="form-group">
          <label class="form-label" for="login-link">${esc(t.linkPortal)}</label>
          <input id="login-link" class="form-input" type="url" autocomplete="off" placeholder="${esc(ORIGEM)}/portal/..." value="${esc(s.portal)}">
        </div>
        <div class="form-group">
          <label class="form-label" for="login-senha">${esc(t.senha)}</label>
          <input id="login-senha" class="form-input" type="password" autocomplete="current-password">
        </div>
        <button id="btn-login" class="btn btn-primary btn-full btn-lg">${esc(t.conectar)}</button>
      </div>
    </div>`
  trocaIdioma($('app'))
  $('btn-login').addEventListener('click', entrar)
  for (const id of ['login-link', 'login-senha']) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); entrar() } })
  $(s.portal ? 'login-senha' : 'login-link').focus()
}

async function entrar() {
  const link = $('login-link').value.trim()
  const senha = $('login-senha').value
  const projectId = projetoDoLink(link)
  if (!projectId) return renderLogin(T().linkInvalido)
  s.portal = link
  if (!senha) return renderLogin(T().faltaSenha)
  const btn = $('btn-login')
  btn.disabled = true; btn.textContent = T().conectando
  try {
    const { token } = await post('/api/portal', { action: 'login', projectId, password: senha })
    const sessao = { token, projectId }
    s.me = await api('me', {}, sessao)
    s.sessao = sessao
    guardar({ vt_sessao: sessao, vt_portal: link })
    renderApp()
  } catch (e) {
    renderLogin(e.message)
  }
}

// ─── Moldura ─────────────────────────────────────────────────────────────────
function renderApp() {
  const t = T()
  const versaoLocal = chrome.runtime.getManifest().version
  $('app').innerHTML = `
    <div style="display:flex;flex-direction:column;height:100%;overflow:hidden;">
      <div class="header">
        <div class="header-brand">
          <div class="header-logo"><img src="icons/icon48.png" alt=""></div>
          <div>
            <div class="header-title">${esc(t.titulo)}</div>
            <div class="header-subtitle">${esc([s.me.projeto, s.me.chave].filter(Boolean).join(' · '))}</div>
          </div>
        </div>
        <button id="btn-sair" class="btn-icon" title="${esc(t.sair)}" aria-label="${esc(t.sair)}">
          <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        </button>
      </div>
      ${maisNova(s.me.versao, versaoLocal) ? `<div class="update-banner">${esc(t.versaoNova.replace('{versao}', s.me.versao))}</div>` : ''}
      <div class="tabs">
        ${['checklist', 'historico', 'objecoes'].map((a) => `<div class="tab ${s.aba === a ? 'active' : ''}" data-aba="${a}">${esc(t.abas[a])}</div>`).join('')}
      </div>
      <div id="conteudo" class="tab-content"></div>
      <div class="user-footer">
        <div class="user-info"><div class="user-email">Verta · v${esc(versaoLocal)}</div></div>
        ${botoesIdioma()}
      </div>
    </div>`
  trocaIdioma($('app'))
  $('btn-sair').addEventListener('click', () => sair())
  document.querySelectorAll('.tab').forEach((el) => el.addEventListener('click', () => irPara(el.dataset.aba)))
  renderAba()
}

function irPara(aba) {
  s.aba = aba
  document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.aba === aba))
  renderAba()
}

function renderAba() {
  if (s.aba === 'historico') return renderHistorico()
  if (s.aba === 'objecoes') return renderObjecoes()
  return s.checklist ? renderChecklist() : renderMetodologias()
}

const carregandoHtml = () => `<div class="loading-screen" style="min-height:120px;"><div class="spinner"></div></div>`
const vazioHtml = (titulo, dica) => `<div class="empty-state"><div class="empty-title">${esc(titulo)}</div><div class="empty-text">${esc(dica)}</div></div>`
function erroHtml(mensagem, id) {
  return `<div class="msg-error" style="margin:12px;">${esc(mensagem)}</div><div style="padding:0 12px;"><button id="${id}" class="btn btn-secondary btn-full">${esc(T().tentarDeNovo)}</button></div>`
}

// ─── Checklist ───────────────────────────────────────────────────────────────
async function renderMetodologias() {
  const t = T()
  const c = $('conteudo')
  c.innerHTML = `
    <div class="method-screen">
      <div class="screen-header"><div class="screen-title">${esc(t.escolha)}</div><div class="screen-subtitle">${esc(t.escolhaDica)}</div></div>
      <div class="method-list" id="lista-metodologias">${carregandoHtml()}</div>
    </div>`
  let lista
  try { lista = (await api('metodologias')).metodologias || [] } catch (e) {
    if (!$('lista-metodologias')) return
    $('lista-metodologias').innerHTML = erroHtml(e.message, 'btn-recarregar')
    $('btn-recarregar').addEventListener('click', renderMetodologias)
    return
  }
  const el = $('lista-metodologias')
  if (!el) return
  if (!lista.length) { el.innerHTML = vazioHtml(t.nenhumaMetodologia, t.nenhumaMetodologiaDica); return }
  el.innerHTML = lista.map((m, i) => {
    const n = (m.etapas || []).length
    return `
      <div class="method-card" data-i="${i}" style="${n ? '' : 'opacity:.55;cursor:default;'}">
        <div class="method-info">
          <div class="method-name">${esc(m.nome)}</div>
          <div class="method-meta"><span>${esc(t.tipos[m.tipo] || m.tipo)}</span> · <span>${esc(n ? t.nEtapas(n) : t.semEtapas)}</span></div>
        </div>
        ${n ? '<div class="method-arrow">›</div>' : ''}
      </div>`
  }).join('')
  el.querySelectorAll('.method-card').forEach((card) => card.addEventListener('click', () => {
    const m = lista[Number(card.dataset.i)]
    if (!(m.etapas || []).length) return
    s.checklist = { metodologia: { id: m.id, nome: m.nome, tipo: m.tipo, etapas: m.etapas }, concluidas: [], abertas: [] }
    persistirChecklist()
    renderChecklist()
  }))
}

function renderChecklist() {
  const t = T()
  const { metodologia, concluidas, abertas } = s.checklist
  const etapas = metodologia.etapas
  const feitas = new Set(concluidas.map((c) => c.id))
  const ativa = etapas.find((e) => !feitas.has(e.id))
  const pct = Math.round((feitas.size / etapas.length) * 100)
  $('conteudo').innerHTML = `
    <div style="display:flex;flex-direction:column;height:100%;overflow:hidden;min-height:0;flex:1;">
      <div class="progress-container">
        <div class="progress-top"><div class="progress-method-name">${esc(metodologia.nome)}</div><div class="progress-pct">${pct}%</div></div>
        <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="progress-bottom">
          <div class="progress-steps">${esc(t.progresso(feitas.size, etapas.length))}</div>
          <div class="progress-actions">
            <button id="btn-cancelar" class="btn btn-danger-ghost">${esc(t.cancelar)}</button>
            ${ativa ? `<button id="btn-finalizar" class="btn btn-secondary">${esc(t.finalizar)}</button>` : ''}
          </div>
        </div>
      </div>
      <div class="stages-scroll">
        ${etapas.map((e, i) => etapaHtml(e, i, feitas.has(e.id), e === ativa, e === ativa || abertas.includes(e.id))).join('')}
      </div>
      ${ativa
        ? `<div class="checklist-footer"><button id="btn-concluir" class="btn-complete">✓ ${esc(t.concluiEtapa)}</button></div>`
        : `<div class="checklist-footer-finish"><button id="btn-fim" class="btn-finish">${esc(t.finalizarSalvar)}</button></div>`}
    </div>`

  $('btn-cancelar').addEventListener('click', () => {
    if (!confirm(t.confirmaCancelar)) return
    s.checklist = null; persistirChecklist(); renderMetodologias()
  })
  $('btn-finalizar')?.addEventListener('click', renderFim)
  $('btn-fim')?.addEventListener('click', renderFim)
  $('btn-concluir')?.addEventListener('click', () => {
    s.checklist.concluidas.push({ id: ativa.id, em: new Date().toISOString() })
    persistirChecklist(); renderChecklist()
  })
  document.querySelectorAll('.stage-header').forEach((h) => h.addEventListener('click', () => {
    const id = h.dataset.id
    if (id === ativa?.id) return
    s.checklist.abertas = abertas.includes(id) ? abertas.filter((x) => x !== id) : [...abertas, id]
    persistirChecklist(); renderChecklist()
  }))
  if (ativa) setTimeout(() => document.getElementById(`etapa-${ativa.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100)
}

function etapaHtml(e, i, feita, ativa, aberta) {
  const t = T()
  const classe = feita ? 'completed' : ativa ? 'active' : 'locked'
  return `
    <div class="stage-item ${classe} ${aberta && !ativa ? 'expanded-preview' : ''}" id="etapa-${esc(e.id)}">
      <div class="stage-header" data-id="${esc(e.id)}" style="cursor:pointer;">
        <div class="stage-num">${feita ? '✓' : i + 1}</div>
        <div class="stage-title">${esc(e.nome)}</div>
        <div style="display:flex;align-items:center;gap:6px;margin-left:auto;">
          ${e.duracao_min ? `<span class="stage-duration">${e.duracao_min}min</span>` : ''}
          ${ativa ? '' : `<svg class="stage-chevron ${aberta ? 'open' : ''}" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>`}
        </div>
      </div>
      ${aberta ? `
        <div class="stage-body">
          ${e.objetivo ? `<div class="stage-goal">${esc(e.objetivo)}</div>` : ''}
          ${(e.roteiro || []).length ? `<div class="section-label">${esc(t.roteiro)}</div><div class="script-block">${esc(e.roteiro.join('\n\n'))}</div>` : ''}
          ${(e.perguntas || []).length ? `
            <div class="section-label" style="margin-top:14px;">${esc(t.perguntas)}</div>
            <div class="questions-list">${e.perguntas.map((q, qi) => `<div class="question-item"><div class="question-bullet">${qi + 1}</div><div>${esc(q)}</div></div>`).join('')}</div>` : ''}
        </div>` : ''}
    </div>`
}

function renderFim(erro) {
  const t = T()
  const c = $('conteudo')
  const titulo = $('fim-titulo')?.value ?? ''
  c.innerHTML = `
    <div class="finish-screen">
      <div class="finish-hero"><div class="finish-title">${esc(t.fimTitulo)}</div><div class="finish-subtitle">${esc(t.fimDica)}</div></div>
      <div class="finish-form">
        <div class="form-group">
          <label class="form-label" for="fim-titulo">${esc(t.nomeReuniao)}</label>
          <input id="fim-titulo" type="text" class="form-input" maxlength="160" placeholder="${esc(t.nomeReuniaoEx)}" value="${esc(titulo)}">
        </div>
        <div class="form-group">
          <label class="form-label" for="fim-vendedor">${esc(t.vendedor)}</label>
          <input id="fim-vendedor" type="text" class="form-input" maxlength="80" placeholder="${esc(t.vendedorEx)}" value="${esc(s.vendedor)}">
        </div>
        ${typeof erro === 'string' ? `<div class="msg-error">${esc(erro)}</div>` : ''}
        <button id="btn-salvar" class="btn btn-primary btn-full btn-lg">${esc(t.salvar)}</button>
        <button id="btn-voltar" class="btn btn-secondary btn-full">${esc(t.voltarChecklist)}</button>
      </div>
    </div>`
  $('btn-voltar').addEventListener('click', renderChecklist)
  $('btn-salvar').addEventListener('click', salvarSessao)
  setTimeout(() => $('fim-titulo')?.focus(), 50)
}

async function salvarSessao() {
  const t = T()
  const titulo = $('fim-titulo').value.trim()
  const vendedor = $('fim-vendedor').value.trim()
  if (!titulo) return renderFim(t.nomeObrigatorio)
  const btn = $('btn-salvar')
  btn.disabled = true; btn.textContent = t.salvando
  s.vendedor = vendedor; guardar({ vt_vendedor: vendedor })
  const m = s.checklist.metodologia
  try {
    await api('salvar_sessao', { metodologiaId: m.id, titulo, vendedor, concluidas: s.checklist.concluidas })
  } catch (e) {
    if (e.status === 401) return
    return renderFim(e.message)
  }
  s.checklist = null; persistirChecklist()
  const q = new URLSearchParams({ aba: 'calls', metodologia: m.id, titulo })
  if (m.tipo !== 'universal') q.set('tipo', m.tipo)
  if (vendedor) q.set('vendedor', vendedor)
  const link = `${ORIGEM}/portal/${encodeURIComponent(s.me.projectId)}?${q}`
  $('conteudo').innerHTML = `
    <div class="empty-state">
      <div class="empty-icon">✅</div>
      <div class="empty-title">${esc(t.salvo)}</div>
      <div class="empty-text">${esc(t.salvoDica)}</div>
      <div style="display:flex;flex-direction:column;gap:8px;width:100%;max-width:300px;margin-top:12px;">
        <button id="btn-analisar" class="btn btn-primary btn-full">${esc(t.analisar)}</button>
        <button id="btn-historico" class="btn btn-secondary btn-full">${esc(t.verHistorico)}</button>
        <button id="btn-novo" class="btn btn-secondary btn-full">${esc(t.novoChecklist)}</button>
      </div>
    </div>`
  $('btn-analisar').addEventListener('click', () => window.open(link, '_blank'))
  $('btn-historico').addEventListener('click', () => irPara('historico'))
  $('btn-novo').addEventListener('click', renderMetodologias)
}

// ─── Histórico ───────────────────────────────────────────────────────────────
async function renderHistorico() {
  const t = T()
  $('conteudo').innerHTML = `
    <div class="history-screen">
      <div class="screen-header"><div class="screen-title">${esc(t.historico)}</div><div class="screen-subtitle">${esc(t.historicoDica)}</div></div>
      <div class="history-list" id="lista-sessoes">${carregandoHtml()}</div>
    </div>`
  let sessoes
  try { sessoes = (await api('sessoes')).sessoes || [] } catch (e) {
    if (!$('lista-sessoes')) return
    $('lista-sessoes').innerHTML = erroHtml(e.message, 'btn-recarregar')
    $('btn-recarregar').addEventListener('click', renderHistorico)
    return
  }
  const el = $('lista-sessoes')
  if (!el) return
  if (!sessoes.length) { el.innerHTML = vazioHtml(t.nenhumaSessao, t.nenhumaSessaoDica); return }
  const locale = s.lang === 'en' ? 'en-US' : 'pt-BR'
  el.innerHTML = sessoes.map((x) => {
    const feitas = (x.etapas_concluidas || []).length
    const completo = x.total_etapas > 0 && feitas >= x.total_etapas
    const data = new Date(x.created_at).toLocaleDateString(locale, { day: '2-digit', month: 'short', year: 'numeric' })
    return `
      <div class="history-card">
        <div class="history-card-title">${esc(x.titulo)}</div>
        <div class="history-card-meta">
          <span class="badge ${completo ? 'badge-success' : 'badge-primary'}">${esc(completo ? t.completo : t.parcial)} · ${feitas}/${x.total_etapas}</span>
          <span>${esc(x.metodologia_nome)}</span>
          ${x.vendedor ? `<span>${esc(x.vendedor)}</span>` : ''}
          <span>${esc(data)}</span>
        </div>
      </div>`
  }).join('')
}

// ─── Objeções ────────────────────────────────────────────────────────────────
function renderObjecoes() {
  const t = T()
  $('conteudo').innerHTML = `
    <div class="objections-screen">
      <div class="objections-input-area">
        <textarea id="objecao" class="objection-textarea" maxlength="1000" placeholder="${esc(t.objecaoEx)}"></textarea>
        <input id="contexto" type="text" class="form-input" maxlength="1000" style="margin-bottom:10px;" placeholder="${esc(t.contextoEx)}">
        <div id="objecao-erro"></div>
        <button id="btn-objecao" class="btn btn-primary btn-full">${esc(t.analisarObjecao)}</button>
      </div>
      <div class="objections-result" id="objecao-resultado"></div>
    </div>`
  $('btn-objecao').addEventListener('click', analisarObjecao)
}

async function analisarObjecao() {
  const t = T()
  const objecao = $('objecao').value.trim()
  if (objecao.length < 3) { $('objecao-erro').innerHTML = `<div class="msg-error">${esc(t.objecaoCurta)}</div>`; return }
  $('objecao-erro').innerHTML = ''
  const btn = $('btn-objecao')
  btn.disabled = true; btn.textContent = t.analisando
  const res = $('objecao-resultado')
  res.innerHTML = carregandoHtml()
  try {
    const r = await api('objecao', { objecao, contexto: $('contexto').value.trim() })
    if (!$('objecao-resultado')) return
    res.innerHTML = `
      <div class="analysis-card">
        <span class="risk risk-${esc(r.risco)}">${esc(t.risco[r.risco] || r.risco)}</span>
        <div class="section-label">${esc(t.interpretacao)}</div>
        <div class="analysis-text" style="margin-bottom:14px;">${esc(r.interpretacao)}</div>
        <div class="section-label">${esc(t.resposta)}</div>
        <div class="script-block" style="margin-bottom:14px;">${esc(r.resposta)}</div>
        <div class="section-label">${esc(t.pergunta)}</div>
        <div class="analysis-text" style="margin-bottom:14px;">${esc(r.pergunta)}</div>
        <button id="btn-nova-objecao" class="btn btn-secondary btn-full">${esc(t.novaObjecao)}</button>
      </div>`
    $('btn-nova-objecao').addEventListener('click', renderObjecoes)
  } catch (e) {
    if (!$('objecao-resultado')) return
    res.innerHTML = ''
    if (e.status !== 401) $('objecao-erro').innerHTML = `<div class="msg-error">${esc(e.message)}</div>`
  } finally {
    if ($('btn-objecao')) { btn.disabled = false; btn.textContent = t.analisarObjecao }
  }
}

// ─── Início ──────────────────────────────────────────────────────────────────
async function iniciar() {
  const d = await chrome.storage.local.get(['vt_sessao', 'vt_portal', 'vt_lang', 'vt_checklist', 'vt_vendedor'])
  chrome.storage.local.remove('vt_token') // token da versão 1.0.0, aposentado
  s.lang = d.vt_lang || ((navigator.language || '').toLowerCase().startsWith('pt') ? 'pt' : 'en')
  s.checklist = d.vt_checklist || null
  s.vendedor = d.vt_vendedor || ''
  s.portal = d.vt_portal || ''
  if (!d.vt_sessao?.token || !d.vt_sessao?.projectId) return renderLogin()
  s.sessao = d.vt_sessao
  try {
    s.me = await api('me')
    renderApp()
  } catch (e) {
    if (e.status === 401) return
    $('app').innerHTML = `<div class="loading-screen">${erroHtml(e.message, 'btn-reconectar')}</div>`
    $('btn-reconectar').addEventListener('click', iniciar)
  }
}

document.addEventListener('DOMContentLoaded', iniciar)
