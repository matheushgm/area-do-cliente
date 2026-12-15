#!/usr/bin/env node
// Conta, por arquivo, o que foge do design system (docs/design-system.md): cor em hex,
// paleta crua do Tailwind (gray-500, blue-600…), tamanho de texto e raio fora da escala,
// modal montado à mão. Diz também qual "dialeto" o arquivo usa (rl, fx, ln/vt). É uma
// estimativa por padrão de texto, para acompanhar a unificação, não uma lista exata.
//
//   node scripts/design_inventario.mjs              → arquivos com desvio, do pior ao melhor
//   node scripts/design_inventario.mjs src/pages    → só uma pasta
//   node scripts/design_inventario.mjs --resumo     → totais do projeto
//   node scripts/design_inventario.mjs --arquivo src/pages/Inicial.jsx   → cada desvio com a linha
//   node scripts/design_inventario.mjs --check      → autoteste das regras
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, extname, relative, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const RAIZ = fileURLToPath(new URL('..', import.meta.url))
const IGNORAR_DIR = new Set(['node_modules', 'dev', 'fixtures', 'vendor', 'mock', 'i18n'])
const EXT = new Set(['.jsx', '.js'])

const PALETA = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
// Cada regra: o que conta como desvio. `peso` ordena a tabela (cor pesa mais que tamanho).
export const REGRAS = [
  { id: 'hex', nome: 'cor em hex', peso: 3, re: /(?<![\w&])#(?:[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?|[0-9a-fA-F]{3,4})(?![\w-])/g },
  { id: 'paleta', nome: 'paleta crua', peso: 3, re: new RegExp(`\\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|placeholder|accent|shadow)-(?:${PALETA})-\\d{2,3}\\b`, 'g') },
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
const isento = (f) => ISENTOS.some(([re]) => re.test(f))

export const DIALETOS = [
  { id: 'rl', re: /\b(?:bg|text|border|ring|from|to|fill|stroke|placeholder)-rl-[a-z]+|\b(?:glass-card|btn-primary|btn-secondary|btn-ghost|input-field|label-field|tag-chip)\b/ },
  { id: 'fx', re: /(?:className=|class=)[^>]*\bfx\b|\bfx-(?:hero|soft)\b/ },
  { id: 'ln', re: /\b(?:bg|text|border|ring|fill|stroke)-ln-[a-z0-9]+|\bln-(?:card|pill|tab|primary|input|iconbtn|label|row-hover)\b/ },
]

// Comentário não é desvio (e documenta muito hex). Mantém as quebras de linha para a contagem.
export function semComentarios(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, a) => a + ' '.repeat(m.length - a.length))
}

export function analisar(src, arquivo = '') {
  const limpo = semComentarios(src)
  const linhaDe = (i) => limpo.slice(0, i).split('\n').length
  const desvios = []
  const regras = isento(arquivo) ? REGRAS.filter((r) => r.id === 'modal') : REGRAS
  for (const r of regras) for (const m of limpo.matchAll(r.re)) desvios.push({ regra: r.id, linha: linhaDe(m.index), trecho: m[0] })
  const conta = Object.fromEntries(REGRAS.map((r) => [r.id, desvios.filter((d) => d.regra === r.id).length]))
  const pontos = REGRAS.reduce((s, r) => s + conta[r.id] * r.peso, 0)
  const dialetos = DIALETOS.filter((d) => d.re.test(limpo)).map((d) => d.id)
  return { conta, pontos, dialetos, desvios }
}

function listar(dir, out = []) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome)
    if (statSync(p).isDirectory()) { if (!IGNORAR_DIR.has(nome)) listar(p, out) }
    else if (EXT.has(extname(nome)) && !/^Dev[A-Z]/.test(basename(nome))) out.push(p)
  }
  return out
}

function autoteste() {
  const r = analisar(`
    // #ffffff num comentário não conta
    const cor = '#2A25F0'
    <div className="bg-gray-100 text-blue-600 bg-rl-card text-[11px] rounded-[9px] fixed inset-0" />
    <span className="ln-pill text-ln-t3 border-rl-border/50 text-sm rounded-xl" />`)
  assert.equal(r.conta.hex, 1)
  assert.equal(r.conta.paleta, 2)
  assert.equal(r.conta.textoPx, 1)
  assert.equal(r.conta.raioPx, 1)
  assert.equal(r.conta.modal, 1)
  assert.equal(r.pontos, 3 + 6 + 1 + 1 + 2)
  assert.deepEqual(r.dialetos, ['rl', 'ln'])
  assert.deepEqual(analisar('<div className="fx min-h-screen" />').dialetos, ['fx'])
  assert.equal(analisar('url("#abc-def") id="#topo"').conta.hex, 0) // âncora não é cor
  assert.equal(analisar('<div className="bg-rl-purple/15 text-rl-text" />').pontos, 0)
  assert.equal(analisar("cor: '#2A25F0'", 'src/lib/kickoffPDF.js').pontos, 0) // isento
  assert.equal(analisar("cor: '#2A25F0'", 'src/pages/Inicial.jsx').pontos, 3)
  console.log('design_inventario: autoteste ok')
}

const args = process.argv.slice(2)
if (args.includes('--check')) { autoteste(); process.exit(0) }

const iArq = args.indexOf('--arquivo')
if (iArq >= 0) {
  const arq = args[iArq + 1]
  const { desvios, dialetos } = analisar(readFileSync(arq, 'utf8'), arq)
  console.log(`${arq}  dialetos: ${dialetos.join(', ') || '—'}  desvios: ${desvios.length}`)
  for (const d of desvios.sort((a, b) => a.linha - b.linha)) console.log(`  ${String(d.linha).padStart(5)}  ${d.regra.padEnd(8)} ${d.trecho}`)
  process.exit(0)
}

const alvos = args.filter((a) => !a.startsWith('--'))
const arquivos = (alvos.length ? alvos : ['src']).flatMap((a) => (statSync(a).isDirectory() ? listar(a) : [a]))
const linhas = arquivos.map((f) => ({ f: relative(RAIZ, f), ...analisar(readFileSync(f, 'utf8'), relative(RAIZ, f)) }))

if (args.includes('--resumo')) {
  const total = Object.fromEntries(REGRAS.map((r) => [r.id, linhas.reduce((s, l) => s + l.conta[r.id], 0)]))
  console.log(`arquivos: ${linhas.length}`)
  for (const r of REGRAS) console.log(`${r.nome.padEnd(22)} ${String(total[r.id]).padStart(6)} usos em ${linhas.filter((l) => l.conta[r.id]).length} arquivos`)
  for (const d of DIALETOS) console.log(`dialeto ${d.id.padEnd(14)} ${String(linhas.filter((l) => l.dialetos.includes(d.id)).length).padStart(6)} arquivos`)
  console.log(`${'sem desvio'.padEnd(22)} ${String(linhas.filter((l) => !l.pontos).length).padStart(6)} arquivos`)
  process.exit(0)
}

const cab = ['pontos', ...REGRAS.map((r) => r.id), 'dialetos', 'arquivo']
console.log(cab.join('\t'))
for (const l of linhas.filter((x) => x.pontos).sort((a, b) => b.pontos - a.pontos)) {
  console.log([l.pontos, ...REGRAS.map((r) => l.conta[r.id]), l.dialetos.join(',') || '—', l.f].join('\t'))
}
