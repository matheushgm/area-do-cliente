import { escapeHtml } from './utils'
import { openPrintWindow } from './printDoc'
import { t, localeAtual } from '../i18n'

// Rótulos fixos do PDF no idioma de quem gera; o texto do roteiro vai como está.
const L = (k, v) => t(`criativos.roteiroPdf.${k}`, v)
/**
 * Export de roteiros de VÍDEO no template Verta.
 *
 * Segue o mesmo padrão de `src/utils/exportPDF.js`: monta HTML inline e abre uma
 * janela de impressão. Isso preserva as fontes reais da marca (Sora/Manrope) e o
 * gradiente do header, coisas que o jsPDF de `creativoPDF.js` não consegue — por
 * isso o caminho de vídeo usa este módulo, e o estático continua no jsPDF.
 *
 * Layout: 1 roteiro por página — header em gradiente + 4 metadados, blocos
 * 01 Gancho / 02 Mensagem / 03 CTA, caixa "Legenda do post" e rodapé.
 */

// ─── Tokens da marca (Design system verta / tokens/colors.css) ────────────────
const AZUL = '#2A25F0'
const AZUL_CLARO = '#8FA6FF'
const TINTA = '#1A1C24'
const TINTA_FORTE = '#0B0B14'
const CINZA = '#9AA0B2'
const CINZA_MEDIO = '#5A6072'
const LINHA = '#E4E7F0'
const CAIXA_BG = '#EEF1FE'
const CAIXA_BORDA = '#DCE2FE'

// Página sob medida (px @96dpi): largura de A4 paisagem e altura calibrada para
// caber um roteiro inteiro sem comprimir a tipografia do template.
const PAG_W = 1123
const PAG_H = 1160

const esc = escapeHtml

/** Remove marcação markdown residual que a IA às vezes deixa no meio do texto. */
function limpo(t) {
  return esc(String(t || '').replace(/\*\*(.*?)\*\*/g, '$1').trim())
}

// ─── Parsing do output da IA ──────────────────────────────────────────────────
// Formato gerado (ver VIDEO_SYSTEM_PARTS em CriativosModule.jsx):
//
//   ## ROTEIRO 1: Gancho: História | Nível: 3
//   **GANCHO (0s – 3s):**
//   [texto]
//   **MENSAGEM (3s – 45s):**
//   [texto]
//   **CTA FINAL (45s – 60s)**
//   [texto]
//   **📝 LEGENDA DO POST:** [texto]

// Início de roteiro. Cobre os formatos que aparecem de verdade:
//   "## ROTEIRO 1: ..."  "# ROTEIRO 1 — ..."   (canônico e variante h1)
//   "### 1. A mensagem que saiu tarde"          (título numerado, sem a palavra ROTEIRO)
// Um heading só de seção ("## TOPO — inconsciente do problema") não casa, porque
// exige ROTEIRO ou um número logo no começo do texto do heading.
const INICIO_ROTEIRO = /^#{1,4}[ \t]+(?:ROTEIRO[ \t]+\d+|\d+[.):\-—])/im

// Qualquer rótulo em negrito, sem depender do nome da seção: em caixa alta
// ("**GANCHO (0s – 3s):**") ou curto com dois-pontos ("**Gancho:**", roteiros de 17/11).
const TEM_ROTULO = /^\s*\*\*(?:[^*\n]*\p{Lu}{3}[^*\n]*|[^*\n]{1,40}:)\*\*|^\s*\*\*[^*\n]{1,40}\*\*:/mu

