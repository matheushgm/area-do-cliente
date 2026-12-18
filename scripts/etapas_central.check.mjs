// Self-check das etapas da Central de anúncios: node scripts/etapas_central.check.mjs
import assert from 'node:assert/strict'
import { voltaDaEtapa, etapaDoAnuncio, ganchoDoRoteiro, funilDoRoteiro, desdeQuando, secoesDoRoteiro, andamentoDoAnuncio, ETAPAS_CENTRAL } from '../src/lib/etapasCentral.js'

const e = etapaDoAnuncio
assert.equal(e({ status: 'rascunho', copy: 'x' }), 'roteiro_revisao')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'revisao' } }), 'roteiro_revisao')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'pendente' } }), 'roteiro_cliente')
assert.equal(e({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'reprovado_interno' } }), 'roteiro_ajustar')
assert.equal(e({ status: 'aprovado_edicao', copy: 'x', copyAprovacao: { status: 'aprovado' } }), 'peca_produzir')
assert.equal(e({ status: 'para_subir' }), 'peca_produzir') // cadastro manual sem nada
assert.equal(e({ status: 'rascunho' }), 'roteiro_revisao') // novo anúncio que começa pelo roteiro
assert.equal(e({ status: 'aprovado_edicao', url: 'https://drive.google.com/x' }), 'peca_pronta')
assert.equal(e({ attachmentPath: 'p/a.mp4', aprovacao: { status: 'pendente' } }), 'peca_cliente')
assert.equal(e({ arquivos: [{ path: 'a' }], aprovacao: { status: 'reprovado' } }), 'peca_ajustar')
assert.equal(e({ url: 'x', aprovacao: { status: 'aprovado' } }), 'subir')
assert.equal(e({ url: 'x', status: 'em_andamento' }), 'no_ar')
assert.equal(e({ status: 'finalizado' }), 'encerrado')
assert.ok(!ETAPAS_CENTRAL.some((x) => x.id === 'roteiro_revisar'))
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

// Cabeçalho do time com "Mensagem:" e "Gancho:" na mesma linha não vira seção
const rot = [
  '# ROT03 | Meio | Gancho: Dor',
  '**Mensagem:** Problema-solução · **Gancho:** Dilema',
  '**Quem:** cliente',
  '',
  '**GANCHO (0 a 5s)**',
  'Se você acorda com dor na lombar,',
  'o problema pode não ser a coluna.',
  '',
  '**MENSAGEM (5 a 40s):** O colchão afundado tira o apoio.',
  '',
  '**CTA:** Chama no WhatsApp.',
  '---',
  'Legenda: nada',
].join('\n')
assert.deepEqual(secoesDoRoteiro(rot).map((x) => x.rotulo), ['gancho', 'mensagem', 'cta'])
assert.equal(secoesDoRoteiro(rot)[0].texto, 'Se você acorda com dor na lombar,\no problema pode não ser a coluna.')
assert.equal(secoesDoRoteiro(rot)[2].texto, 'Chama no WhatsApp.')
assert.equal(ganchoDoRoteiro(rot), 'Se você acorda com dor na lombar,')
assert.deepEqual(secoesDoRoteiro('Texto solto de estático'), [])
assert.deepEqual(secoesDoRoteiro('**Mensagem:** Prova\n**GANCHO:** Oi\n**CTA da arte:** Compre'), [{ rotulo: 'gancho', texto: 'Oi' }, { rotulo: 'cta', texto: 'Compre' }])

assert.deepEqual(andamentoDoAnuncio({
  createdAt: '2026-12-14', url: 'x',
  copyAprovacao: { status: 'aprovado', editado: true, etapa: 'interna', enviadoEm: '2026-12-14T10', decididoEm: '2026-12-16', revisao: { decididoEm: '2026-12-15', por: { nome: 'Ana' } } },
  aprovacao: { status: 'pendente', enviadoEm: '2026-12-17' },
}).map((x) => x.id), ['criado', 'enviadoRevisao', 'revisado', 'clienteAprovouAjuste', 'pecaEnviada'])
assert.equal(andamentoDoAnuncio({ copyAprovacao: { status: 'reprovado_interno', revisao: { decididoEm: 'B', por: { nome: 'Ana' } } } })[0].nome, 'Ana')

assert.equal(funilDoRoteiro('# ROT07 | Fundo | Gancho: Prova'), 'fundo')
assert.equal(funilDoRoteiro('**Etapa:** Remarketing | **Gancho:** x'), 'remarketing')
assert.equal(funilDoRoteiro('Texto solto'), null)


// Voltar uma etapa
{
  const peca = { url: 'https://x', status: 'para_subir' }
  assert.equal(voltaDaEtapa({ ...peca, status: 'finalizado' }).para, 'no_ar')
  assert.equal(voltaDaEtapa({ ...peca, status: 'em_andamento', aprovacao: { status: 'aprovado' } }).para, 'subir')
  assert.equal(voltaDaEtapa({ ...peca, status: 'em_andamento' }).para, 'peca_pronta')
  const subir = voltaDaEtapa({ ...peca, aprovacao: { status: 'aprovado' } })
  assert.equal(subir.para, 'peca_pronta'); assert.ok(subir.apagaDecisao)
  assert.equal(voltaDaEtapa({ ...peca, aprovacao: { status: 'pendente' } }).para, 'peca_pronta')
  assert.equal(voltaDaEtapa({ ...peca, aprovacao: { status: 'reprovado' } }), null)
  assert.equal(voltaDaEtapa(peca), null)
  const leva = voltaDaEtapa({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'pendente', levaId: 'L1' } })
  assert.equal(leva.para, 'roteiro_revisao'); assert.equal(leva.levaId, 'L1')
  assert.equal(voltaDaEtapa({ status: 'rascunho', copy: 'x', copyAprovacao: { status: 'revisao', levaId: 'L1' } }).levaId, 'L1')
  assert.equal(voltaDaEtapa({ status: 'rascunho', copy: 'x' }), null)
  assert.equal(voltaDaEtapa({ status: 'aprovado_edicao', copy: 'x', copyAprovacao: { status: 'aprovado' } }), null)
}
console.log('etapas_central: ok')
