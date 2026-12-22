// node scripts/fotos_perfil.check.mjs
// Foto do perfil: a do Google (evento do Chat) vale mais que a do ClickUp, que não a troca.
import assert from 'node:assert/strict'
import { fotoDoGoogle } from '../api/_gworkspace_acao.js'
import { atualizarFotos } from '../api/_clickup_fotos.js'

assert.equal(fotoDoGoogle('https://lh3.googleusercontent.com/a/ACg8oc=k-s64'), 'https://lh3.googleusercontent.com/a/ACg8oc=k-s64')
assert.equal(fotoDoGoogle('https://lh3.googleusercontent.com/a/default-user=s64'), null) // silhueta de quem não pôs foto
assert.equal(fotoDoGoogle('https://evil.example\\@x.googleusercontent.com/a'), null)
assert.equal(fotoDoGoogle('http://lh3.googleusercontent.com/a/x'), null)
assert.equal(fotoDoGoogle(undefined), null)

const gravadas = []
const sb = {
  from: () => ({
    select: () => ({ not: async () => ({ data: [
      { id: 'g', clickup_user_id: 1, foto_url: 'https://lh3.googleusercontent.com/a/G' },
      { id: 'c', clickup_user_id: 2, foto_url: 'https://attachments.clickup.com/old.png' },
      { id: 'n', clickup_user_id: 3, foto_url: null },
    ] }) }),
    update: (v) => ({ eq: async (_, id) => { gravadas.push([id, v.foto_url]); return {} } }),
  }),
}
const membros = [1, 2, 3].map((id) => ({ user: { id, profilePicture: `https://attachments.clickup.com/${id}.png` } }))
const fetchFn = async () => ({ ok: true, json: async () => ({ teams: [{ id: '9', members: membros }] }) })
const r = await atualizarFotos({ sb, token: 't', team: '9', fetchFn })
assert.equal(r.ok, true)
assert.deepEqual(gravadas, [['c', 'https://attachments.clickup.com/2.png'], ['n', 'https://attachments.clickup.com/3.png']])
console.log('fotos_perfil: ok')
