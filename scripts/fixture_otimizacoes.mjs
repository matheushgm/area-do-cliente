// Fixture do /dev/otimizacoes a partir dos dados reais (só leitura; o arquivo é gitignored):
//   node --env-file=.env scripts/fixture_otimizacoes.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { calcularOtimizacoes } from './otimizacoes_pendentes.mjs'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
const r = await calcularOtimizacoes({ url, key })
const projetos = await (await fetch(`${url}/rest/v1/projects_v2?select=id,company_name`, { headers: { apikey: key, Authorization: `Bearer ${key}` } })).json()
mkdirSync('src/dev/fixtures', { recursive: true })
writeFileSync('src/dev/fixtures/otimizacoes.json', JSON.stringify({
  janela: r.janela, pendentes: r.pendentes, vigentes: Object.entries(r.vigentes), decisoes: r.decisoes,
  analisados: [...new Set(Object.values(r.vigentes).map((s) => s.projectId))],
  projetosDev: projetos.map((p) => ({ id: p.id, companyName: p.company_name })),
}))
console.log(`${r.pendentes.length} pendentes, ${r.decisoes.length} decisões`)
