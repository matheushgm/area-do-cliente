// Confere as contas do Orçamento por unidade contra a planilha "Projeção de
// Orçamento - Nacional Kart" (09/12/2026), linha a linha.
//   node scripts/testar_orcamento_unidades.mjs
import { calcularPlano, boletosDoMes, diferencas, novaUnidade } from '../src/lib/orcamentoUnidades.js'
import { PLANILHA_NACIONAL_KART } from '../src/dev/orcamentoUnidadesPlanilha.js'

const dados = PLANILHA_NACIONAL_KART
const { unidades, grupo } = calcularPlano(dados)

// Valores copiados da planilha (R$, 2 casas; leads e quantidades arredondados).
const ESPERADO = {
  'Goiânia': { plataforma: 3460, imposto: 540, leads: 1153, gPlataforma: 870, gImposto: 130, gLeads: 290, disparo: 461.87, qtd: 1443, atend: 1342.30, whats: 476.30, token: 866, total: 6804.17, mensal: 5000, semanal: 1250 },
  'Penha':   { plataforma: 5220, imposto: 780, leads: 1740, gPlataforma: 1740, gImposto: 260, gLeads: 580, disparo: 742.40, qtd: 2320, atend: 2157.60, whats: 765.60, token: 1392, total: 10900, mensal: 8000, semanal: 2000 },
  'Morumbi': { plataforma: 5220, imposto: 780, leads: 1740, gPlataforma: 1740, gImposto: 260, gLeads: 580, disparo: 742.40, qtd: 2320, atend: 2157.60, whats: 765.60, token: 1392, total: 10900, mensal: 8000, semanal: 2000 },
  'Tietê':   { plataforma: 2610, imposto: 390, leads: 870, gPlataforma: 870, gImposto: 130, gLeads: 290, disparo: 0, qtd: 0, atend: 0, whats: 0, token: 0, total: 4000, mensal: 4000, semanal: 1000 },
  'Osasco':  { plataforma: 2175, imposto: 325, leads: 725, gPlataforma: 870, gImposto: 130, gLeads: 290, disparo: 324.80, qtd: 1015, atend: 943.95, whats: 334.95, token: 609, total: 4768.75, mensal: 3500, semanal: 875 },
}
// Grupo = soma das unidades. Na planilha, 4 linhas da coluna "Grupo Nacional" não são a
// soma: imposto e plataforma do Meta saem de 13% sobre os R$ 21.500 (Goiânia está com
// 13,5%: 2.795 / 18.705 lá, 2.815 / 18.685 na soma), os leads do Meta vêm dessa plataforma
// (6.235 lá, 6.228 na soma) e a quantidade de disparos conta o Tietê, que não dispara
// (8.265 lá, 7.098 na soma). Os valores em R$ de disparo, atendimento e total batem.
const GRUPO = { meta: 21500, plataforma: 18685, imposto: 2815, leads: 6228, google: 7000, gPlataforma: 6090, gImposto: 910, gLeads: 2030, disparo: 2271.47, qtd: 7098, atend: 6601.45, total: 37372.92 }

let erros = 0
const confere = (rotulo, obtido, esperado, casas = 2) => {
  const ok = Math.abs(obtido - esperado) < (casas === 0 ? 0.5 : 0.005)
  if (!ok) { erros++; console.log(`  ✗ ${rotulo}: ${obtido.toFixed(4)} (planilha ${esperado})`) }
}

unidades.forEach((c) => {
  const e = ESPERADO[c.nome]
  if (!e) { erros++; console.log(`  ✗ unidade fora da planilha: ${c.nome}`); return }
  confere(`${c.nome} · Meta plataforma`, c.meta.plataforma, e.plataforma)
  confere(`${c.nome} · Meta imposto`, c.meta.imposto, e.imposto)
  confere(`${c.nome} · Meta leads`, c.meta.leads, e.leads, 0)
  confere(`${c.nome} · Google plataforma`, c.google.plataforma, e.gPlataforma)
  confere(`${c.nome} · Google imposto`, c.google.imposto, e.gImposto)
  confere(`${c.nome} · Google leads`, c.google.leads, e.gLeads, 0)
  confere(`${c.nome} · Disparo`, c.disparo, e.disparo)
  confere(`${c.nome} · Qtd. de disparos`, c.disparoQtd, e.qtd, 0)
  confere(`${c.nome} · Atendimentos`, c.atendimentos, e.atend)
  confere(`${c.nome} · Qtd. atendimento`, c.atendimentoQtd, e.qtd, 0)
  confere(`${c.nome} · Custo WhatsApp`, c.custoWhats, e.whats)
  confere(`${c.nome} · Token IA`, c.tokenIa, e.token)
  confere(`${c.nome} · Valor total`, c.total, e.total)
  confere(`${c.nome} · Tráfego mensal`, c.trafegoMensal, e.mensal)
  confere(`${c.nome} · Tráfego semanal`, c.trafegoSemanal, e.semanal)
})

