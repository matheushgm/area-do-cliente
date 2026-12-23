// node scripts/perfil_persona.check.mjs
import assert from 'node:assert/strict'
import { secoesDoPerfil, doresDoCorpo, paresDoCorpo, tipoDoCorpo, corpoParaEditar, corpoEditado, trocarSecao, paraLeitura } from '../src/lib/perfilPersona.js'

const perfil = `PERFIL GERAL
- Nome: Carla Souza
- Idade: 38 anos

---

PRINCIPAIS DORES
- Dor: Perde vendas no fim de semana
  - Por que isso trava ele: acha que precisa contratar
- Dor: Não sabe o lucro

---

FRASES QUE ELA DIZ (crenças e senso comum)
- "Já tentei de tudo"
- "MARKETING É CARO"

---

INSIGHT ESTRATÉGICO
Ela compra tempo, não ferramenta.`

const s = secoesDoPerfil(perfil)
assert.deepEqual(s.map((x) => x.titulo), ['Perfil geral', 'Principais dores', 'Frases que ela diz (crenças e senso comum)', 'Insight estratégico'])
assert.equal(paraLeitura(s)[0].titulo, 'Insight estratégico')
assert.deepEqual(s.map((x) => tipoDoCorpo(x.corpo)), ['pares', 'dores', 'lista', 'texto'])
assert.deepEqual(paresDoCorpo(s[0].corpo)[0], ['Nome', 'Carla Souza'])

// abrir e salvar sem mexer não muda nada, em nenhuma seção
for (const x of s) assert.equal(trocarSecao(perfil, x)(corpoEditado(corpoParaEditar(x.corpo), x.corpo)), perfil)

// dores: seta digitada como → ou ->, rótulo de antes mantido, e o formato que o Criativos com IA lê
assert.equal(corpoParaEditar(s[1].corpo), 'Perde vendas no fim de semana → acha que precisa contratar\nNão sabe o lucro')
const dores = corpoEditado('Dor nova -> trava nova\n\nOutra', s[1].corpo)
assert.equal(dores, '- Dor: Dor nova\n  - Por que isso trava ele: trava nova\n- Dor: Outra')
const editado = trocarSecao(perfil, s[1])(dores)
assert.deepEqual(doresDoCorpo(secoesDoPerfil(editado)[1].corpo).dores, [{ dor: 'Dor nova', trava: 'trava nova' }, { dor: 'Outra', trava: '' }])
assert.equal(editado.replace(dores, s[1].corpo), perfil) // o resto não muda

// dor com seta no próprio texto: edita o corpo cru, para não quebrar a frase
const comSeta = '- Dor: Lead → venda não fecha\n  - Por que isso trava ela: x'
assert.equal(corpoEditado(corpoParaEditar(comSeta), comSeta), comSeta)

// lista: o "---" digitado não pode criar seção
assert.equal(corpoEditado('a\n---\n- b', '- x'), '- a\n- b')

// perfis antigos em markdown, com título vazio no começo, e texto sem nenhum título
const md = secoesDoPerfil('# BUYER PERSONA: FERNANDA\n\n### 👤 PERFIL GERAL\n\n**Fernanda, 34 anos**\nGerente\n\n## 3. PRINCIPAIS DORES\n\n1. **Prazo** curto')
assert.deepEqual(md.map((x) => x.titulo), ['Perfil geral', 'Principais dores'])
assert.equal(corpoParaEditar(md[0].corpo), md[0].corpo)
assert.deepEqual(secoesDoPerfil('só um parágrafo').map((x) => [x.titulo, x.corpo]), [['', 'só um parágrafo']])
assert.deepEqual(secoesDoPerfil(''), [])

console.log('perfil_persona: ok')
