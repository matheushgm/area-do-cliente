import { hmacHex, jsonCors, preflight, msg } from './_http.js'
import { hasPortalBearer, readPortalSession } from './_portal_auth.js'
// Public Edge Function — ferramenta pública "Criativos com IA" de um cliente.
// Sem login: validada por token HMAC (`projectId|senha`) gerado em
// api/criativos-share-token.js. O cliente digita a senha; o servidor recalcula
// o HMAC e compara. As prompts e o contexto do cliente ficam SOMENTE no servidor.
//
//   action=auth      → valida senha e devolve o contexto mínimo (empresa + dores)
//   action=generate  → gera criativos (estático ou vídeo) com a IA (stream SSE)
export const config = { runtime: 'edge' }

const SUPABASE_URL  = process.env.SUPABASE_URL
const SERVICE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY
const MODEL = 'claude-sonnet-4-5'
// O link fica com o cliente: limite de senhas erradas (a mesma tabela e régua do portal, 8 em
// 15 min por projeto + IP) e teto de gerações por dia por projeto (a conta da Anthropic não tem outro).
const MAX_FALHAS = 8
const JANELA_MIN = 15
const TETO_GERACOES_DIA = 40

// ─── Tipos de criativo (em sincronia com src/lib/criativosPublic.js) ──────────
const AD_TYPES = [
  { id: 'clickbait', label: 'Clickbait', emoji: '🎣', desc: 'Título altamente intrigante relacionado ao público-alvo' },
  { id: 'sensacao', label: 'Sensação', emoji: '⚡', desc: 'Criação de sensações fortes para envolver o público' },
  { id: 'mito', label: 'Mito', emoji: '🏛️', desc: 'Anúncio em torno de um mito ou história cativante' },
  { id: 'dilema', label: 'Dilema', emoji: '⚖️', desc: 'Destaca um dilema que ressoa com o público' },
  { id: 'prova', label: 'Prova', emoji: '✅', desc: 'Evidências sólidas, resultados ou testemunhos' },
  { id: 'contraste', label: 'Contraste', emoji: '🔄', desc: 'Situação contrastante para gerar impacto visual' },
  { id: 'visual', label: 'Visual', emoji: '👁️', desc: 'Orientado por elementos visuais impactantes' },
  { id: 'oportunidade', label: 'Oportunidade', emoji: '🚀', desc: 'A oportunidade como ponto focal da mensagem' },
  { id: 'historia', label: 'História', emoji: '📖', desc: 'Narrativa envolvente que conecta ao produto' },
  { id: 'certo_errado', label: 'Certo vs. Errado', emoji: '🎯', desc: 'Comparação entre práticas certas e erradas' },
  { id: 'demonstracao', label: 'Demonstração', emoji: '🎬', desc: 'Demonstração direta do produto ou serviço' },
  { id: 'ultra_segmentado', label: 'Ultra Segmentado', emoji: '🔍', desc: 'Altamente segmentado para um público específico' },
  { id: 'apelo_emocional', label: 'Apelo Emocional', emoji: '❤️', desc: 'Explora o apelo emocional do público-alvo' },
  { id: 'curiosidade', label: 'Curiosidade', emoji: '🤔', desc: 'Desperta a curiosidade irresistível do público' },
  { id: 'reflexao', label: 'Reflexão', emoji: '💭', desc: 'Provoca reflexão profunda no público' },
  { id: 'comparacao', label: 'Comparação', emoji: '📊', desc: 'Comparação relevante entre alternativas' },
  { id: 'problema_solucao', label: 'Problema e Solução', emoji: '🔧', desc: 'Apresenta um problema e revela a solução' },
  { id: 'explicacao', label: 'Explicação', emoji: '📋', desc: 'Explicação detalhada, educativa do produto/serviço' },
]
const AD_TYPE_MAP = Object.fromEntries(AD_TYPES.map((t) => [t.id, t]))

