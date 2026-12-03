// Card de preview de uma tarefa do VertaTask para o add-on do Google Workspace (Chat e Docs).
// Puro: recebe os dados já lidos e devolve o card (formato Card v2). Quem chama embrulha
// no formato de cada app (`respostaChat` / `respostaDocs`).
//
// O card aparece para todos do espaço do Chat (e para quem abrir o Doc), não só para quem
// colou o link: tarefa da lista pessoal vira um card neutro, sem título, e em espaço com
// convidados de fora (`resumido`) saem só título, status e o botão.
//
// Idioma: o do Google de quem disparou (`commonEventObject.userLocale`), pt por padrão.
// Status vem do ClickUp e não se traduz (como na tela).

const TEXTOS = {
  pt: {
    status: 'Status', responsaveis: 'Responsáveis', vencimento: 'Vencimento', prioridade: 'Prioridade',
    subtarefas: 'Subtarefas', abrir: 'Abrir no VertaTask', semResponsavel: 'Sem responsável',
    privadaTitulo: 'Tarefa privada', privadaTexto: 'Esta tarefa está na lista pessoal de alguém. Só quem tem a lista vê os detalhes.',
    naoEncontradaTitulo: 'Tarefa não encontrada', naoEncontradaTexto: 'O link não aponta para uma tarefa que exista no VertaTask.',
    arquivada: 'Arquivada', concluidaEm: 'Concluída em {data}',
    hoje: 'Hoje', amanha: 'Amanhã', ontem: 'Ontem (atrasada)', haDias: 'há {n} dias (atrasada)',
    subtarefasDe: '{c} de {t} concluídas', mais: '+{n}',
    prioridades: { urgent: 'Urgente', high: 'Alta', normal: 'Normal', low: 'Baixa' },
  },
  en: {
    status: 'Status', responsaveis: 'Assignees', vencimento: 'Due date', prioridade: 'Priority',
    subtarefas: 'Subtasks', abrir: 'Open in VertaTask', semResponsavel: 'Unassigned',
    privadaTitulo: 'Private task', privadaTexto: 'This task is in someone\'s personal list. Only its owner can see the details.',
    naoEncontradaTitulo: 'Task not found', naoEncontradaTexto: 'This link doesn\'t point to a task that exists in VertaTask.',
    arquivada: 'Archived', concluidaEm: 'Completed on {data}',
    hoje: 'Today', amanha: 'Tomorrow', ontem: 'Yesterday (overdue)', haDias: '{n} days ago (overdue)',
    subtarefasDe: '{c} of {t} done', mais: '+{n}',
    prioridades: { urgent: 'Urgent', high: 'High', normal: 'Normal', low: 'Low' },
  },
}

const CORES_PRIORIDADE = { urgent: '#d93025', high: '#e37400', normal: '#1a73e8', low: '#80868b' }
const FUSO = 'America/Sao_Paulo'
const MAX_PESSOAS = 4

export function idiomaDoLocale(locale) {
  return String(locale || '').toLowerCase().startsWith('en') ? 'en' : 'pt'
}

const preencher = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')

// O texto do card aceita um HTML mínimo (<b>, <font color>): escapar o que vem do banco.
export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

// A cor vai num atributo (<font color="...">): só hex, senão a cinza padrão.
const COR_PADRAO = '#80868b'
export function corSegura(cor) {
  return /^#[0-9a-f]{3,8}$/i.test(String(cor || '')) ? cor : COR_PADRAO
}

// 'yyyy-mm-dd' do instante no fuso de São Paulo
function diaSP(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function diasEntre(de, ate) {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000)
}

