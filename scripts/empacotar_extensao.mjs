// Gera public/extensao/verta-calls.zip a partir de extensao-chrome/, já apontando para a Área do
// Cliente (o portal oferece o download; D16: instalado no modo desenvolvedor). Roda no prebuild.
//   node scripts/empacotar_extensao.mjs [--origem=http://localhost:3000] [--pasta=<saída sem zip>]
// Origem: --origem, senão EXTENSAO_ORIGEM, senão o domínio de produção. A versão vem de
// src/lib/extensao.js (a extensão compara com a do servidor e avisa quando há uma nova).
import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { VERSAO_EXTENSAO, ZIP_EXTENSAO } from '../src/lib/extensao.js'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const arg = (nome) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3)
const origem = (arg('origem') || process.env.EXTENSAO_ORIGEM || 'https://app.revenuelab.com.br').replace(/\/+$/, '')
if (!/^https?:\/\/[\w.-]+(:\d+)?$/.test(origem)) throw new Error(`origem inválida: ${origem}`)

const pastaFonte = join(raiz, 'extensao-chrome')
const arquivos = []
;(function ler(dir) {
  for (const nome of readdirSync(dir).sort()) {
    const p = join(dir, nome)
    if (statSync(p).isDirectory()) ler(p)
    else arquivos.push(p)
  }
})(pastaFonte)

const conteudo = (p) => {
  const rel = relative(pastaFonte, p)
  if (rel === 'manifest.json') {
    const m = JSON.parse(readFileSync(p, 'utf8'))
    m.version = VERSAO_EXTENSAO
    m.host_permissions = [`${origem}/*`]
    return Buffer.from(JSON.stringify(m, null, 2))
  }
  if (rel === 'sidepanel.js') return Buffer.from(readFileSync(p, 'utf8').replace("'__ORIGEM__'", JSON.stringify(origem)))
  return readFileSync(p)
}

// Saída em pasta (para testar com "Carregar sem compactação" sem descompactar).
const pastaSaida = arg('pasta')
if (pastaSaida) {
  for (const p of arquivos) {
    const destino = join(pastaSaida, relative(pastaFonte, p))
    mkdirSync(dirname(destino), { recursive: true })
    writeFileSync(destino, conteudo(p))
  }
  console.log(`extensão ${VERSAO_EXTENSAO} → ${pastaSaida} (${origem})`)
  process.exit(0)
}

// Zip mínimo (deflate, sem pastas nem extras): o suficiente para descompactar em qualquer sistema.
const TABELA = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = TABELA[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const locais = []
const central = []
let deslocamento = 0
for (const p of arquivos) {
  const nome = Buffer.from(`verta-calls/${relative(pastaFonte, p).split('\\').join('/')}`)
  const dados = conteudo(p)
  const comprimido = deflateRawSync(dados)
  const crc = crc32(dados)
  const local = Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6)
  local.writeUInt16LE(8, 8); local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14)
  local.writeUInt32LE(comprimido.length, 18); local.writeUInt32LE(dados.length, 22)
  local.writeUInt16LE(nome.length, 26); local.writeUInt16LE(0, 28)
  locais.push(local, nome, comprimido)
  const cab = Buffer.alloc(46)
  cab.writeUInt32LE(0x02014b50, 0); cab.writeUInt16LE(20, 4); cab.writeUInt16LE(20, 6)
  cab.writeUInt16LE(0x0800, 8); cab.writeUInt16LE(8, 10); cab.writeUInt32LE(0, 12)
  cab.writeUInt32LE(crc, 16); cab.writeUInt32LE(comprimido.length, 20); cab.writeUInt32LE(dados.length, 24)
  cab.writeUInt16LE(nome.length, 28); cab.writeUInt32LE(deslocamento, 42)
  central.push(cab, nome)
  deslocamento += 30 + nome.length + comprimido.length
}
const tamCentral = central.reduce((n, b) => n + b.length, 0)
const fim = Buffer.alloc(22)
fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10)
fim.writeUInt32LE(tamCentral, 12); fim.writeUInt32LE(deslocamento, 16)

const saida = join(raiz, 'public', ZIP_EXTENSAO)
mkdirSync(dirname(saida), { recursive: true })
writeFileSync(saida, Buffer.concat([...locais, ...central, fim]))
console.log(`extensão ${VERSAO_EXTENSAO} → ${relative(raiz, saida)} (${origem}, ${arquivos.length} arquivos)`)