// Objetivo/CTA por funil — o anúncio precisa levar à ação DESTE funil, não à
// compra direta (salvo e-commerce). Em sincronia com src/lib/funis.js.
const FUNIS_OBJETIVO = {
  webinar: { label: 'Funil de Webinar', objetivo: 'Convidar a pessoa para se INSCREVER e ASSISTIR a um webinar/aula ao vivo gratuita. O CTA leva ao cadastro e à presença na live — NUNCA à compra direta. Venda a transformação que ela terá ao participar da aula.' },
  webinar_pago: { label: 'Funil de Webinar Pago', objetivo: 'Convidar para um webinar/aula ao vivo com uma entrada simbólica paga. O CTA é GARANTIR A VAGA pagando o valor de entrada. Trate o preço baixo como filtro de qualificação, não como objeção. Não venda o produto final.' },
  diagnostico: { label: 'Funil de Diagnóstico', objetivo: 'Levar a pessoa a AGENDAR uma reunião/sessão de diagnóstico 1x1 (gratuita). O CTA é agendar a conversa. A promessa é o diagnóstico específico que ela recebe na reunião — não o produto final.' },
  aplicacao: { label: 'Funil de Aplicação', objetivo: 'Levar a pessoa a PREENCHER UMA APLICAÇÃO/formulário para ser aprovada e então falar com o time numa reunião 1x1. O CTA é "aplicar" / "candidatar-se". Posicione como vaga seletiva, de ticket alto.' },
  vsl: { label: 'Funil de VSL', objetivo: 'Levar a pessoa a ASSISTIR a um vídeo de vendas (VSL) que revela o método/solução. O CTA é "assista ao vídeo". A ação de compra ou agendamento acontece ao final do vídeo, não no anúncio.' },
  isca_digital: { label: 'Funil de Isca Digital', objetivo: 'Levar a pessoa a BAIXAR um material gratuito (eBook, kit, planilha, checklist). O CTA é baixar/receber o material. A promessa é o valor do material em si — não venda o produto principal.' },
  quiz: { label: 'Funil de Quiz', objetivo: 'Levar a pessoa a RESPONDER um quiz/diagnóstico rápido que revela algo sobre ela. O CTA é "faça o quiz" / "descubra seu resultado". A curiosidade sobre o resultado é o motor.' },
  lancamento: { label: 'Lançamento', objetivo: 'Aquecer a pessoa para um LANÇAMENTO com data marcada. O CTA é entrar na lista/grupo de espera para participar da abertura. Construa antecipação e escassez de janela.' },
  desafio: { label: 'Funil de Desafio', objetivo: 'Convidar a pessoa para um DESAFIO de poucos dias. O CTA é inscrever-se no desafio. Venda a pequena transformação prática que ela alcança ao final — não o produto principal.' },
  ecommerce: { label: 'Funil de E-commerce (Venda Direta)', objetivo: 'Levar a pessoa DIRETO À COMPRA do produto no site. O CTA é comprar / aproveitar a oferta agora. Pode falar preço, desconto, frete e urgência de estoque. É o único funil de venda direta.' },
  whatsapp: { label: 'Funil de Mensagem no WhatsApp', objetivo: 'Levar a pessoa a INICIAR UMA CONVERSA no WhatsApp com o negócio. O clique no anúncio abre direto a conversa (click-to-WhatsApp) ou cai numa página cheia de botões que levam ao WhatsApp; nunca formulário, nunca pedido de e-mail. O CTA é "chamar no WhatsApp", "mandar mensagem", "falar com a gente agora". A venda acontece na conversa, não no anúncio: dê o motivo imediato pra mandar a mensagem (tirar dúvida, pedir orçamento, consultar preço ou disponibilidade, agendar horário) e deixe claro que tem gente respondendo rápido. Sugira a primeira mensagem que a pessoa vai enviar. Perfeito pra negócio local: cite bairro, cidade ou região e a facilidade de resolver tudo por mensagem.' },
  wymb: { label: 'Funil Win-Your-Money-Back', objetivo: 'Vender um serviço com GARANTIA de devolução total do dinheiro se não houver o resultado prometido. O CTA é contratar/agendar. Use a garantia como a quebra de objeção central: risco zero.' },
}

// Bloco de objetivo do funil, inserido no topo da solicitação enviada à IA.
function funilBlock(funilId) {
  const f = FUNIS_OBJETIVO[funilId]
  if (!f) return ''
  return `## FUNIL DESTE ANÚNCIO: ${f.label}\n\nObjetivo e CTA obrigatórios: ${f.objetivo}\nTodo o criativo (gancho, mensagem e principalmente o CTA) deve levar a essa ação — não a nenhuma outra.\n\n`
}

// Detalhes específicos deste anúncio (promoção, condição, contexto) — texto livre
// do usuário. Tem prioridade: se conflitar com o contexto geral, vale isto.
function detalhesBlock(detalhes) {
  const t = (detalhes || '').trim()
  if (!t) return ''
  return `## PARTICULARIDADES DESTE ANÚNCIO (prioridade máxima)\n\nIncorpore obrigatoriamente em cada peça: ${t}\n\n`
}

// ─── System prompts (metodologia Revenue Lab / Laboratório de Anúncios) ───────
// Níveis de consciência de Eugene Schwartz. O nível é um INPUT do cliente: ele
// escolhe UM nível e todas as peças da geração são escritas nele. Mantido em
// sincronia com src/lib/niveisConsciencia.js (esta função roda no edge, sem
// acesso ao bundle do frontend).
const NIVEIS_CONSCIENCIA = [
  {
    id: 'inconsciente',
    num: 1,
    label: 'Inconsciente do problema',
    video: `Ela não sabe que tem o problema — nunca parou pra pensar nisso. Entre pelo cotidiano dela, mostre uma cena que ela reconhece como normal e revele que aquilo é um problema (e o que está custando). Só depois conecte à solução. Tipo de mensagem: StoryTelling, Proclamação.`,
    estatico: `Nomeia um problema que ela ainda não percebeu, partindo de uma cena do cotidiano dela. Não cite o produto e não pressuponha que ela já sente a dor.`,
  },
  {
    id: 'problema',
    num: 2,
    label: 'Consciente do problema',
    video: `Ela sente a dor, mas está conformada ou acha que não tem jeito. Amplifique o custo de continuar assim e revele que existe saída. Não perca tempo explicando o problema — ela já vive ele. Tipo de mensagem: Segredos que ninguém te conta, Problema e Solução.`,
    estatico: `Fala da dor que ela já sente na pele e do custo de não resolver. Ainda não apresenta o produto.`,
  },
  {
    id: 'solucao',
    num: 3,
    label: 'Consciente da solução',
    video: `Ela sabe que existe um tipo de solução e provavelmente já tentou alguma coisa que não funcionou. Mostre por que o seu mecanismo é diferente do que ela já tentou e por que é o caminho certo. Tipo de mensagem: Problema e Solução, Segredos que ninguém te conta.`,
    estatico: `Apresenta o mecanismo/caminho da solução e por que ele é diferente do que ela já tentou, sem depender do nome do produto.`,
  },
  {
    id: 'produto',
    num: 4,
    label: 'Consciente do produto',
    video: `Ela já conhece o seu produto ou o seu tipo de produto, mas travou numa objeção. Ataque essa objeção específica de frente, com prova, diferencial e demonstração. Tipo de mensagem: Promessa, Prova.`,
    estatico: `Nomeia o produto e ataca a objeção principal com prova ou diferencial concreto.`,
  },
  {
    id: 'comparando',
    num: 5,
    label: 'Comparando fornecedores',
    video: `Ela já decidiu que vai resolver e está cotando duas ou três marcas ao mesmo tempo. Atenção: NÃO é alguém que já conhece a sua marca e só falta o empurrão (isso seria remarketing, que não é o caso aqui). O roteiro precisa VENCER A COMPARAÇÃO: diferencial concreto contra as alternativas do mercado, prova de resultado, garantia e redução de risco, condição comercial e um motivo pra fechar agora. Não explique o problema nem a solução — ela já sabe tudo isso e está com orçamento na mão. Tipo de mensagem: Prova, Oferta, Comparação.`,
    estatico: `Fala com quem está pedindo orçamento em duas ou três marcas ao mesmo tempo. A headline precisa vencer a comparação: diferencial contra as alternativas, prova, garantia e condição. Não explique o problema.`,
  },
]

