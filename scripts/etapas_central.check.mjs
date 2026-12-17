// Self-check das etapas da Central de anúncios: node scripts/etapas_central.check.mjs
import assert from 'node:assert/strict'
import { etapaDoAnuncio, ganchoDoRoteiro, funilDoRoteiro, desdeQuando, ETAPAS_CENTRAL } from '../src/lib/etapasCentral.js'

const e = etapaDoAnuncio
assert.equal(e({ status: 'rascunho', copy: 'x' }), 'roteiro_revisar')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'revisao' } }), 'roteiro_revisao')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'pendente' } }), 'roteiro_cliente')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'reprovado_interno' } }), 'roteiro_ajustar')
assert.equal(e({ status: 'aprovado_edicao', copy: 'x', copyAprovacao: { status: 'aprovado' } }), 'peca_produzir')
assert.equal(e({ status: 'para_subir' }), 'peca_produzir') // cadastro manual sem nada
assert.equal(e({ status: 'aprovado_edicao', url: 'https://drive.google.com/x' }), 'peca_pronta')
assert.equal(e({ attachmentPath: 'p/a.mp4', aprovacao: { status: 'pendente' } }), 'peca_cliente')
assert.equal(e({ arquivos: [{ path: 'a' }], aprovacao: { status: 'reprovado' } }), 'peca_ajustar')
assert.equal(e({ url: 'x', aprovacao: { status: 'aprovado' } }), 'subir')
assert.equal(e({ url: 'x', status: 'em_andamento' }), 'no_ar')
assert.equal(e({ status: 'finalizado' }), 'encerrado')
assert.ok(ETAPAS_CENTRAL.every((x) => typeof x.time === 'boolean'))

assert.equal(desdeQuando({ copyAprovacao: { status: 'pendente', enviadoEm: 'A', revisao: { decididoEm: 'B' } }, copy: 'x' }), 'B')
assert.equal(desdeQuando({ copy: 'x', createdAt: '2026-12-01' }), '2026-12-01')

// Os quatro formatos de gancho achados no banco em 17/12/2026
assert.equal(ganchoDoRoteiro('# ROT07 | Fundo | Gancho: Prova\n**Quem:** x\n\n**GANCHO (0 a 5s)**\nPraticidade e economia.'), 'Praticidade e economia.')
assert.equal(ganchoDoRoteiro('**Etapa:** Remarketing | **Gancho:** Explicação\n**Gancho (visual: tela):** "Depois que você escolhe"'), 'Depois que você escolhe')
assert.equal(ganchoDoRoteiro('## ROT09 · Remarketing\n**GANCHO:** Você já conhece o kart.'), 'Você já conhece o kart.')
assert.equal(ganchoDoRoteiro('**GANCHO (0 a 3s):** Quatro da tarde do dia 31.'), 'Quatro da tarde do dia 31.')
assert.equal(ganchoDoRoteiro('Colchão novo com 40% off.\nSegunda linha'), 'Colchão novo com 40% off.')
assert.equal(ganchoDoRoteiro(''), '')

assert.equal(funilDoRoteiro('# ROT07 | Fundo | Gancho: Prova'), 'fundo')
assert.equal(funilDoRoteiro('**Etapa:** Remarketing | **Gancho:** x'), 'remarketing')
assert.equal(funilDoRoteiro('Texto solto'), null)

console.log('etapas_central: ok')
