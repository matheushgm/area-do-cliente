// Perfil da persona gerado pela IA (`generatedProfile`): texto puro com títulos em CAIXA ALTA, `---` entre as
// seções e itens com "- ". O Criativos com IA lê esse texto por regex ("PRINCIPAIS DORES", "- Dor:", "- Nome:"),
// então a tela edita só o corpo de uma seção e devolve o resto igual, caractere por caractere.
// Perfis antigos vieram em markdown (`## 👤 PERFIL GERAL`): os títulos também valem.
// Puro, roda no Node: node scripts/perfil_persona.check.mjs

const semMarca = (linha) => linha.trim().replace(/^#{1,6}\s+/, '').replaceAll('**', '').trim()
const SIGLAS = /\b(icp|sdr|cta|crm|roi|b2b|b2c)\b/g

function ehTitulo(linha) {
  const l = linha.trim()
  if (/^#{1,6}\s+\S/.test(l)) return true
  if (/^([-•→>"“]|\*(?!\*)|\d+[.)]\s)/.test(l)) return false
  // "FRASES QUE ELA DIZ (crenças e senso comum)": o parêntese pode vir em minúscula
  const nome = semMarca(l).replace(/\([^)]*\)/g, '').trim()
  return nome.length > 3 && /[A-ZÀ-Ý]{2}/.test(nome) && nome === nome.toUpperCase()
}

// "## 3. PRINCIPAIS DORES" → "Principais dores". Título que já mistura caixa fica como está.
function tituloLegivel(linha) {
  const nome = semMarca(linha).replace(/^[^\p{L}\d]+/u, '').replace(/^\d+[.)]\s*/, '').replace(/[:\s]+$/, '')
  if (nome.replace(/\([^)]*\)/g, '') !== nome.replace(/\([^)]*\)/g, '').toUpperCase()) return nome
  return (nome.charAt(0) + nome.slice(1).toLowerCase()).replace(SIGLAS, (x) => x.toUpperCase())
}

const vazia = (l) => !l.trim() || l.trim() === '---'

/** Seções na ordem do texto: `{ i, titulo, corpo, de, ate }` (linhas do corpo). Texto sem título = uma seção só. */
export function secoesDoPerfil(texto) {
  const linhas = String(texto || '').split('\n')
  const inicios = linhas.flatMap((l, n) => (ehTitulo(l) ? [n] : []))
  const marcos = inicios[0] === 0 ? inicios : [-1, ...inicios]
  return marcos.map((n, i) => {
    let de = n + 1
    let ate = marcos[i + 1] ?? linhas.length
    while (de < ate && vazia(linhas[de])) de++
    while (ate > de && vazia(linhas[ate - 1])) ate--
    return { i, titulo: n < 0 ? '' : tituloLegivel(linhas[n]), corpo: linhas.slice(de, ate).join('\n'), de, ate }
  }).filter((s) => s.corpo)
}

const DOR = /^-\s*[Dd]or:\s*(.+)$/
const TRAVA = /^\s+-\s*([^:]+):\s*(.+)$/
const PAR = /^-\s+([^:→"]{2,40}):\s+(\S.*)$/
const SETA = /→|->/
const TRAVA_PADRAO = 'Por que isso trava ela'
const cheias = (corpo) => corpo.split('\n').filter((l) => l.trim())

/** Dores com o que cada uma trava, ou null se o corpo não estiver nesse formato. */
export function doresDoCorpo(corpo) {
  const dores = []
  let rotulo = TRAVA_PADRAO
  for (const l of cheias(corpo)) {
    const dor = l.match(DOR)
    const trava = l.match(TRAVA)
    if (dor) dores.push({ dor: dor[1].trim(), trava: '' })
    else if (trava && dores.length && !dores.at(-1).trava) { rotulo = trava[1].trim(); dores.at(-1).trava = trava[2].trim() }
    else return null
  }
  return dores.length ? { dores, rotulo } : null
}

/** Pares "- Nome: valor" (perfil geral e psicográfico). */
export const paresDoCorpo = (corpo) => cheias(corpo).map((l) => l.match(PAR)?.slice(1))

/** 'dores' | 'pares' | 'lista' | 'texto'. Dor com seta no próprio texto não volta igual da edição: vira 'texto'. */
export function tipoDoCorpo(corpo) {
  const d = doresDoCorpo(corpo)
  if (d) return d.dores.some((x) => SETA.test(x.dor)) ? 'texto' : 'dores'
  const linhas = cheias(corpo)
  if (linhas.length && linhas.every((l) => PAR.test(l))) return 'pares'
  return linhas.length && linhas.every((l) => /^-\s+\S/.test(l)) ? 'lista' : 'texto'
}

/** O que a pessoa edita: "dor → o que trava", um item por linha ou, no texto livre, o corpo como está. */
export function corpoParaEditar(corpo) {
  const tipo = tipoDoCorpo(corpo)
  if (tipo === 'texto') return corpo
  if (tipo === 'dores') return doresDoCorpo(corpo).dores.map((x) => (x.trava ? `${x.dor} → ${x.trava}` : x.dor)).join('\n')
  return cheias(corpo).map((l) => l.replace(/^-\s+/, '').trim()).join('\n')
}

/** O inverso: o que foi digitado, no formato que o corpo tinha antes. */
export function corpoEditado(digitado, antes) {
  const tipo = tipoDoCorpo(antes)
  if (tipo === 'texto') return digitado.trim()
  const linhas = digitado.split('\n').map((l) => l.trim().replace(/^-\s+/, '')).filter((l) => l && l !== '---')
  if (tipo !== 'dores') return linhas.map((l) => `- ${l}`).join('\n')
  const { rotulo } = doresDoCorpo(antes)
  return linhas.map((l) => {
    const [dor, ...resto] = l.split(/\s*(?:→|->)\s*/)
    const trava = resto.join(', ').trim()
    return `- Dor: ${dor.trim()}${trava ? `\n  - ${rotulo}: ${trava}` : ''}`
  }).join('\n')
}

/** Devolve `(corpo) => perfil inteiro` com o corpo daquela seção trocado e o resto como estava. */
export function trocarSecao(texto, { de, ate }) {
  const linhas = texto.split('\n')
  return (corpo) => [...linhas.slice(0, de), corpo, ...linhas.slice(ate)].join('\n')
}

/** Ordem de leitura na tela: o insight primeiro, o resto como veio. */
export const paraLeitura = (secoes) => {
  const insight = secoes.filter((s) => /^insight/i.test(s.titulo))
  return [...insight, ...secoes.filter((s) => !insight.includes(s))]
}