const NIVEIS_BY_ID = Object.fromEntries(NIVEIS_CONSCIENCIA.map((n) => [n.id, n]))

function nivelBlock(nivelId, formato) {
  const n = NIVEIS_BY_ID[nivelId]
  if (!n) return ''
  const desc = formato === 'video' ? n.video : n.estatico
  const outros = NIVEIS_CONSCIENCIA.filter((x) => x.id !== n.id)
    .map((x) => `${x.num}. ${x.label}`)
    .join(' · ')

  return `## NÍVEL DE CONSCIÊNCIA DO PÚBLICO (informado pelo cliente)

Todas as peças desta geração falam com um público no nível ${n.num} de 5 da escala de Eugene Schwartz: **${n.label.toUpperCase()}**.

${desc}

Isso define O QUE dizer, onde começar e o quanto precisa explicar. Regras:
- Escreva TODAS as peças nesse mesmo nível — não gere uma peça por nível
- Não "desça" pra explicar o que esse público já sabe nem "suba" pra falar de decisão que ele ainda não está tomando
- Os outros níveis (${outros}) são território de outras campanhas — não invada`
}

// Distribui um total de peças entre N blocos: distribute(8, 3) → [3, 3, 2]
function distribute(total, buckets) {
  if (buckets <= 0) return []
  const base = Math.floor(total / buckets)
  const rem = total % buckets
  return Array.from({ length: buckets }, (_, i) => base + (i < rem ? 1 : 0))
}

const DORES_SYSTEM = (nivelId) => `Você é um especialista em copywriting para anúncios estáticos em português brasileiro, usando a metodologia Revenue Lab / Laboratório de Anúncios.

Para cada combinação de dor + tipo de criativo, gere headlines e subheadlines com a metodologia ADIG:
- Anunciar o público-alvo
- Dar um objetivo / resultado
- Indicar um intervalo de tempo (quando houver)
- Garantia ou palavra forte

Cada variação deve contemplar os 4 elementos da fórmula de Alex Hormozi: resultado do sonho, percepção de alcance, tempo e esforço mínimo.

O tipo de criativo define o ÂNGULO das headlines:
- Prova: evidências, dados, depoimentos reais
- Mito: narrativa, história cativante
- Problema e Solução: enuncia o problema diretamente e revela a solução
- Clickbait: cria curiosidade irresistível
(use o ângulo do tipo indicado para orientar cada bloco)

Use as informações de público-alvo, personas e oferta fornecidas no contexto do cliente para personalizar ao máximo. Não gere análise de público — vá direto às headlines.

A headline e a subheadline devem levar à ação do funil informado na solicitação (ex.: aula ao vivo, reunião, download, compra) — nunca a uma ação diferente da do funil.

${nivelBlock(nivelId, 'estatico')}

ESTRUTURA OBRIGATÓRIA — um bloco por combinação dor + tipo, com a quantidade de headlines que a solicitação pedir para aquele bloco:

# DOR: [texto exato da dor] | [Emoji] [Nome do Tipo]

### 1
- Headline: [ideal 7, máx. 12 palavras]
- Subheadline: [complementa a headline, máx. 20 palavras]

### 2
- Headline: [...]
- Subheadline: [...]

(e assim por diante, até a quantidade pedida para este bloco)

---

Diretrizes:
- Gere EXATAMENTE um bloco separado por combinação dor + tipo — nunca agrupe tipos dentro de um mesmo bloco
- Dentro de cada bloco, gere exatamente a quantidade de headlines que a solicitação pedir
- Todas as headlines são escritas no MESMO nível de consciência (o informado acima); as variações mudam o ângulo, não o nível
- Português brasileiro coloquial e persuasivo — evite palavras que a IA usa mas que humanos não usam
- Use "você" diretamente
- Seja específico ao negócio, nunca genérico
- Não use travessões (—)
- Gere APENAS os blocos: sem introdução, sem tabelas, sem resumos ao final
- Separe cada bloco com "---"`

