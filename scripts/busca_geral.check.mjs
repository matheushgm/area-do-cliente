// Self-check da busca geral: node scripts/busca_geral.check.mjs
import assert from 'node:assert/strict'
import { montarIndice, buscar } from '../src/lib/buscaGeral.js'

const fontes = {
  projetos: [
    { id: 'p1', companyName: 'Nomus Indústria' },
    { id: 'p2', companyName: 'Bio Cosméticos' },
    { id: 'p3', companyName: 'Nômade Viagens', momento: 'churn' },
  ],
  secoes: [{ slug: 'personas', titulo: 'Personas', busca: 'personas persona icp' }, { slug: 'atas', titulo: 'Reuniões', busca: 'reunioes meetings atas' }],
  paginas: [{ titulo: 'VertaTask', busca: 'vertatask tarefas tasks', to: '/tarefas' }],
  pessoas: [{ id: 'u1', name: 'João Pereira' }],
  contas: [
    { channel: 'meta', account: 'Nomus' }, { channel: 'google', account: 'Nomus' },
    { channel: 'meta', account: 'Outro Squad' }, { channel: 'meta', account: 'Solta' },
    { channel: 'meta', account: 'Saiu' }, { channel: 'google', account: 'Bio' }, { channel: 'google_keywords', account: 'Nomus' },
  ],
  pastas: [{ id: 'f1', nome: 'NOMUS', project_id: 'p1' }, { id: 'f2', nome: 'Financeiro', espaco: 'Operações' }, { id: 'f3', nome: 'Bio (pasta)', project_id: 'p2' }],
  listas: [
    { id: 'l1', nome: 'Geral', pasta_id: 'f1' }, { id: 'l2', nome: 'Geral', pasta_id: 'f3' }, { id: 'l3', nome: 'Avulsa' },
    { id: 'l4', nome: 'Minha', dono_id: 'u1' }, { id: 'l5', nome: 'Geral', pasta_id: 'arquivada' },
  ],
  vinculos: [
    { account_name: 'Nomus', project_id: 'p1' }, { account_name: 'Outro Squad', project_id: 'p9' },
    { account_name: 'Saiu', project_id: 'p1', hidden: true }, { account_name: 'Bio', project_id: 'p2', hidden_channels: ['google'] },
  ],
}
const membro = montarIndice(fontes)
const admin = montarIndice({ ...fontes, admin: true })
const chaves = (indice, q) => buscar(indice, q).flatMap((g) => g.itens.map((i) => i.chave))
const grupo = (indice, q, tipo) => (buscar(indice, q).find((g) => g.tipo === tipo)?.itens || []).map((i) => i.chave)

assert.deepEqual(buscar(membro, '   '), [])
// sem acento, e o churn fica depois
assert.deepEqual(grupo(membro, 'nom', 'cliente'), ['cliente:p1', 'cliente:p3'])
assert.deepEqual(grupo(membro, 'cosmeticos', 'cliente'), ['cliente:p2'])
// seção só com cliente + seção, em qualquer ordem e nos dois idiomas
assert.deepEqual(grupo(membro, 'personas', 'secao'), [])
assert.deepEqual(grupo(membro, 'nomus', 'secao'), [])
assert.deepEqual(grupo(membro, 'persona nomus', 'secao'), ['secao:p1:personas'])
assert.deepEqual(grupo(membro, 'bio meetings', 'secao'), ['secao:p2:atas'])
assert.equal(buscar(membro, 'persona nomus')[0].itens[0].to, '/cliente/p1/personas')
// contas: canal conhecido, sem ocultas; membro só as dos seus clientes, admin todas
assert.deepEqual(grupo(membro, 'nomus', 'conta'), ['conta:meta:Nomus', 'conta:google:Nomus'])
assert.deepEqual(chaves(membro, 'outro squad'), [])
assert.deepEqual(chaves(membro, 'solta'), [])
assert.deepEqual(chaves(admin, 'outro squad'), ['conta:meta:Outro Squad'])
assert.deepEqual(chaves(admin, 'solta'), ['conta:meta:Solta'])
assert.deepEqual(chaves(admin, 'saiu'), [])
assert.deepEqual(grupo(admin, 'bio', 'conta'), [])
assert.equal(buscar(membro, 'nomus google').find((g) => g.tipo === 'conta').itens[0].to, '/dashboard?cliente=Nomus&canal=google')
// VertaTask: pasta pelo nome dela ou do cliente; lista com a pasta junto; pessoal e de pasta arquivada fora
assert.deepEqual(grupo(membro, 'financeiro', 'pasta'), ['pasta:f2'])
assert.deepEqual(grupo(membro, 'cosmeticos', 'pasta'), ['pasta:f3'])
assert.equal(buscar(membro, 'financeiro')[0].itens[0].to, '/tarefas?pasta=f2')
assert.deepEqual(grupo(membro, 'geral', 'lista'), [])
assert.deepEqual(grupo(membro, 'geral nomus', 'lista'), ['lista:l1'])
assert.deepEqual(grupo(membro, 'geral cosmeticos', 'lista'), ['lista:l2'])
assert.deepEqual(grupo(membro, 'avulsa', 'lista'), ['lista:l3'])
assert.deepEqual(chaves(membro, 'minha'), [])
// pessoas e páginas
assert.deepEqual(chaves(membro, 'joao'), ['pessoa:u1'])
assert.deepEqual(chaves(membro, 'tasks'), ['pagina:/tarefas'])
// limite por grupo
const muitos = montarIndice({ projetos: Array.from({ length: 9 }, (_, n) => ({ id: `x${n}`, companyName: `Cliente ${n}` })) })
assert.equal(buscar(muitos, 'cliente')[0].itens.length, 5)

console.log('busca geral ok')
