// Self-check das regras da agenda (api/_agenda.js e src/lib/agenda.js): node scripts/agenda.check.mjs
import assert from 'node:assert/strict'
import { janela, reuniaoDoEvento, diaSP } from '../api/_agenda.js'
import { estadoDaReuniao, horasDeReuniao, proximaReuniao, horario, fmtDuracao } from '../src/lib/agenda.js'

const P = '11111111-1111-1111-1111-111111111111'
const casa = ['revenuelab.com.br']
const base = {
  id: 'abc', status: 'confirmed', summary: ' Kickoff Nomus ', eventType: 'default',
  start: { dateTime: '2026-12-21T09:00:00-03:00' }, end: { dateTime: '2026-12-21T10:00:00-03:00' },
  organizer: { email: 'eu@revenuelab.com.br', self: true },
  attendees: [
    { email: 'eu@revenuelab.com.br', self: true, responseStatus: 'accepted' },
    { email: 'ana@nomus.com.br', responseStatus: 'needsAction' },
    { email: 'sala@resource.calendar.google.com', resource: true },
  ],
  hangoutLink: 'https://meet.google.com/xyz', htmlLink: 'https://calendar.google.com/x',
}

// janela: hoje 00:00 até o fim do 7º dia seguinte, em São Paulo (01:30 UTC de 22/12 ainda é 21/12 lá)
const j = janela(new Date('2026-12-22T01:30:00Z'))
assert.equal(j.hoje, '2026-12-21')
assert.equal(j.de, '2026-12-21T03:00:00.000Z')
assert.equal(j.ate, '2026-12-29T03:00:00.000Z')
assert.equal(diaSP('2026-12-22T02:59:00Z'), '2026-12-21')

// reunião comum
const r = reuniaoDoEvento(base, { profileId: P, casa })
assert.equal(r.id, `${P}:abc`)
assert.equal(r.dia, '2026-12-21')
assert.equal(r.titulo, 'Kickoff Nomus')
assert.equal(r.inicio, '2026-12-21T12:00:00.000Z')
assert.equal(r.convidados, 1) // a sala não conta
assert.equal(r.externo, true)
assert.equal(r.sou_organizador, true)
assert.equal(r.resposta, 'accepted')
assert.equal(r.link_meet, 'https://meet.google.com/xyz')

// fica de fora: recusada, cancelada, dia inteiro, local de trabalho, fora do escritório
assert.equal(reuniaoDoEvento({ ...base, attendees: [{ email: 'eu@x', self: true, responseStatus: 'declined' }] }, { profileId: P, casa }), null)
assert.equal(reuniaoDoEvento({ ...base, status: 'cancelled' }, { profileId: P, casa }), null)
assert.equal(reuniaoDoEvento({ ...base, start: { date: '2026-12-21' }, end: { date: '2026-12-22' } }, { profileId: P, casa }), null)
assert.equal(reuniaoDoEvento({ ...base, eventType: 'workingLocation' }, { profileId: P, casa }), null)
assert.equal(reuniaoDoEvento({ ...base, eventType: 'outOfOffice' }, { profileId: P, casa }), null)

// particular: entra como "Ocupado", sem título nem links
const priv = reuniaoDoEvento({ ...base, visibility: 'private', location: 'Consultório' }, { profileId: P, casa })
assert.equal(priv.privado, true)
assert.equal(priv.titulo, null)
assert.equal(priv.link_meet, null)
assert.equal(priv.local, null)
assert.equal(priv.externo, false)

// só gente da casa; Zoom pelo ponto de entrada; convidado sem resposta da pessoa
const interna = reuniaoDoEvento({
  ...base, hangoutLink: undefined, organizer: { email: 'chefe@revenuelab.com.br' },
  conferenceData: { entryPoints: [{ entryPointType: 'phone', uri: 'tel:1' }, { entryPointType: 'video', uri: 'https://zoom.us/j/1' }] },
  attendees: [{ email: 'eu@revenuelab.com.br', self: true, responseStatus: 'tentative' }, { email: 'chefe@revenuelab.com.br' }],
}, { profileId: P, casa })
assert.equal(interna.externo, false)
assert.equal(interna.link_meet, 'https://zoom.us/j/1')
assert.equal(interna.resposta, 'tentative')
assert.equal(interna.sou_organizador, false)

// evento só meu (sem convidados) entra: ocupa o horário
assert.equal(reuniaoDoEvento({ ...base, attendees: undefined }, { profileId: P, casa }).convidados, 0)

// tela
const lista = [
  { inicio: '2026-12-21T12:00:00Z', fim: '2026-12-21T13:00:00Z' },
  { inicio: '2026-12-21T12:30:00Z', fim: '2026-12-21T13:30:00Z' }, // sobreposta: conta uma vez
  { inicio: '2026-12-21T17:00:00Z', fim: '2026-12-21T17:45:00Z' },
]
assert.equal(horasDeReuniao(lista), 2.25)
assert.equal(horasDeReuniao([]), 0)
const agora = new Date('2026-12-21T12:40:00Z')
assert.equal(estadoDaReuniao(lista[0], agora), 'agora')
assert.equal(estadoDaReuniao(lista[2], agora), 'depois')
assert.equal(estadoDaReuniao(lista[0], new Date('2026-12-21T14:00:00Z')), 'passou')
assert.equal(proximaReuniao(lista, agora), lista[2])
assert.equal(proximaReuniao(lista, new Date('2026-12-21T18:00:00Z')), null)
assert.equal(horario('2026-12-21T12:00:00Z', 'pt-BR'), '09:00')
assert.equal(fmtDuracao(45), '45 min')
assert.equal(fmtDuracao(60), '1h')
assert.equal(fmtDuracao(135), '2h15')
assert.equal(fmtDuracao(horasDeReuniao(lista) * 60), '2h15')

console.log('agenda: ok')