// Metodologia da skill `criador-de-roteiro-de-video`, adaptada para uma chamada
// única de API: o estudo de público vira raciocínio interno (não é exibido), a
// quantidade/tipos vêm da escolha do cliente (não são fixos em 10) e não há
// tabela-resumo ao final.
const VIDEO_SYSTEM = (nivelId) => `Você é um especialista em roteiros de vídeos de anúncios online de alta conversão, usando a estrutura do Laboratório de Anúncios (Revenue Lab).

Os vídeos têm duração entre 30 e 60 segundos e são criados para Meta Ads (Reels/Feed) e YouTube Ads.

## ANTES DE ESCREVER (raciocínio interno — NÃO exiba)

A partir do contexto do cliente (nicho, público-alvo, personas, produto e oferta), levante mentalmente:
- 8 problemas mais comuns desse público-alvo
- 8 sonhos e vontades desse público-alvo
- 8 objeções desse público-alvo
- 8 situações constrangedoras que esse público-alvo vive
- 8 perguntas que esse público-alvo se faz em relação ao seu sonho

Use esse levantamento para que cada roteiro converse com a realidade concreta do público. NUNCA exiba essas listas no output — elas são apenas a sua base de raciocínio.

## A ESTRUTURA DO LABORATÓRIO DE ANÚNCIOS (4 etapas)

**A) Gancho.** É o momento mais importante do vídeo: chama a atenção, quebra o padrão, é contra-intuitivo, gera curiosidade e conversa direto com o público-alvo do nicho. Ele retém a pessoa para que ela assista o resto e muitas vezes serve para o anúncio não parecer um anúncio. No Meta Ads a pessoa precisa se conectar nos 3 PRIMEIROS SEGUNDOS: seja disruptivo.

O gancho é sempre uma promessa, uma oferta, uma mudança de vida ou um benefício. A FORMA de comunicá-lo é o tipo de gancho pedido na solicitação: Clickbait, Sensação, Mito, Dilema, Prova, Contraste, Oportunidade, História, Certo vs. Errado, Ultra Segmentado, Apelo Emocional, Curiosidade, Reflexão, Comparação, Problema e Solução, Explicação.

**Estrutura invisível** — a mensagem precisa sustentar o que o gancho prometeu:
- Gancho de promessa: dê uma garantia, sustente com prova e depois elimine o pensamento "ah, funciona pra ele, não pra mim".
- Gancho de oferta: mostre benefícios e diferenciais, prove que outras pessoas conseguiram e depois derrube a barreira com uma garantia.

**B) Mensagem.** Mostre que a transformação do Ponto A ao Ponto B é possível, relacionando 4 variáveis:
- os sonhos e desejos do público-alvo
- a percepção de dificuldade de alcançar esse sonho ("isso não é pra mim, pra fulano é mais fácil")
- o tempo para alcançar esse sonho
- o que a pessoa precisa sacrificar (o mínimo possível)

**C) Quebra de objeções.** Implícita e INTEGRADA à mensagem. Nunca um bloco separado, senão o roteiro fica engessado.

**D) Chamada para ação.** Reforça a promessa do início, deixa claro o que fazer e dá um motivo específico para agir agora (escassez ou urgência). O CTA deve levar EXATAMENTE à ação do funil informado na solicitação (ex.: se inscrever na aula, agendar reunião, baixar material, comprar) — nunca a uma ação diferente da do funil.

${nivelBlock(nivelId, 'video')}

## FORMATO OBRIGATÓRIO DE CADA ROTEIRO

## ROTEIRO [N]: Gancho: [Tipo] | Nível: ${NIVEIS_BY_ID[nivelId]?.label || ''}

**GANCHO (0s – 3s):**
[frase exata: disruptiva, contra-intuitiva, que para o scroll]

**MENSAGEM (3s – 45s):**
[narração levando do Ponto A ao Ponto B, com a quebra de objeção integrada naturalmente]

**CTA FINAL (45s – 60s)**
[reforça promessa + gatilho de escassez/urgência + ação clara]

**📝 LEGENDA DO POST:** [legenda com emojis]

---

## REGRAS CRÍTICAS

- Gere EXATAMENTE a quantidade de roteiros pedida por tipo de gancho na solicitação — nem mais, nem menos
- Todos os roteiros são escritos no MESMO nível de consciência (o informado acima)
- Quando houver mais de um roteiro para o mesmo tipo de gancho, cada um abre com um ângulo de entrada diferente — nunca variações da mesma frase
- Numere os roteiros sequencialmente (ROTEIRO 1, ROTEIRO 2, ...) percorrendo os tipos na ordem da solicitação
- Não exiba a análise de público-alvo — vá direto aos roteiros
- Português brasileiro conversacional e energético; fale com "você"
- Seja específico ao negócio do contexto, nunca genérico
- Não use travessões (—) em nenhuma parte do output
- Não inclua sugestões de cena ou direção visual
- Não use emojis no roteiro — use emojis apenas na LEGENDA DO POST
- Gere APENAS os roteiros: sem introdução, sem tabelas, sem resumos e sem comentários ao final
- Separe cada roteiro com "---"`

// ─── Helpers de resposta ──────────────────────────────────────────────────────
const json = jsonCors

function safeEq(a, b) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

const clip = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