function formatarData(iso, { comHora, idioma }) {
  const d = new Date(iso)
  const locale = idioma === 'en' ? 'en-US' : 'pt-BR'
  const data = new Intl.DateTimeFormat(locale, { timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
  if (!comHora) return data
  const hora = new Intl.DateTimeFormat(locale, { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }).format(d)
  return `${data} ${hora}`
}

// Vencimento com o mesmo aviso da Lista: atrasada em vermelho, hoje em verde, amanhã em amarelo.
export function textoVencimento(tarefa, { idioma, agora = new Date() }) {
  const T = TEXTOS[idioma]
  if (!tarefa.data_vencimento) return null
  const quando = formatarData(tarefa.data_vencimento, { comHora: !!tarefa.vencimento_com_hora, idioma })
  if (tarefa.status_tipo === 'closed') return esc(quando)
  const n = diasEntre(diaSP(new Date(tarefa.data_vencimento)), diaSP(agora))
  if (n > 1) return `<font color="#d93025">${esc(quando)} · ${esc(preencher(T.haDias, { n }))}</font>`
  if (n === 1) return `<font color="#d93025">${esc(quando)} · ${esc(T.ontem)}</font>`
  if (n === 0) return `<font color="#188038">${esc(quando)} · ${esc(T.hoje)}</font>`
  if (n === -1) return `<font color="#e37400">${esc(quando)} · ${esc(T.amanha)}</font>`
  return esc(quando)
}

function linha(rotulo, texto, icone) {
  return { decoratedText: { topLabel: rotulo, text: texto, startIcon: { knownIcon: icone }, wrapText: true } }
}

function botaoAbrir(url, idioma) {
  return { buttonList: { buttons: [{ text: TEXTOS[idioma].abrir, onClick: { openLink: { url } } }] } }
}

// dados = { tipo: 'tarefa' | 'privada' | 'nao_encontrada', tarefa, status: { label, cor },
//           cliente, lista, pessoas: [nome], subtarefas: { total, concluidas } }
export function montarCard(dados, { url, idioma = 'pt', resumido = false, agora } = {}) {
  const T = TEXTOS[idioma] || TEXTOS.pt
  if (dados.tipo === 'privada') {
    return {
      titulo: T.privadaTitulo,
      card: {
        header: { title: T.privadaTitulo, subtitle: 'VertaTask' },
        sections: [{ widgets: [{ textParagraph: { text: esc(T.privadaTexto) } }, botaoAbrir(url, idioma)] }],
      },
    }
  }
  if (dados.tipo !== 'tarefa') {
    return {
      titulo: T.naoEncontradaTitulo,
      card: {
        header: { title: T.naoEncontradaTitulo, subtitle: 'VertaTask' },
        sections: [{ widgets: [{ textParagraph: { text: esc(T.naoEncontradaTexto) } }] }],
      },
    }
  }

  const t = dados.tarefa
  const titulo = t.titulo || '—'
  const subtitulo = [dados.cliente, dados.lista].filter(Boolean).join(' › ') || 'VertaTask'
  const widgets = []

  let status = dados.status?.label || t.status || '—'
  status = `<font color="${corSegura(dados.status?.cor)}">●</font> <b>${esc(String(status).toUpperCase())}</b>`
  if (t.arquivada) status += ` · ${esc(T.arquivada)}`
  else if (t.status_tipo === 'closed' && t.data_conclusao) {
    status += ` · ${esc(preencher(T.concluidaEm, { data: formatarData(t.data_conclusao, { comHora: false, idioma }) }))}`
  }
  widgets.push(linha(T.status, status, 'BOOKMARK'))

  if (!resumido) {
    const pessoas = dados.pessoas || []
    const nomes = pessoas.slice(0, MAX_PESSOAS).map(esc).join(', ')
    const resto = pessoas.length > MAX_PESSOAS ? ` ${preencher(T.mais, { n: pessoas.length - MAX_PESSOAS })}` : ''
    widgets.push(linha(T.responsaveis, pessoas.length ? nomes + resto : esc(T.semResponsavel), pessoas.length > 1 ? 'MULTIPLE_PEOPLE' : 'PERSON'))

    const venc = textoVencimento(t, { idioma, agora })
    if (venc) widgets.push(linha(T.vencimento, venc, 'CLOCK'))

    if (t.prioridade && T.prioridades[t.prioridade]) {
      widgets.push(linha(T.prioridade, `<font color="${CORES_PRIORIDADE[t.prioridade]}">⚑</font> ${esc(T.prioridades[t.prioridade])}`, 'STAR'))
    }

    if (dados.subtarefas?.total) {
      widgets.push(linha(T.subtarefas, esc(preencher(T.subtarefasDe, { c: dados.subtarefas.concluidas, t: dados.subtarefas.total })), 'DESCRIPTION'))
    }
  }

  widgets.push(botaoAbrir(url, idioma))
  return {
    titulo,
    card: {
      header: { title: titulo, subtitle: resumido ? 'VertaTask' : subtitulo },
      sections: [{ widgets }],
    },
  }
}

// Chat (add-on): anexa o card à mensagem de quem colou o link.
export function respostaChat({ card }, id) {
  return {
    hostAppDataAction: {
      chatDataAction: {
        updateInlinePreviewAction: { cardsV2: [{ cardId: `vertatask-${id || 'tarefa'}`, card }] },
      },
    },
  }
}

// Docs (smart chip): `title` é o texto do chip; o card abre ao passar o mouse.
export function respostaDocs({ card, titulo }) {
  return { action: { linkPreview: { title: titulo, previewCard: card } } }
}
