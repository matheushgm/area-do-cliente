// Self-check das regras do título da aba: node scripts/titulo_aba.check.mjs
import assert from 'node:assert/strict'
import { encurtar, nomeCurto, montarTitulo, tituloVencedor, PADRAO } from '../src/lib/tituloAba.js'

assert.equal(nomeCurto('Bio Cosméticos LTDA'), 'Bio Cosméticos')
assert.equal(nomeCurto('Casa de Ração Silva'), 'Casa de Ração')
assert.equal(nomeCurto('A Nacional Kart Goiânia'), 'A Nacional Kart')
assert.equal(nomeCurto('Clínica Vital S.A.'), 'Clínica Vital')
assert.equal(nomeCurto('Connu'), 'Connu')
assert.equal(nomeCurto('Supercalifragilístico Expialidocious'), 'Supercalifragil…')
assert.equal(nomeCurto(''), '')
assert.equal(encurtar('Ajustar a landing page da Connu'), 'Ajustar a landing…')
assert.equal(montarTitulo(['Connu', '', 'Geral']), 'Connu · Geral')
assert.equal(montarTitulo(['Otimizações'], 12), '(12) Otimizações')
assert.equal(montarTitulo(['Intake'], 0), 'Intake')
assert.equal(montarTitulo([null, '']), null)
assert.equal(tituloVencedor([]), PADRAO)
assert.equal(tituloVencedor([{ nivel: 0, ordem: 1, texto: 'VertaTask' }, { nivel: 1, ordem: 2, texto: null }]), 'VertaTask')
assert.equal(tituloVencedor([{ nivel: 1, ordem: 1, texto: 'A' }, { nivel: 0, ordem: 2, texto: 'B' }]), 'A')
assert.equal(tituloVencedor([{ nivel: 1, ordem: 1, texto: 'A' }, { nivel: 1, ordem: 2, texto: 'B' }]), 'B')
console.log('titulo_aba: ok')