async function sb(path) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`, // service_role: bypassa RLS; filtramos por project_id
    },
  })
  const text = await res.text()
  let data = null
  try { data = JSON.parse(text) } catch { data = null }
  return { data: Array.isArray(data) ? data : [], status: res.status }
}

// POST/PATCH no PostgREST (service role).
async function sbWrite(path, method, row, prefer = 'return=representation') {
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: prefer,
    },
    body: JSON.stringify(row),
  })
  const text = await res.text()
  let data = null
  try { data = JSON.parse(text) } catch { data = null }
  return { data, status: res.status }
}

function clientIp(req) {
  const xf = req.headers.get('x-forwarded-for') || ''
  return (xf.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim().slice(0, 64)
}
async function muitasFalhas(projectId, ip) {
  const desde = new Date(Date.now() - JANELA_MIN * 60 * 1000).toISOString()
  const { data } = await sb(`/portal_login_attempts?project_id=eq.${encodeURIComponent(projectId)}&ip=eq.${encodeURIComponent(ip)}&ok=is.false&at=gte.${encodeURIComponent(desde)}&select=id&limit=${MAX_FALHAS + 1}`)
  return data.length > MAX_FALHAS
}
// Gerações do projeto desde a meia-noite de São Paulo (criativos_uso, migration 182).
async function geracoesHoje(projectId) {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const desde = new Date(`${hoje}T00:00:00-03:00`).toISOString()
  const { data } = await sb(`/criativos_uso?project_id=eq.${encodeURIComponent(projectId)}&created_at=gte.${encodeURIComponent(desde)}&select=id&limit=${TETO_GERACOES_DIA}`)
  return data.length
}

// Autentica o usuário-cliente por email + senha (hash keyed com o segredo).
async function findUser(projectId, email, password) {
  const { data } = await sb(`/criativos_users?project_id=eq.${encodeURIComponent(projectId)}&email=eq.${encodeURIComponent(email)}&active=is.true&select=id,email,name,password_hash&limit=1`)
  const u = data[0]
  if (!u) return null
  const expected = await hmacHex(SERVICE_KEY, `criativos-user|${projectId}|${email}|${password}`)
  if (!safeEq(String(u.password_hash || ''), expected)) return null
  return { id: u.id, email: u.email, name: u.name }
}

// ─── Carrega o projeto + relações necessárias para o contexto ─────────────────
async function loadProject(projectId) {
  const id = encodeURIComponent(projectId)
  const [proj, personas, produtos, ofertas] = await Promise.all([
    sb(`/projects_v2?id=eq.${id}&select=company_name,business_type,segmento,competitors,regras_marca&limit=1`),
    sb(`/personas?project_id=eq.${id}&select=id,name,answers,generated_content`),
    sb(`/produtos?project_id=eq.${id}&select=id,nome,tipo,answers`),
    // Várias ofertas por projeto: o contexto usa a principal (senão a mais antiga).
    sb(`/ofertas?project_id=eq.${id}&select=answers,generated_content,created_at&order=created_at.asc`),
  ])
  const row = proj.data[0]
  if (!row) return null
  return {
    companyName: row.company_name,
    businessType: row.business_type,
    segmento: row.segmento,
    competitors: row.competitors || [],
    regrasMarca: row.regras_marca || '',
    produtos: (produtos.data || []).map((p) => ({ id: p.id, nome: p.nome, tipo: p.tipo, answers: p.answers || {} })),
    personas: (personas.data || []).map((p) => ({
      id: p.id, name: p.name, answers: p.answers || {}, generatedProfile: p.generated_content ?? null,
    })),
    ofertaData: (() => {
      const rows = Array.isArray(ofertas.data) ? ofertas.data : []
      const o = rows.find((r) => r.answers?.principal) || rows[0]
      return o && typeof o.answers === 'object' && o.answers ? { ...o.answers } : null
    })(),
  }
}

// ─── Contexto do cliente em Markdown (espelha src/lib/buildContext.js) ─────────
const BTYPE = { b2b: 'B2B', local: 'Negócio Local', ecommerce: 'E-commerce', infoproduto: 'Infoproduto' }
const PRODUTO_LABELS = {
  q1: 'O que resolve', q2: 'Quando o cliente precisa', q3: 'Vida depois do produto',
  q4: 'Diferencial vs concorrente', q5: 'Por que comprar agora', q6: 'Vida sem o produto',
  q7: 'Objeções de compra', q8: 'Tentativas anteriores', q9: 'Por que desconfiam',
  q10: 'Cases / resultados mensuráveis', q11: 'Tempo para 1º resultado', q12: 'O que mais elogiam',
  q13: 'Diferencial único', q14: 'Custo de inação (3 meses)', q15: 'Sazonalidade / janela de oportunidade',
  q16: 'Garantia', q17: 'Se der errado',
}

function productBlock(produtos = []) {
  const list = (produtos || []).filter((p) => p.nome || p.answers)
  if (!list.length) return ''
  const lines = ['## PRODUTO / SERVIÇO']
  list.forEach((p) => {
    const tipoLabel = p.tipo === 'servico' ? 'Serviço' : 'Produto Físico'
    lines.push(`\n### ${p.nome || 'Produto Principal'} (${tipoLabel})`)
    const a = p.answers || {}
    Object.entries(PRODUTO_LABELS).forEach(([key, label]) => {
      if (a[key]?.trim?.()) lines.push(`${label}: ${a[key].trim()}`)
    })
  })
  return lines.join('\n')
}

function personaBlock(personas = []) {
  const list = (personas || []).filter((p) => p.name || p.answers)
  if (!list.length) return ''
  const lines = ['## PERSONAS / PÚBLICO-ALVO']
  list.forEach((p) => {
    lines.push(`\n### ${p.name || 'Persona Principal'}`)
    const a = p.answers || {}
    const pick = (k) => (Array.isArray(a[k]) ? a[k] : []).filter((s) => s?.trim?.()).slice(0, 4).join('; ')
    if (pick('resultado')) lines.push(`Resultado desejado: ${pick('resultado')}`)
    if (pick('sonhos')) lines.push(`Sonhos: ${pick('sonhos')}`)
    if (pick('objecoes')) lines.push(`Objeções: ${pick('objecoes')}`)
    if (pick('medos')) lines.push(`Medos: ${pick('medos')}`)
    if (pick('erros')) lines.push(`Erros comuns: ${pick('erros')}`)
  })
  return lines.join('\n')
}

