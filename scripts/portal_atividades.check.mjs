// Self-check da trava do log do Meta com a sessão do portal (api/meta-activities.js): sem sessão, chave
// sem o módulo, conta de outro cliente ou oculta, conta de nome parecido (o log sai pelo id, não pelo nome)
// e o autor da mudança, que não pode sair para o cliente.
// Banco e Meta são simulados (nada é chamado de verdade): node scripts/portal_atividades.check.mjs
import assert from 'node:assert/strict'

process.env.SUPABASE_URL = 'https://banco.teste'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'chave-de-teste'
process.env.META_TOKEN = 'token-de-teste'
delete process.env.SUPABASE_SECRET_KEY

const { signSession, hashVersion } = await import('../api/_portal_auth.js')
const { default: handler } = await import('../api/meta-activities.js')

const PID = '11111111-1111-4111-8111-111111111111'
const share = { id: 's1', project_id: PID, enabled: true, expires_at: null, password_hash: 'v1$sal$0123456789abcdef0123456789abcdef', permissions: {} }
const pedidosAoMeta = []
const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } })
globalThis.fetch = async (url) => {
  const u = String(url)
  if (u.includes('/rest/v1/project_shares')) return json([share])
  if (u.includes('/rest/v1/dashboard_accounts')) return json([{ account_name: 'Conta A', hidden: false }, { account_name: 'Conta Sem Id', hidden: false }, { account_name: 'Conta Oculta', hidden: true }])
  if (u.includes('/rpc/dash_ids_contas')) return json([{ conta: 'Conta A', canal: 'meta', id: '1' }, { conta: 'Conta A', canal: 'google', id: '77' }])
  if (u.includes('graph.facebook.com')) {
    pedidosAoMeta.push(u)
    if (u.includes('/adaccounts')) return json({ data: [{ name: 'Conta A!', account_id: '5' }, { name: 'Conta A', account_id: '1' }, { name: 'Conta B', account_id: '2' }, { name: 'Conta Oculta', account_id: '3' }, { name: 'Conta Sem Id', account_id: '4' }] })
    return json({ data: [{ event_type: 'update_ad_run_status', event_time: '2026-12-20T12:00:00+0000', object_type: 'ADGROUP', object_name: 'Anúncio 1', object_id: '9', actor_name: 'Fulano do Time', extra_data: JSON.stringify({ old_value: 'Ativo', new_value: 'Inativo' }) }] })
  }
  throw new Error(`pedido inesperado: ${u}`)
}

const token = await signSession('chave-de-teste', { sid: 's1', pid: PID, exp: Date.now() + 60_000, hv: hashVersion(share.password_hash) })
const chamar = (contas, comToken = true) => handler(new Request(
  `https://app.teste/api/meta-activities?projectId=${PID}&accounts=${encodeURIComponent(contas)}&since=2026-12-10&until=2026-12-23`,
  { headers: comToken ? { Authorization: `Bearer ${token}` } : {} },
))

assert.equal((await chamar('Conta A', false)).status, 401, 'sem sessão do portal não entra')

assert.equal((await chamar('Conta A')).status, 403, 'chave sem o módulo otimizacoes não lê o log')
assert.equal(pedidosAoMeta.length, 0, 'recusado antes de chamar o Meta')

share.permissions = { otimizacoes: 'view' }
assert.equal((await chamar('Conta B|Conta Oculta')).status, 400, 'conta de outro cliente ou oculta é descartada')
assert.equal(pedidosAoMeta.length, 0, 'nenhuma conta do projeto = nada é pedido ao Meta')

const r = await chamar('Conta A|Conta B')
assert.equal(r.status, 200)
const corpo = await r.json()
assert.deepEqual(corpo.accounts, ['Conta A'], 'só a conta do projeto é lida')
assert.ok(!pedidosAoMeta.some((u) => u.includes('act_2') || u.includes('act_3')), 'o log das outras contas não é pedido')
assert.ok(pedidosAoMeta.some((u) => u.includes('act_1/')), 'o log lido é o da conta do projeto, pelo id')
assert.ok(!pedidosAoMeta.some((u) => u.includes('act_5')), 'conta de nome parecido (mesma chave normalizada) não é lida')

const semId = await (await chamar('Conta Sem Id')).json()
assert.deepEqual(semId.accounts, [], 'conta do projeto sem id conhecido fica sem log, não cai no nome')
assert.ok(!pedidosAoMeta.some((u) => u.includes('act_4')), 'e nada dela é pedido ao Meta')
assert.equal(corpo.itens.length, 1, 'o evento do log vira um item')
assert.ok(!JSON.stringify(corpo).includes('Fulano'), 'o nome de quem fez a mudança não sai para o cliente')

share.enabled = false
assert.notEqual((await chamar('Conta A')).status, 200, 'chave desativada perde o acesso')

console.log('portal_atividades.check: ok')