export function splitRoteiros(content) {
  const texto = String(content || '')

  // O estudo do público e a tabela do laboratório (roteiros da habilidade) viram
  // partes próprias e saem do PDF; sem isso a tabela entrava no CTA do último.
  const partes = texto.split(
    /(?=^#{1,4}[ \t]+(?:ROTEIRO[ \t]+\d+|\d+[.):\-—])|^#{1,2}[ \t]+(?:ESTUDO|TABELA)\b)/im,
  )
  const achados = partes
    .map((p) => p.trim())
    .filter((p) => INICIO_ROTEIRO.test(p) && TEM_ROTULO.test(p))
  if (achados.length) return achados

  // Fallback: conteúdo separado por "---" (gerações antigas ou coladas à mão)
  return texto
    .split(/\n---+\n/)
    .map((c) => c.trim())
    .filter((c) => c && TEM_ROTULO.test(c))
}

/**
 * Extrai a narração de um roteiro em tabela markdown ("| Tempo | Fala | Imagem |"),
 * escolhendo a coluna de fala. Retorna '' se não houver tabela reconhecível.
 */
function falaDaTabela(texto) {
  const linhas = texto.split('\n').filter((l) => l.trim().startsWith('|'))
  if (linhas.length < 2) return ''

  const celulas = (l) =>
    l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

  const cabecalho = celulas(linhas[0]).map((c) => c.toLowerCase())
  let col = cabecalho.findIndex((c) => /fala|narra|áudio|audio|texto/.test(c))
  if (col < 0) col = cabecalho.length > 1 ? 1 : 0 // convenção: 2ª coluna é a fala

  return linhas
    .slice(1)
    .filter((l) => !/^\|[\s|:-]+\|?$/.test(l.trim())) // descarta a linha separadora
    .map((l) => celulas(l)[col] || '')
    .map((t) => t.replace(/^["“]|["”]$/g, '').trim())
    .filter(Boolean)
    .join(' ')
}

/**
 * Extrai os campos de um roteiro. Tolerante a variações de rótulo porque o
 * output da IA nem sempre respeita o formato à risca.
 */
export function parseRoteiro(chunk) {
  const texto = String(chunk || '')

  // "## ROTEIRO 1: Gancho: X | Nível: Y"  →  numero 1, meta "Gancho: X | Nível: Y"
  // "### 1. A mensagem que saiu tarde"    →  numero 1, meta "A mensagem que saiu tarde"
  const cabecalho =
    texto.match(/^#{1,4}[ \t]+ROTEIRO[ \t]+(\d+)[ \t]*[:—–-]?[ \t]*(.*)$/im) ||
    texto.match(/^#{1,4}[ \t]+(\d+)[.):\-—][ \t]*(.*)$/im)
  const metaLinha = cabecalho ? cabecalho[2].trim() : ''

  // Variações reais do cabeçalho:
  //   "Gancho: ⚡ Sensação | Nível: Inconsciente do Problema"
  //   "Gancho: Dilema | Meio de Funil"        (sem o rótulo "Nível:")
  const tipoGancho =
    metaLinha.match(/Gancho\s*:\s*([^|]+)/i) || metaLinha.match(/Tese\s*:\s*([^|]+)/i)
  const nivelRotulado = metaLinha.match(/N[íi]vel\s*:\s*([^|]+)/i)
  const depoisDaBarra = metaLinha.includes('|') ? metaLinha.split('|').pop().trim() : ''
  const nivel = nivelRotulado ? nivelRotulado[1].trim() : depoisDaBarra

  /**
   * A IA às vezes repete o TIPO do bloco na mesma linha do rótulo
   * (ex.: "**GANCHO (0s – 3s):** Dilema" ou "**🔥 MENSAGEM (3s – 45s)** — Oferta")
   * antes do texto real, que vem abaixo. Essa primeira linha é anotação, não copy:
   * descartamos quando é curta e não termina como frase.
   */
  const semAnotacaoDeTipo = (bruto) => {
    const linhas = bruto.split('\n')
    if (linhas.length < 2) return bruto
    const primeira = linhas[0].replace(/^[—–-]\s*/, '').trim()
    const ehAnotacao = primeira.length > 0 && primeira.length <= 50 && !/[.!?:]$/.test(primeira)
    return ehAnotacao ? linhas.slice(1).join('\n').trim() : bruto
  }

  // Estrutura agnóstica: toda linha que ABRE com um rótulo em negrito e CAIXA ALTA
  // ("**GANCHO (0s – 5s):**", "**📝 LEGENDA DO POST:**") inicia uma seção que vai até
  // o próximo rótulo. Nenhum nome de seção é conhecido de antemão — se o prompt passar
  // a gerar outros blocos, eles saem no PDF sem mexer aqui.
  const secoesBrutas = []
  let atual = null
  for (const linha of texto.split('\n')) {
    const m = linha.match(/^\s*\*\*([^*\n]+?)\*\*:?[ \t]*(.*)$/)
    const nucleo = m ? m[1].replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\([^)]*\)/g, '').replace(/:$/, '').trim() : ''
    // Caixa alta, ou poucas palavras com dois-pontos ("**Gancho:**"), distingue rótulo
    // de uma frase que apenas começa com negrito.
    const comDoisPontos = m && (/:\s*$/.test(m[1]) || /^\s*\*\*[^*\n]+\*\*:/.test(linha))
    const ehRotulo = nucleo && /\p{L}/u.test(nucleo)
      && (nucleo === nucleo.toUpperCase() || (comDoisPontos && nucleo.split(/\s+/).length <= 4))
    if (m && ehRotulo) {
      atual = { rotulo: m[1], nucleo, linhas: m[2] ? [m[2]] : [] }
      secoesBrutas.push(atual)
    } else if (atual) {
      atual.linhas.push(linha)
    }
  }

  const rotuloLimpo = (r) => r.replace(/\p{Extended_Pictographic}|️/gu, '').replace(/\([^)]*\)/g, '').replace(/:$/, '').replace(/\s+/g, ' ').trim()
  const capitalizar = (r) =>
    (r.charAt(0) + r.slice(1).toLowerCase()).replace(/\b(cta|roi|ugc|lp)\b/gi, (w) => w.toUpperCase())
  // "(5s – 20s)" do rótulo vira a dica do bloco.
  const tempoDe = (r) => (r.match(/\(([^)]*\d+\s*s[^)]*)\)/i) || [])[1]?.trim() || ''

  let legenda = ''
  const secoes = []
  for (const sc of secoesBrutas) {
    const bruto = sc.linhas.filter((l) => !/^\s*-{3,}\s*$/.test(l)).join('\n').replace(/^[ \t]*\n/, '').trim()
    if (/^LEGENDA/i.test(sc.nucleo)) { legenda = bruto; continue }
    let corpo = semAnotacaoDeTipo(bruto)
    // Gerações antigas trazem o desenvolvimento numa tabela "| Tempo | Fala | Imagem |".
    if (!/\p{L}/u.test(corpo.replace(/[|\-:\s]/g, ''))) corpo = ''
    else if (/^\s*\|/.test(corpo)) corpo = falaDaTabela(corpo) || corpo
    if (corpo) secoes.push({ titulo: capitalizar(rotuloLimpo(sc.rotulo)), tempo: tempoDe(sc.rotulo), texto: corpo })
  }

  // Roteiro sem nenhum rótulo: prosa solta depois do cabeçalho. O primeiro parágrafo
  // é o gancho e o restante, a mensagem.
  if (!secoes.length) {
    const prosa = texto.replace(/^#{1,4}[^\n]*\n?/, '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    if (prosa.length) secoes.push({ titulo: L('gancho'), tempo: '', texto: prosa[0] })
    if (prosa.length > 1) secoes.push({ titulo: L('mensagem'), tempo: '', texto: prosa.slice(1).join('\n\n') })
  }

  // Duração total = maior marca de tempo citada (ex.: "CTA FINAL (45s – 60s)" → 60 s).
  // Um "Duração alvo: 45s" explícito, quando existe, tem precedência.
  const alvo = texto.match(/Dura[çc][ãa]o\s*(?:alvo)?\s*:?\s*~?\s*(\d+)\s*s/i)
  const marcas = [...texto.matchAll(/(\d+)\s*s\b/gi)].map((m) => Number(m[1]))
  const total = alvo ? Number(alvo[1]) : marcas.length ? Math.max(...marcas) : null
  const duracao = total ? `${total} s` : '30-60 s'

  // Hashtags saem da legenda e vão para a linha de baixo da caixa.
  const tags = legenda.match(/#[\p{L}\d_]+/gu) || []
  const legendaLimpa = legenda.replace(/#[\p{L}\d_]+/gu, '').replace(/\s{2,}/g, ' ').trim()

  return {
    numero: cabecalho ? Number(cabecalho[1]) : null,
    // Emoji some do título: a Sora não tem esses glifos e some na impressão.
    titulo: (tipoGancho ? tipoGancho[1] : metaLinha || L('roteiro'))
      .replace(/\p{Extended_Pictographic}|️/gu, '')
      .trim(),
    nivel,
    duracao,
    secoes,
    legenda: legendaLimpa,
    hashtags: tags.join(' '),
  }
}

// ─── Montagem do HTML ─────────────────────────────────────────────────────────

function paragrafos(valor) {
  const blocos = String(valor || '')
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n/g, ' ').trim())
    .filter(Boolean)
  if (!blocos.length) return '<p style="margin:6px 0 0;"></p>'
  return blocos
    .map((p, i) => {
      const margem = i === 0 ? (blocos.length > 1 ? '6px 0 16px' : '6px 0 0') : i < blocos.length - 1 ? '0 0 16px' : '0'
      return `<p style="margin:${margem};">${limpo(p)}</p>`
    })
    .join('')
}