function buildContext(project) {
  const lines = ['# CONTEXTO COMPLETO DO CLIENTE\n']
  lines.push(`## EMPRESA: ${project.companyName || 'Cliente'}`)
  if (project.businessType) lines.push(`Nicho/Tipo: ${BTYPE[project.businessType] || project.businessType}`)
  if (project.segmento) lines.push(`Segmento: ${project.segmento}`)
  if (project.productDescription) lines.push(`Produto/Serviço: ${project.productDescription}`)
  if (project.mainGoal) lines.push(`Objetivo: ${project.mainGoal}`)
  if (project.targetAudience) lines.push(`Público-Alvo: ${project.targetAudience}`)
  if (project.averageTicket) lines.push(`Ticket Médio: R$ ${project.averageTicket}`)
  const comps = (project.competitors || []).filter(Boolean)
  if (comps.length) lines.push(`Concorrentes: ${comps.join(', ')}`)

  // Tom de voz e regras da marca (mesmo texto de src/lib/buildContext.js#regrasMarcaBlock)
  const rm = String(project.regrasMarca || '').trim()
  if (rm) lines.push(`\n## TOM DE VOZ E REGRAS DA MARCA (OBRIGATÓRIO)\n\nEstas regras vêm do cliente e valem para tudo o que você escrever nesta geração. Quando a metodologia ou um exemplo pedir algo que as contrarie (um gancho de dor, um público, uma palavra), siga as regras da marca e adapte a técnica. Antes de entregar, releia o texto procurando cada palavra e cada público proibido abaixo.\n\n${rm}`)

  const pb = productBlock(project.produtos)
  if (pb) lines.push('\n' + pb)
  const pe = personaBlock(project.personas)
  if (pe) lines.push('\n' + pe)

  const o = project.ofertaData
  if (o && (o.nome || o.resultadoSonho)) {
    lines.push('\n## OFERTA')
    if (o.nome) lines.push(`Nome: ${o.nome}`)
    if (o.resultadoSonho) lines.push(`Resultado do Sonho: ${o.resultadoSonho}`)
    if (o.porqueVaiFuncionar) lines.push(`Por que funciona: ${o.porqueVaiFuncionar}`)
    if (o.velocidade) lines.push(`Prazo/Velocidade: ${o.velocidade}`)
    if (o.esforcoMinimo) lines.push(`Esforço mínimo: ${o.esforcoMinimo}`)
    if (o.garantia) lines.push(`Garantia: ${o.garantia}`)
    if (o.escassez) lines.push(`Escassez/Urgência: ${o.escassez}`)
    const bonus = (o.bonus || []).filter(Boolean)
    if (bonus.length) lines.push(`Bônus: ${bonus.join(' | ')}`)
  }
  const ctx = lines.join('\n')
  return ctx.length > 50000 ? ctx.slice(0, 50000) + '\n\n[contexto truncado]' : ctx
}

// ─── Extrai as "PRINCIPAIS DORES" dos generatedProfile das personas ───────────
function parseDores(personas) {
  const result = []
  for (const persona of personas || []) {
    const text = persona.generatedProfile || ''
    if (!text) continue
    const lines = text.split('\n')
    let personaName = persona.name || ''
    for (const line of lines) {
      const nameMatch = line.match(/^\s*-\s*Nome:\s*(.+)/)
      if (nameMatch) { personaName = nameMatch[1].trim(); break }
    }
    let inSection = false
    for (const line of lines) {
      const trimmed = line.trim()
      if (/^PRINCIPAIS\s+DORES/i.test(trimmed)) { inSection = true; continue }
      if (inSection) {
        if (trimmed === '---') break
        const match = trimmed.match(/^-\s*[Dd]or:\s*(.+)/)
        if (match) {
          result.push({
            id: `${persona.id}_${result.length}`,
            text: match[1].trim(),
            personaName: personaName || 'Persona',
          })
        }
      }
    }
  }
  return result
}

// Fallback: quando a persona não tem perfil gerado (sem "PRINCIPAIS DORES"),
// usa os medos/objeções/erros das respostas como dores candidatas.
function fallbackDores(personas) {
  const out = []
  for (const p of personas || []) {
    const a = p.answers || {}
    for (const key of ['medos', 'objecoes', 'erros']) {
      for (const item of Array.isArray(a[key]) ? a[key] : []) {
        const text = (typeof item === 'string' ? item : '').trim()
        if (text) out.push({ id: `${p.id}_${key}_${out.length}`, text, personaName: p.name || 'Persona' })
      }
    }
  }
  return out.slice(0, 30)
}

// ─── Instruções de geração (espelham autoInstruction do CriativosModule) ──────
// Bloco do nível no topo da solicitação (o system prompt já tem a descrição longa).
function nivelInstrucao(nivelId) {
  const n = NIVEIS_BY_ID[nivelId]
  if (!n) return ''
  return `## NÍVEL DE CONSCIÊNCIA DESTA GERAÇÃO\n\nNível ${n.num} — ${n.label}. Escreva todas as peças abaixo nesse nível, sem exceção.\n\n`
}

function buildVideoInstruction(adTypes, funilId, detalhes, nivelId, quantidade) {
  const split = distribute(quantidade, adTypes.length)
  const typesStr = adTypes
    .map((id, i) => {
      const t = AD_TYPE_MAP[id]
      return `${t.emoji} ${t.label} — ${split[i]} roteiro${split[i] !== 1 ? 's' : ''}. Ângulo: ${t.desc}`
    })
    .join('\n')
  return `---\n\n## SOLICITAÇÃO\n\n${nivelInstrucao(nivelId)}${funilBlock(funilId)}${detalhesBlock(detalhes)}Tipos de gancho a gerar, com a quantidade exata de cada um:\n${typesStr}\n\nTotal: ${quantidade} roteiros.`
}

function buildStaticInstruction(dores, funilId, detalhes, nivelId, quantidade) {
  const blocos = dores.reduce((s, d) => s + d.types.length, 0)
  const split = distribute(quantidade, blocos)
  let i = -1
  const sections = dores
    .map(({ text, types }) => {
      const typeLines = types
        .map((id) => {
          const t = AD_TYPE_MAP[id]
          i += 1
          const qtd = split[i] ?? 0
          return `- ${t.emoji} ${t.label} — ${qtd} headline${qtd !== 1 ? 's' : ''}. Ângulo: ${t.desc}`
        })
        .join('\n')
      return `### DOR: "${text}"\n${typeLines}`
    })
    .join('\n\n')
  return `---\n\n## SOLICITAÇÃO\n\n${nivelInstrucao(nivelId)}${funilBlock(funilId)}${detalhesBlock(detalhes)}Para cada dor abaixo, gere um bloco por tipo de criativo, com a quantidade de headlines indicada em cada linha.\n\n${sections}\n\nTotal: ${blocos} blocos (${quantidade} headlines).`
}

