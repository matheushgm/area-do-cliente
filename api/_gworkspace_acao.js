// Ação "Criar tarefa no VertaTask" no menu (⋮) de uma mensagem do Google Chat. Puro: monta o
// formulário (diálogo), lê o envio e sugere a lista pelo espaço. Quem lê e grava é api/gworkspace.js.
//
// Fluxo: ⋮ na mensagem → evento de comando (appCommandPayload, id COMANDO_CRIAR_TAREFA) → o app
// abre o diálogo com título (1ª linha da mensagem), lista, responsável (quem clicou), vencimento e
// descrição (o texto da mensagem) → "Criar tarefa" volta como clique de botão (parâmetro
// acao=criarTarefa, com o espaço e a mensagem) → a tarefa é criada como a pessoa e o app responde
// na conversa com o card dela.
//
// O comando de barra /tarefa (COMANDO_NOVA_TAREFA) abre o mesmo formulário, com o título = o texto
// depois do comando e sem mensagem de origem.
//
// Lista sugerida, nesta ordem: a pasta que o time escolheu da última vez nesse espaço
// (gworkspace_espacos), a pasta cujo nome bate com o nome do espaço (nome da pasta, do projeto ou
// de um canal do chat ligado ao projeto) e, sem nada, nenhuma.

export const COMANDO_CRIAR_TAREFA = '1'
export const COMANDO_NOVA_TAREFA = '2'
export const COMANDOS_TAREFA = [COMANDO_CRIAR_TAREFA, COMANDO_NOVA_TAREFA]
export const ACAO_CRIAR = 'criarTarefa'
const MAX_TITULO = 120
const FUSO = 'America/Sao_Paulo'

const TEXTOS = {
  pt: {
    tituloDialogo: 'Nova tarefa no VertaTask',
    titulo: 'Título', lista: 'Lista', responsavel: 'Responsável', ninguem: 'Ninguém',
    vencimento: 'Vencimento', descricao: 'Descrição', criar: 'Criar tarefa',
    minhaLista: 'Minha lista pessoal',
    dicaLista: 'Sugerida pelo espaço. A escolha fica lembrada para este espaço.',
    semUsuarioTitulo: 'Não encontrei você no VertaTask',
    semUsuario: 'O e-mail {email} não é de um usuário ativo do VertaTask. Peça a um administrador para criar o seu acesso.',
    semEmail: 'O Google não informou o seu e-mail. Tente de novo em alguns minutos; se continuar, avise o suporte.',
    restrito: 'O seu acesso ao VertaTask não permite criar tarefas pelo Google Chat.',
    tituloVazio: 'Escreva o título da tarefa.',
    listaVazia: 'Escolha a lista.',
    listaInvalida: 'Essa lista não está mais disponível. Escolha outra.',
    erro: 'Não consegui criar a tarefa. Tente de novo.',
    criada: '**{nome}** criou uma tarefa no VertaTask a partir desta mensagem.',
    criadaSemNome: 'Tarefa criada no VertaTask a partir desta mensagem.',
    origem: 'Criada no Google Chat a partir da mensagem de {autor} em {espaco}, {data}.',
    origemSemEspaco: 'Criada no Google Chat a partir da mensagem de {autor}, {data}.',
    criadaBarra: '**{nome}** criou uma tarefa no VertaTask.',
    criadaBarraSemNome: 'Tarefa criada no VertaTask.',
    origemBarra: 'Criada no Google Chat com o comando /tarefa em {espaco}, {data}.',
    origemBarraSemEspaco: 'Criada no Google Chat com o comando /tarefa, {data}.',
    abrirMensagem: 'Abrir a mensagem',
    alguem: 'alguém',
  },
  en: {
    tituloDialogo: 'New task in VertaTask',
    titulo: 'Title', lista: 'List', responsavel: 'Assignee', ninguem: 'Nobody',
    vencimento: 'Due date', descricao: 'Description', criar: 'Create task',
    minhaLista: 'My personal list',
    dicaLista: 'Suggested from this space. Your choice is remembered for this space.',
    semUsuarioTitulo: 'You were not found in VertaTask',
    semUsuario: 'The email {email} does not belong to an active VertaTask user. Ask an administrator to create your access.',
    semEmail: 'Google did not send your email. Try again in a few minutes; if it keeps happening, contact support.',
    restrito: 'Your VertaTask access does not allow creating tasks from Google Chat.',
    tituloVazio: 'Type the task title.',
    listaVazia: 'Choose the list.',
    listaInvalida: 'That list is no longer available. Choose another one.',
    erro: 'Could not create the task. Please try again.',
    criada: '**{nome}** created a VertaTask task from this message.',
    criadaSemNome: 'VertaTask task created from this message.',
    origem: 'Created in Google Chat from a message by {autor} in {espaco}, {data}.',
    origemSemEspaco: 'Created in Google Chat from a message by {autor}, {data}.',
    criadaBarra: '**{nome}** created a VertaTask task.',
    criadaBarraSemNome: 'VertaTask task created.',
    origemBarra: 'Created in Google Chat with the /tarefa command in {espaco}, {data}.',
    origemBarraSemEspaco: 'Created in Google Chat with the /tarefa command, {data}.',
    abrirMensagem: 'Open the message',
    alguem: 'someone',
  },
}

