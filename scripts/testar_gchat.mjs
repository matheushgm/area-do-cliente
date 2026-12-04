// Teste: o app VertaTask consegue mandar mensagem direta para uma pessoa no Google Chat?
//
//   node scripts/testar_gchat.mjs <chave-da-conta-de-servico.json> <id-numérico> [--enviar]
//
// O id é o profiles.google_chat_id da pessoa: com autenticação de app o Chat não aceita e-mail.
//
// Sem --enviar só procura a mensagem direta (não manda nada).
import fs from 'node:fs'
import { credencialChat, tokenChat, dmDe, enviarMensagem } from '../api/_gchat.js'

const [arquivo, id] = process.argv.slice(2)
if (!arquivo || !id) { console.error('uso: node scripts/testar_gchat.mjs <chave.json> <id-numérico> [--enviar]'); process.exit(1) }

const token = await tokenChat(credencialChat(fs.readFileSync(arquivo, 'utf8')))
console.log('token do app: ok')
const dm = await dmDe(token, id)
console.log('mensagem direta:', dm || 'não existe (404)')
if (dm && process.argv.includes('--enviar')) {
  const r = await enviarMensagem(token, dm, { text: 'Teste do VertaTask: as notificações vão chegar por aqui.' }, 'teste-notificacoes')
  console.log('enviada:', r.name)
}