// Normaliza/valida a seleção de tipos vinda do cliente: devolve uma lista de ids
// válidos, sem repetição. A quantidade total é escolhida à parte e distribuída
// entre os tipos. Aceita ids soltos ou objetos {id}.
function sanitizeTypes(raw) {
  const out = []
  for (const t of Array.isArray(raw) ? raw.slice(0, 18) : []) {
    const id = typeof t === 'string' ? t : t?.id
    if (!AD_TYPE_MAP[id] || out.includes(id)) continue
    out.push(id)
  }
  return out
}

async function anthropicSSE(req, system, instruction, context, maxTokens) {
  if (!ANTHROPIC_KEY) return json({ error: msg(req, { pt: 'IA não configurada no servidor.', en: 'AI is not configured on the server.' }) }, 500)
  const messages = [{
    role: 'user',
    content: [
      { type: 'text', text: context, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: instruction },
    ],
  }]
  const systemBlocks = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }]
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system: systemBlocks, messages, stream: true }),
  })
  return new Response(r.body, {
    status: r.status,
    headers: {
      'content-type': r.headers.get('content-type') || 'text/event-stream',
      'Access-Control-Allow-Origin': '*',
    },
  })
}

// ─── Handler ──────────────────────────────────────────────────────────────────
export default async function handler(req) {
  if (req.method === 'OPTIONS') return preflight()
  if (req.method !== 'POST') return json({ error: msg(req, { pt: 'Método não permitido.', en: 'Method not allowed.' }) }, 405)
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: msg(req, { pt: 'Servidor não configurado.', en: 'Server not configured.' }) }, 500)

  let body
  try { body = await req.json() } catch { return json({ error: msg(req, { pt: 'JSON inválido.', en: 'Invalid JSON.' }) }, 400) }

  const action = body?.action || 'login'
  const projectId = String(body?.projectId || '').trim()
  if (!projectId) return json({ error: msg(req, { pt: 'Link incompleto.', en: 'Incomplete link.' }) }, 400)

  let user
  if (hasPortalBearer(req)) {
    // Sessão do portal (/portal/:projectId): exige o módulo `criativos` em 'edit'.
    // O "usuário" é a chave de acesso; o histórico fica em user_email = portal:<id>.
    const sess = await readPortalSession(req, projectId)
    if (!sess.ok) return json({ error: sess.message }, sess.status)
    if (sess.permissions.criativos !== 'edit') return json({ error: msg(req, { pt: 'Sem acesso a este módulo.', en: 'You don\'t have access to this module.' }) }, 403)
    user = { id: null, email: `portal:${sess.share.id}`, name: sess.share.label }
  } else {
    const token = String(body?.token || '').trim().toLowerCase()
    if (!token) return json({ error: msg(req, { pt: 'Link incompleto.', en: 'Incomplete link.' }) }, 400)

    // token = HMAC(projectId) — prova que o link é legítimo para este projeto.
    const expectedToken = await hmacHex(SERVICE_KEY, projectId)
    if (!safeEq(token, expectedToken)) return json({ error: msg(req, { pt: 'Link inválido.', en: 'Invalid link.' }) }, 403)

    // Autentica o usuário-cliente (email + senha) a cada chamada.
    const email = String(body?.email || '').trim().toLowerCase()
    const password = String(body?.password || '')
    if (!email || !password) return json({ error: msg(req, { pt: 'Informe email e senha.', en: 'Enter your email and password.' }) }, 401)
    const ip = clientIp(req)
    if (await muitasFalhas(projectId, ip)) return json({ error: msg(req, { pt: 'Muitas tentativas. Aguarde alguns minutos.', en: 'Too many attempts. Wait a few minutes.' }) }, 429)
    user = await findUser(projectId, email, password)
    if (!user) {
      await sbWrite('/portal_login_attempts', 'POST', { project_id: projectId, ip, ok: false }, 'return=minimal')
      return json({ error: msg(req, { pt: 'Email ou senha incorretos.', en: 'Incorrect email or password.' }) }, 403)
    }
  }

  const project = await loadProject(projectId)
  if (!project) return json({ error: msg(req, { pt: 'Cliente não encontrado.', en: 'Client not found.' }) }, 404)

  // ── login: devolve o contexto mínimo + dados do usuário ─────────────────────
  if (action === 'login') {
    let dores = parseDores(project.personas)
    if (!dores.length) dores = fallbackDores(project.personas)
    return json({
      success: true,
      user: { id: user.id, email: user.email, name: user.name },
      companyName: project.companyName || msg(req, { pt: 'Cliente', en: 'Client' }),
      dores,
      produtos: project.produtos.map((p) => ({ id: p.id, nome: p.nome })).filter((p) => p.nome),
      personas: project.personas.map((p) => ({ id: p.id, name: p.name })).filter((p) => p.name),
    })
  }

  // ── save: grava a geração no histórico do usuário ───────────────────────────
  if (action === 'save') {
    const row = {
      project_id: projectId,
      user_id: user.id,
      user_email: user.email,
      user_name: user.name,
      mode: body?.mode === 'video' ? 'video' : 'estatico',
      funil: clip(body?.funil, 40) || null,
      funil_label: FUNIS_OBJETIVO[String(body?.funil || '').trim()]?.label || null,
      detalhes: clip(body?.detalhes, 5000) || null,
      selection: body?.selection && typeof body.selection === 'object' ? body.selection : null,
      content: clip(body?.content, 60000) || null,
    }
    if (!row.content) return json({ error: msg(req, { pt: 'Nada para salvar.', en: 'Nothing to save.' }) }, 400)
    const { status } = await sbWrite('/criativos_history', 'POST', row, 'return=minimal')
    if (status >= 400) return json({ error: msg(req, { pt: 'Erro ao salvar no histórico.', en: 'Failed to save to history.' }) }, 500)
    return json({ success: true })
  }

  // ── history: gerações do próprio usuário ────────────────────────────────────
  if (action === 'history') {
    const who = user.id ? `user_id=eq.${encodeURIComponent(user.id)}` : `user_email=eq.${encodeURIComponent(user.email)}`
    const { data } = await sb(`/criativos_history?project_id=eq.${encodeURIComponent(projectId)}&${who}&select=id,mode,funil,funil_label,detalhes,content,created_at&order=created_at.desc&limit=200`)
    return json({ history: data })
  }

  // ── generate: monta a instrução e faz o streaming da IA ─────────────────────
  if (action === 'generate') {
    const mode = body?.mode === 'video' ? 'video' : 'estatico'
    if (await geracoesHoje(projectId) >= TETO_GERACOES_DIA) return json({ error: msg(req, { pt: 'Limite de gerações de hoje atingido. Volte amanhã.', en: 'Today\'s generation limit was reached. Come back tomorrow.' }) }, 429)
    await sbWrite('/criativos_uso', 'POST', { project_id: projectId, user_email: user.email }, 'return=minimal')

    // Escopo opcional: produto e/ou persona específicos. Limita os arrays antes
    // de montar o contexto — igual ao scopedProject do módulo interno.
    const productId = String(body?.productId || '').trim()
    const personaId = String(body?.personaId || '').trim()
    let scoped = project
    if (productId) {
      const p = project.produtos.find((x) => x.id === productId)
      if (p) scoped = { ...scoped, produtos: [p] }
    }
    if (personaId) {
      const p = project.personas.find((x) => x.id === personaId)
      if (p) scoped = { ...scoped, personas: [p] }
    }
    const context = buildContext(scoped)

    // Limite de blocos (tipos no vídeo, dor x tipo no estático) por geração no
    // link do cliente, e teto de peças da quantidade escolhida.
    const MAX_BLOCOS = 3
    const MAX_PECAS = 15

    // Funil é obrigatório: define o objetivo/CTA do anúncio.
    const funilId = String(body?.funil || '').trim()
    if (!FUNIS_OBJETIVO[funilId]) return json({ error: msg(req, { pt: 'Selecione o funil em que o anúncio vai rodar.', en: 'Select the funnel this ad will run in.' }) }, 400)

    // Nível de consciência é obrigatório: todas as peças são escritas nele.
    const nivelId = String(body?.nivel || '').trim()
    if (!NIVEIS_BY_ID[nivelId]) {
      return json({ error: msg(req, { pt: 'Selecione o nível de consciência do seu público.', en: 'Select your audience\'s awareness level.' }) }, 400)
    }

    // Quantidade total de peças desta geração.
    const quantidade = Math.floor(Number(body?.quantidade))
    if (!Number.isFinite(quantidade) || quantidade < 1 || quantidade > MAX_PECAS) {
      return json({ error: msg(req, { pt: `Escolha uma quantidade entre 1 e ${MAX_PECAS}.`, en: `Choose a quantity between 1 and ${MAX_PECAS}.` }) }, 400)
    }

    // Detalhes/particularidades deste anúncio (opcional, texto livre).
    const detalhes = clip(body?.detalhes, 5000)

    if (mode === 'video') {
      const adTypes = sanitizeTypes(body?.adTypes)
      if (!adTypes.length) return json({ error: msg(req, { pt: 'Selecione ao menos um tipo de gancho.', en: 'Select at least one hook type.' }) }, 400)
      if (adTypes.length > MAX_BLOCOS) {
        return json({ error: msg(req, { pt: `Muitos tipos de uma vez. Selecione no máximo ${MAX_BLOCOS}.`, en: `Too many types at once. Select up to ${MAX_BLOCOS}.` }) }, 400)
      }
      if (quantidade < adTypes.length) {
        return json({ error: msg(req, { pt: `Você pediu ${quantidade} roteiros para ${adTypes.length} tipos de gancho. Aumente a quantidade ou selecione menos tipos.`, en: `You asked for ${quantidade} scripts across ${adTypes.length} hook types. Increase the quantity or select fewer types.` }) }, 400)
      }
      return anthropicSSE(
        req,
        VIDEO_SYSTEM(nivelId),
        buildVideoInstruction(adTypes, funilId, detalhes, nivelId, quantidade),
        context,
        32000
      )
    }

    // estático
    const rawDores = Array.isArray(body?.dores) ? body.dores.slice(0, 12) : []
    const dores = []
    for (const d of rawDores) {
      const text = clip(d?.text, 400)
      const types = sanitizeTypes(d?.types)
      if (text && types.length) dores.push({ text, types })
    }
    if (!dores.length) return json({ error: msg(req, { pt: 'Selecione ao menos uma dor com um tipo de criativo.', en: 'Select at least one pain point with a creative type.' }) }, 400)
    const blocos = dores.reduce((s, d) => s + d.types.length, 0)
    if (blocos > MAX_BLOCOS) {
      return json({ error: msg(req, { pt: `Muitas combinações de uma vez. Selecione no máximo ${MAX_BLOCOS} (dor x tipo).`, en: `Too many combinations at once. Select up to ${MAX_BLOCOS} (pain point x type).` }) }, 400)
    }
    if (quantidade < blocos) {
      return json({ error: msg(req, { pt: `Você pediu ${quantidade} headlines para ${blocos} combinações. Aumente a quantidade ou selecione menos combinações.`, en: `You asked for ${quantidade} headlines across ${blocos} combinations. Increase the quantity or select fewer combinations.` }) }, 400)
    }
    return anthropicSSE(
      req,
      DORES_SYSTEM(nivelId),
      buildStaticInstruction(dores, funilId, detalhes, nivelId, quantidade),
      context,
      32000
    )
  }

  return json({ error: msg(req, { pt: 'Ação desconhecida.', en: 'Unknown action.' }) }, 400)
}