export const textos = (idioma) => TEXTOS[idioma] || TEXTOS.pt
const preencher = (s, vars) => String(s).replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''))

// ─── Evento ───────────────────────────────────────────────────────────────────

// Comando do menu da mensagem? Devolve o id do comando ou null.
export function comandoDoEvento(evento) {
  const meta = evento?.chat?.appCommandPayload?.appCommandMetadata
  return meta?.appCommandId != null ? String(meta.appCommandId) : null
}

export function emailDoEvento(evento) {
  const e = evento?.chat?.user?.email || ''
  return String(e).trim().toLowerCase() || null
}

const valorTexto = (inputs, nome) => inputs?.[nome]?.stringInputs?.value?.[0] ?? ''

// Lê o formulário enviado. Data do calendário vem em ms (meia-noite UTC do dia escolhido).
export function lerFormulario(evento) {
  const inputs = evento?.commonEventObject?.formInputs || {}
  const ms = inputs.vencimento?.dateInput?.msSinceEpoch
  const dia = ms != null && ms !== '' ? new Date(Number(ms)).toISOString().slice(0, 10) : null
  const resp = valorTexto(inputs, 'responsavel')
  return {
    titulo: String(valorTexto(inputs, 'titulo')).trim(),
    lista: String(valorTexto(inputs, 'lista')).trim() || null,
    responsavel: resp && resp !== '-' ? resp : null,
    // meio-dia de São Paulo, como a tela grava data sem hora (deInputDate em src/lib/tarefas.js)
    vencimento: dia ? `${dia}T12:00:00-03:00` : null,
    descricao: String(valorTexto(inputs, 'descricao')).trim(),
  }
}

// ─── Lista sugerida ───────────────────────────────────────────────────────────