function celula(rotulo, valor) {
  return `
        <div style="background:rgba(7,2,48,0.35);padding:12px 18px;">
          <div style="font-family:'Sora',sans-serif;font-size:10px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:rgba(255,255,255,0.5);margin-bottom:6px;">${esc(rotulo)}</div>
          <div style="font-weight:600;font-size:16px;">${esc(valor)}</div>
        </div>`
}

function bloco(numero, titulo, dica, corpoHTML, peso = '500', primeiro = false) {
  const borda = primeiro ? '' : `border-top:1px solid ${LINHA};margin-top:24px;padding-top:24px;`
  return `
      <section style="display:grid;grid-template-columns:150px 1fr;gap:28px;break-inside:avoid;${borda}">
        <div>
          <div style="font-family:'Sora',sans-serif;font-weight:800;font-size:34px;line-height:1;color:${AZUL};">${numero}</div>
          <div style="font-family:'Sora',sans-serif;font-weight:700;font-size:13px;letter-spacing:0.2em;text-transform:uppercase;color:${TINTA_FORTE};margin-top:12px;">${esc(titulo)}</div>
          <div style="font-size:12.5px;line-height:1.5;color:${CINZA};margin-top:6px;">${esc(dica)}</div>
        </div>
        <div style="font-size:16.5px;line-height:1.55;font-weight:${peso};color:${TINTA};text-wrap:pretty;">${corpoHTML}</div>
      </section>`
}

