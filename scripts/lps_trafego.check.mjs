// Self-check da Central de LPs: node scripts/lps_trafego.check.mjs
import assert from 'node:assert/strict'
import { linkSeguro, chaveDaPagina, ehPagina, paginasComTrafego, etapaDaLp, juntarLps } from '../src/lib/lpsTrafego.js'

assert.equal(chaveDaPagina('https://www.Nomus.com.br/erpindustrial/?utm_source=meta#topo'), 'nomus.com.br/erpindustrial')
assert.equal(chaveDaPagina('nomus.com.br/erpindustrial'), 'nomus.com.br/erpindustrial')
assert.equal(chaveDaPagina(''), '')
assert.ok(ehPagina('https://lp.cliente.com/oferta'))
for (const u of ['https://wa.me/5562999', 'https://api.whatsapp.com/send?phone=1', 'https://www.instagram.com/p/x', '', 'sem link']) assert.ok(!ehPagina(u), u)

for (const u of ['javascript:alert(1)', 'data:text/html,<script>1</script>', ' JavaScript:alert(1)']) assert.ok(/^https:\/\//.test(linkSeguro(u)) || linkSeguro(u) === '', u)
assert.equal(linkSeguro('lp.x.com/a?b=1'), 'https://lp.x.com/a?b=1')
assert.equal(linkSeguro(''), '')

const hoje = '2026-12-18'
const paginas = paginasComTrafego([
  { canal: 'meta', url: 'https://lp.x.com/a?utm=1', dia: '2026-12-17', gasto: 100, cliques: 50, visitas: 40, conv: 5, adId: '1' },
  { canal: 'meta', url: 'https://lp.x.com/a/', dia: '2026-12-10', gasto: 50, cliques: 10, visitas: 8, conv: 1, adId: '2' },
  { canal: 'google', url: 'https://www.lp.x.com/a', dia: '2026-11-01', gasto: 30, cliques: 6, conv: 2 },
  { canal: 'google', url: 'https://lp.x.com/velha', dia: '2026-10-01', gasto: 20, cliques: 4, conv: 0 },
  { canal: 'meta', url: 'https://wa.me/55', dia: '2026-12-17', gasto: 999, cliques: 99, conv: 9, adId: '3' }, // conversa não é página
  { canal: 'meta', url: 'https://lp.x.com/zerada', dia: '2026-12-17', gasto: 0, cliques: 0, conv: 0, adId: '4' }, // sem entrega
])
assert.equal(paginas.length, 2)
const a = paginas.find((p) => p.chave === 'lp.x.com/a')
assert.deepEqual([a.gasto, a.cliques, a.conv, a.primeiro, a.ultimo], [180, 66, 8, '2026-11-01', '2026-12-17'])
assert.deepEqual([a.canais.meta.anuncios, a.canais.meta.visitas, a.canais.google.gasto], [2, 48, 30])

// Etapa: tráfego manda sobre o cadastro
assert.equal(etapaDaLp({ status: 'desativada' }, a, hoje), 'no_ar')
assert.equal(etapaDaLp(null, paginas.find((p) => p.chave === 'lp.x.com/velha'), hoje), 'parada')
assert.equal(etapaDaLp({ status: 'desativada' }, null, hoje), 'parada')
assert.equal(etapaDaLp({ status: 'em_producao' }, null, hoje), 'producao')
assert.equal(etapaDaLp({ aprovacao: { status: 'pendente' } }, null, hoje), 'cliente')
assert.equal(etapaDaLp({ aprovacao: { status: 'reprovado' } }, null, hoje), 'ajustar')
assert.equal(etapaDaLp({ aprovacao: { status: 'aprovado' } }, null, hoje), 'pronta')
assert.equal(etapaDaLp({ status: 'no_ar' }, null, hoje), 'pronta')

// Junção: cadastro casa pela página; duplicado não leva os números; detectada entra sozinha
const linhas = juntarLps([
  { id: 'l1', nome: 'LP A', url: 'http://lp.x.com/a/', createdAt: '2026-10-01' },
  { id: 'l2', nome: 'LP A de novo', url: 'https://lp.x.com/a', createdAt: '2026-10-02' },
  { id: 'l3', nome: 'Em produção', createdAt: '2026-12-01' },
], paginas, hoje)
assert.deepEqual(linhas.map((l) => l.key), ['u:lp.x.com/a', 'u:lp.x.com/velha', 'i:l3', 'i:l2'])
assert.deepEqual(linhas.map((l) => l.etapa), ['no_ar', 'parada', 'producao', 'producao'])
assert.equal(linhas[1].lp, null)

console.log('lps_trafego: ok')