export function chaveNome(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

// Nomes curtos e genéricos não valem para comparar por "contém" (ex.: "dux" sim, "a" não).
export const MIN_CONTIDO = 3
// A agência também é um cliente cadastrado, mas "Nomus <> Verta" é do Nomus: dentro de um nome maior, ela não conta.
export const DA_CASA = new Set(['verta', 'revenue lab', 'revenuelab'])

// candidatos: [{ pastaId, nomes: [string] }]. Devolve o pastaId ou null.
// 1) nome do espaço igual a um nome; 2) um nome inteiro aparece como palavra(s) dentro do nome do
// espaço ("Verta x Connu" → "Connu"); vence o nome mais longo, e empate entre pastas não sugere nada.
export function pastaPeloNome(nomeEspaco, candidatos) {
  const alvo = chaveNome(nomeEspaco)
  if (!alvo) return null
  const iguais = new Set(candidatos.filter((c) => c.nomes.some((n) => chaveNome(n) === alvo)).map((c) => c.pastaId))
  if (iguais.size === 1) return [...iguais][0]
  if (iguais.size > 1) return null

  const comEspacos = ` ${alvo} `
  let melhor = null
  for (const c of candidatos) {
    for (const n of c.nomes) {
      const k = chaveNome(n)
      if (k.length < MIN_CONTIDO || DA_CASA.has(k) || !comEspacos.includes(` ${k} `)) continue
      if (!melhor || k.length > melhor.tam) melhor = { pastaId: c.pastaId, tam: k.length, empate: false }
      else if (k.length === melhor.tam && c.pastaId !== melhor.pastaId) melhor.empate = true
    }
  }
  return melhor && !melhor.empate ? melhor.pastaId : null
}

// Itens da lista suspensa: as listas da pasta sugerida (Geral primeiro), a lista pessoal de quem
// clicou e, de cada outro cliente, só a lista principal (a Geral, ou a que vier primeiro na mesma
// ordem). O Chat recusa a lista suspensa com mais de MAX_ITENS opções ("erro no servidor"; com todas
// as listas eram 167). listas: [{ id, nome, pastaId, cliente, pessoal, semClickup }].
export const MAX_ITENS = 100
export function itensDeLista(listas, { pastaSugerida, idioma }) {
  const T = textos(idioma)
  // "Geral" primeiro, depois as que têm "geral" no nome, o resto e, no fim, as que não existem no ClickUp
  // (ex.: "🤖 Agentes", alimentada pelo Escritório)
  const peso = (l) => {
    const k = chaveNome(l.nome)
    return l.semClickup ? 3 : k === 'geral' ? 0 : ` ${k} `.includes(' geral ') ? 1 : 2
  }
  const geralPrimeiro = (a, b) => peso(a) - peso(b) || a.nome.localeCompare(b.nome, 'pt-BR')
  const daPasta = listas.filter((l) => !l.pessoal && pastaSugerida && l.pastaId === pastaSugerida).sort(geralPrimeiro)
  const pessoal = listas.filter((l) => l.pessoal)
  const principal = new Map()
  for (const l of listas) {
    if (l.pessoal || (pastaSugerida && l.pastaId === pastaSugerida)) continue
    const atual = principal.get(l.pastaId)
    if (!atual || geralPrimeiro(l, atual) < 0) principal.set(l.pastaId, l)
  }
  const resto = [...principal.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, 'pt-BR'))
  const rotulo = (l) => (l.pessoal ? T.minhaLista : `${l.cliente} › ${l.nome}`)
  return [...daPasta, ...pessoal, ...resto].slice(0, MAX_ITENS).map((l, i) => ({
    text: rotulo(l), value: l.id, selected: i === 0 && daPasta.length > 0,
  }))
}

// ─── Diálogo ──────────────────────────────────────────────────────────────────