function artigo(r, indice, origem) {
  const quebra = indice > 1 ? 'break-before:page;' : ''
  const metas = [
    [L('dataGravacao'), r.data || L('aDefinir')],
    [L('duracaoEstimada'), r.duracao || '30-60 s'],
    [L('plataforma'), r.plataforma || 'Reels / Feed / YouTube'],
    [L('nivelConsciencia'), r.nivel || L('aDefinir')],
  ]

  // Um bloco por seção que a IA gerou, numerados na ordem em que aparecem.
  const blocos = r.secoes
    .map((sc, i) => bloco(String(i + 1).padStart(2, '0'), sc.titulo, sc.tempo, paragrafos(sc.texto), '500', i === 0))
    .join('\n')

  const legenda =
    r.legenda || r.hashtags
      ? `
      <section style="break-inside:avoid;border-top:1px solid ${LINHA};margin-top:24px;padding-top:24px;">
        <div style="background:${CAIXA_BG};border:1px solid ${CAIXA_BORDA};border-radius:12px;padding:20px 24px;">
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px;">
            <span style="font-family:'Sora',sans-serif;font-weight:700;font-size:12px;letter-spacing:0.2em;text-transform:uppercase;color:${AZUL};">${L('legendaPost')}</span>
          </div>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.55;font-weight:500;color:${TINTA};text-wrap:pretty;">${limpo(r.legenda)}</p>
          <div style="font-size:15px;font-weight:600;color:${CINZA_MEDIO};">${limpo(r.hashtags)}</div>
        </div>
      </section>`
      : ''

  return `
  <article style="${quebra}break-inside:auto;">
    <header style="position:relative;overflow:hidden;background:radial-gradient(135% 130% at 8% 0%, ${AZUL} 0%, #14049C 42%, #070230 100%);color:#fff;padding:40px 56px 32px;">
      <img src="${origem}/verta/simbolo.png" alt="" style="position:absolute;right:-70px;top:-60px;width:360px;opacity:0.14;pointer-events:none;">
      <div style="position:relative;display:flex;align-items:center;justify-content:space-between;gap:24px;margin-bottom:26px;">
        <img src="${origem}/verta/logo-branca.png" alt="Verta" style="height:30px;width:auto;">
        <span style="font-family:'Sora',sans-serif;font-weight:700;font-size:12px;letter-spacing:0.24em;text-transform:uppercase;color:rgba(255,255,255,0.72);">${L('roteiroAnuncioPago')}</span>
      </div>
      <div style="position:relative;font-family:'Sora',sans-serif;font-weight:700;font-size:13px;letter-spacing:0.24em;text-transform:uppercase;color:${AZUL_CLARO};margin-bottom:14px;">${L('roteiroN', { n: String(indice).padStart(2, '0') })}</div>
      <h1 style="position:relative;font-family:'Sora',sans-serif;font-weight:800;font-size:34px;line-height:1.1;letter-spacing:-0.02em;margin:0 0 24px;max-width:84%;text-wrap:balance;">${limpo(r.titulo)}</h1>
      <div style="position:relative;display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.16);border-radius:12px;overflow:hidden;">${metas
        .map(([k, v]) => celula(k, v))
        .join('')}
      </div>
    </header>

    <div style="padding:32px 56px 24px;background:#fff;">
${blocos}
${legenda}
    </div>

    <footer style="display:flex;align-items:center;justify-content:space-between;padding:14px 56px;background:#fff;border-top:1px solid ${LINHA};">
      <img src="${origem}/verta/logo-azul.png" alt="Verta" style="height:18px;width:auto;opacity:0.85;">
      <span style="font-size:12px;color:${CINZA};letter-spacing:0.02em;">${L('confidencial')}</span>
    </footer>
  </article>`
}

