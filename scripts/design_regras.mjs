// O que foge do design system e onde é permitido. Lido pelo inventário (design_inventario.mjs)
// e pelo lint (eslint.config.js), para os dois não divergirem. Ver docs/design-system.md.
const PALETA = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
// Cada regra: o que conta como desvio. `peso` ordena a tabela (cor pesa mais que tamanho).
export const REGRAS = [
  { id: 'hex', nome: 'cor em hex', peso: 3, re: /(?<![\w&])#(?:[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?|[0-9a-fA-F]{3,4})(?![\w-])/g },
  // preto e branco puros passam: são sombra e véu, iguais nos dois temas
  { id: 'rgb', nome: 'cor em rgb()', peso: 3, re: /\brgba?\(\s*(?!(?:0[\s,]+0[\s,]+0|255[\s,]+255[\s,]+255)\b)\d/g },
  { id: 'paleta', nome: 'paleta crua', peso: 3, re: new RegExp(`\\b(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|from|to|via|fill|stroke|outline|divide|placeholder|accent|caret|decoration|shadow)-(?:${PALETA})-\\d{2,3}\\b`, 'g') },
  { id: 'textoPx', nome: 'texto fora da escala', peso: 1, re: /\btext-\[\d+(?:\.\d+)?px\]/g },
  { id: 'raioPx', nome: 'raio fora da escala', peso: 1, re: /\brounded(?:-[a-z]{1,2})?-\[\d+(?:\.\d+)?px\]/g },
  { id: 'modal', nome: 'modal à mão', peso: 2, re: /\bfixed inset-0\b/g },
]
// Onde a cor fixa é de propósito: sai do app (PDF, arte, desenho da página do cliente) ou é dado
// (cor do ClickUp, do canal, gravada no banco). Arquivo novo aqui precisa de um motivo.
export const ISENTOS = [
  [/PDF\.js$|printDoc\.js$|pages\/ClientForm\.jsx$/, 'documento impresso, sempre claro'],
  [/components\/Wireframes\/|Criativos\/(?:templates|adWireframes)\/|(?:wireframeHtml|htmlToJpg|criativoTemplate)\.js$|CriativoVisualPanel\.jsx$/, 'arte ou página do cliente, não é tela do app'],
  [/lib\/(?:tarefas|pessoas|constants)\.js$|campaignHelpers\.js$/, 'cor do ClickUp, da pessoa ou do canal'],
  [/(?:TarefaExtras|TarefasSidebar|BancoMidiaModule)\.jsx$|useVertaTask\.js$/, 'paleta que a pessoa escolhe (etiqueta, marca) ou que identifica a pasta'],
  [/CRMModule\.jsx$|CRMPublico\.jsx$|Kickoff(?:OfertaMatadora|Questions)\.js$|KickoffModule\.jsx$/, 'cor gravada no banco junto do registro'],
  [/kickoffViewHelpers\.js$|mecanismoUnicoData\.js$|ofertaShared\.js$/, 'escala de nota com cinco faixas, a mesma do PDF'],
  [/pages\/Login\.jsx$/, 'logo do Google'],
]
export const isento = (f) => ISENTOS.some(([re]) => re.test(f))
// `fixed inset-0` que não é janela. Todo o resto usa o <Modal>, inclusive os arquivos de ISENTOS.
const SEM_MODAL = [
  [/UI\/Modal\.jsx$/, 'é o próprio Modal'],
  [/(?:HubCentro|ProjectTrafficDashboard|ModoApresentacao|AdsRoadmap)\.jsx$/, 'a própria tela em modo tela cheia'],
  [/(?:MeetingMinutesModule|DebriefingModule)\.jsx$/, 'fundo invisível que fecha um menu'],
]
export const semModal = (f) => SEM_MODAL.some(([re]) => re.test(f))
export const regrasDe = (f) => REGRAS.filter((r) => (r.id === 'modal' ? !semModal(f) : !isento(f)))