confere('Grupo · Meta', grupo.meta.total, GRUPO.meta)
confere('Grupo · Meta plataforma', grupo.meta.plataforma, GRUPO.plataforma)
confere('Grupo · Meta imposto', grupo.meta.imposto, GRUPO.imposto)
confere('Grupo · Meta leads', grupo.meta.leads, GRUPO.leads, 0)
confere('Grupo · Meta CPL', grupo.meta.cpl, 3)
confere('Grupo · Google', grupo.google.total, GRUPO.google)
confere('Grupo · Google plataforma', grupo.google.plataforma, GRUPO.gPlataforma)
confere('Grupo · Google imposto', grupo.google.imposto, GRUPO.gImposto)
confere('Grupo · Google leads', grupo.google.leads, GRUPO.gLeads, 0)
confere('Grupo · Disparo', grupo.disparo, GRUPO.disparo)
confere('Grupo · Qtd. de disparos', grupo.disparoQtd, GRUPO.qtd, 0)
confere('Grupo · Valor unitário', grupo.disparoUnit, 0.32)
confere('Grupo · Atendimentos', grupo.atendimentos, GRUPO.atend)
confere('Grupo · Valor total', grupo.total, GRUPO.total)

// Boletos: Meta numa conta só, Google uma conta por unidade.
const b = boletosDoMes(dados)
confere('Boleto Meta', b.linhas.find((l) => l.canal === 'meta').valor, 21500)
confere('Boletos Google (qtd.)', b.linhas.filter((l) => l.canal === 'google').length, 5, 0)
confere('Boletos do mês', b.total, 28500)
confere('Fora dos boletos', b.fora.total, 2271.47 + 6601.45)

// Duas unidades na mesma conta do Google somam num boleto só.
const juntas = { ...dados, unidades: dados.unidades.map((u) => (u.nome === 'Tietê' ? { ...u, contaGoogle: ' nacional kart - são paulo ' } : u)) }
const bj = boletosDoMes(juntas)
confere('Boletos Google com conta repetida (qtd.)', bj.linhas.filter((l) => l.canal === 'google').length, 4, 0)
confere('Boleto Google São Paulo (Penha + Tietê)', bj.linhas.find((l) => l.unidades.length === 2).valor, 3000)

// Histórico: só o que mudou.
const depois = {
  ...dados,
  custoToken: 0.7,
  unidades: [...dados.unidades.map((u) => (u.nome === 'Penha' ? { ...u, meta: 7000 } : u)).filter((u) => u.nome !== 'Osasco'), novaUnidade('Campinas')],
}
const d = diferencas(dados, depois)
const tipos = d.map((x) => `${x.tipo}:${x.campo || ''}:${x.unidade || ''}`).sort().join(' | ')
const esperado = ['campo:custoToken:', 'campo:meta:Penha', 'unidadeNova::Campinas', 'unidadeRemovida::Osasco'].sort().join(' | ')
if (tipos !== esperado) { erros++; console.log(`  ✗ diferenças: ${tipos}`) }
if (diferencas(dados, dados).length) { erros++; console.log('  ✗ plano igual não deveria ter diferença') }
if (diferencas(null, dados)[0]?.tipo !== 'criado') { erros++; console.log('  ✗ primeira gravação deveria ser "criado"') }

console.log(erros ? `\n${erros} diferença(s) contra a planilha` : 'Tudo bate com a planilha (5 unidades, grupo, boletos e histórico).')
process.exit(erros ? 1 : 0)