/** Exportado para permitir inspeção/teste do HTML sem abrir janela. */
export function montarHTML(roteiros, { titulo, origem }) {
  const artigos = roteiros.map((r, i) => artigo(r, i + 1, origem)).join('\n')
  return `<!DOCTYPE html>
<html lang="${localeAtual()}">
<head>
<meta charset="UTF-8">
<title>${esc(titulo)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@700;800&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  /* Página sob medida: um roteiro por página, sem comprimir a tipografia. */
  @page { size: ${PAG_W}px ${PAG_H}px; margin: 0; }
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:'Manrope',-apple-system,BlinkMacSystemFont,sans-serif; background:#fff; color:${TINTA};
         -webkit-print-color-adjust:exact; print-color-adjust:exact; }
  /* footer ancorado no rodapé da página, mesmo em roteiro curto */
  article { min-height:${PAG_H - 4}px; display:flex; flex-direction:column; }
  article > div { flex:1; }
  .print-btn { position:fixed; right:24px; bottom:24px; z-index:99;
    font-family:'Sora',sans-serif; font-weight:700; font-size:14px; color:#fff;
    background:${AZUL}; border:0; border-radius:10px; padding:14px 22px; cursor:pointer;
    box-shadow:0 6px 20px rgba(42,37,240,0.35); }
  @media print { .print-btn { display:none; } }
</style>
</head>
<body>
${artigos}
<button class="print-btn" onclick="window.print()">${L('salvarPdf')}</button>
</body>
</html>`
}

// ─── API pública ──────────────────────────────────────────────────────────────

/**
 * Abre a janela de impressão com os roteiros de vídeo no template Verta.
 * @param {string} content  Markdown gerado pela IA
 * @param {object} opts     { companyName, index } — index limita a 1 roteiro
 * @returns {boolean}       false se não havia roteiro reconhecível
 */
export function exportRoteirosVideoPDF(content, { companyName = L('cliente'), index = null } = {}) {
  let chunks = splitRoteiros(content)
  if (!chunks.length) return false

  if (index != null) {
    // Export de um card individual: o conteúdo já é o roteiro isolado.
    chunks = [chunks[0]]
  }

  const roteiros = chunks.map(parseRoteiro).filter((r) => r.secoes.length)
  if (!roteiros.length) return false

  const titulo = `${companyName} · ${L('tituloDoc')}`
  const html = montarHTML(roteiros, { titulo, origem: window.location.origin })

  openPrintWindow(html, { width: 1100, height: 900 })
  return true
}