export function tituloDaMensagem(texto) {
  const linha = String(texto || '').split('\n').map((s) => s.trim()).find(Boolean) || ''
  const limpa = linha.replace(/[*_~`]/g, '').trim()
  return limpa.length > MAX_TITULO ? `${limpa.slice(0, MAX_TITULO - 1).trimEnd()}…` : limpa
}

// Abre o diálogo (RenderActions pushCard). parametros vão no botão e voltam no envio.
export function dialogoCriar({ idioma, endpoint, titulo, descricao, itensLista, sugerida, pessoas, usuarioId, parametros }) {
  const T = textos(idioma)
  const widgets = [
    { textInput: { name: 'titulo', label: T.titulo, type: 'SINGLE_LINE', value: titulo || '' } },
    {
      selectionInput: {
        name: 'lista', label: T.lista, type: 'DROPDOWN', items: itensLista,
      },
    },
  ]
  if (sugerida) widgets.push({ textParagraph: { text: `<font color="#80868b">${T.dicaLista}</font>` } })
  widgets.push(
    {
      selectionInput: {
        name: 'responsavel', label: T.responsavel, type: 'DROPDOWN',
        items: [
          { text: T.ninguem, value: '-', selected: !usuarioId },
          ...pessoas.map((p) => ({ text: p.nome, value: p.id, selected: p.id === usuarioId })),
        ],
      },
    },
    { dateTimePicker: { name: 'vencimento', label: T.vencimento, type: 'DATE_ONLY' } },
    { textInput: { name: 'descricao', label: T.descricao, type: 'MULTIPLE_LINE', value: descricao || '' } },
    {
      buttonList: {
        // sem `type`: o campo não existe para add-on ("unavailable for Google Workspace add-ons")
        buttons: [{
          text: T.criar,
          onClick: {
            action: {
              function: endpoint,
              parameters: Object.entries({ acao: ACAO_CRIAR, ...parametros })
                .filter(([, v]) => v != null && v !== '')
                .map(([key, value]) => ({ key, value: String(value) })),
            },
          },
        }],
      },
    },
  )
  return { action: { navigations: [{ pushCard: { header: { title: T.tituloDialogo }, sections: [{ widgets }] } }] } }
}

// Diálogo só com um aviso (usuário não encontrado etc.).
export function dialogoAviso({ titulo, texto }) {
  return {
    action: {
      navigations: [{
        pushCard: { header: { title: titulo }, sections: [{ widgets: [{ textParagraph: { text: texto } }] }] },
      }],
    },
  }
}

// Aviso rápido sem fechar o diálogo (campo faltando, erro).
export const avisoRapido = (texto) => ({ action: { notification: { text: texto } } })

// Fecha o formulário sem mensagem do Chat: a resposta já foi publicada pela Chat API.
export const fecharDialogo = () => ({ action: { navigations: [{ endNavigation: { action: 'CLOSE_DIALOG' } }] } })

// ─── Depois de criar ──────────────────────────────────────────────────────────

// Link da mensagem no Google Chat (o mesmo formato do "Copiar link").
export function linkDaMensagem({ mensagem, thread, dm }) {
  const m = /^spaces\/([^/]+)\/messages\/([^/]+)$/.exec(mensagem || '')
  if (!m) return null
  const t = /^spaces\/[^/]+\/threads\/([^/]+)$/.exec(thread || '')?.[1] || m[2]
  return `https://chat.google.com/${dm ? 'dm' : 'room'}/${m[1]}/${t}/${m[2]}`
}

export function rodapeDeOrigem({ idioma, autor, espaco, quando, link, barra = false }) {
  const T = textos(idioma)
  const data = new Intl.DateTimeFormat(idioma === 'en' ? 'en-US' : 'pt-BR', {
    timeZone: FUSO, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(quando ? new Date(quando) : new Date())
  const vars = { autor: autor || T.alguem, espaco, data }
  const frase = barra
    ? preencher(espaco ? T.origemBarra : T.origemBarraSemEspaco, vars)
    : preencher(espaco ? T.origem : T.origemSemEspaco, vars)
  return `---\n_${frase}_${link ? ` [${T.abrirMensagem}](${link})` : ''}`
}

// Mensagem do app na conversa com o card da tarefa criada (DataActions createMessageAction).
// O app usa Markdown padrão no Chat (Chat API → Configuração → Sintaxe de marcação): negrito é **x**.
export function respostaCriada({ idioma, nome, card, tarefaId, thread, barra = false }) {
  const T = textos(idioma)
  const message = {
    text: barra
      ? (nome ? preencher(T.criadaBarra, { nome }) : T.criadaBarraSemNome)
      : (nome ? preencher(T.criada, { nome }) : T.criadaSemNome),
    cardsV2: [{ cardId: `vertatask-criada-${tarefaId}`, card }],
  }
  if (thread) message.thread = { name: thread }
  return { hostAppDataAction: { chatDataAction: { createMessageAction: { message } } } }
}

// Foto da pessoa no evento do Chat (chat.user.avatarUrl), gravada em profiles.foto_url por api/gworkspace.js.
// Só foto de verdade do Google: a de quem não pôs foto é a silhueta padrão (`default-user`), pior que as iniciais.
export function fotoDoGoogle(url) {
  let u = null
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.googleusercontent.com') || /default-user/.test(u.pathname)) return null
  return u.href
}
