// Busca geral (paleta Ctrl+K): regras puras, sem rede. Self-check: node scripts/busca_geral.check.mjs
// O índice é montado no navegador com o que a pessoa já enxerga (projetos do AppContext, menu,
// time e contas do Dashboard); a busca só navega para telas que já existem.
import { semAcento } from './buscaRelacao.js'

export const GRUPOS = ['cliente', 'secao', 'pasta', 'lista', 'ata', 'persona', 'conta', 'pessoa', 'pagina']
const CANAIS = { meta: 'Meta', google: 'Google' }

/**
 * projetos: os do AppContext (já filtrados pelo squad). secoes: [{ slug, titulo, busca }].
 * paginas: [{ titulo, busca, to }]. pessoas: perfis do time. contas: dash_accounts_public
 * ({ channel, account }). vinculos: dashboard_accounts_public. admin: vê conta de qualquer cliente.
 * pastas / listas: tarefas_pastas e tarefas_listas não arquivadas (a RLS já tirou o que a pessoa não vê).
 * atas: meeting_minutes ({ id, title, project_id, outros_projetos, meeting_date }). personas: { id, name, project_id }.
 */
export function montarIndice({ projetos = [], secoes = [], paginas = [], pessoas = [], contas = [], vinculos = [], pastas = [], listas = [], atas = [], personas = [], admin = false }) {
  const itens = []
  const nomeDe = new Map()
  for (const p of projetos) {
    const nome = p.companyName || p.company_name
    if (!nome) continue
    nomeDe.set(p.id, nome)
    const fim = p.momento === 'churn'
    const a = semAcento(nome)
    itens.push({ tipo: 'cliente', chave: `cliente:${p.id}`, titulo: nome, texto: a, to: `/cliente/${p.id}`, fim })
    for (const s of secoes) {
      const b = semAcento(s.busca || s.titulo)
      // `partes`: a seção só aparece quando a busca cita o cliente E a seção ("personas nomus")
      itens.push({ tipo: 'secao', chave: `secao:${p.id}:${s.slug}`, titulo: s.titulo, sub: nome, texto: `${a} ${b}`, partes: [a, b], to: `/cliente/${p.id}/${s.slug}`, fim })
    }
  }

  // VertaTask: a pasta casa também pelo nome do cliente dela; a lista segue a regra da seção
  // ("geral nomus"), porque quase toda pasta tem uma "Geral". Lista pessoal e de pasta arquivada ficam de fora.
  const pastaDe = new Map()
  for (const p of pastas) {
    if (!p.nome) continue
    const a = semAcento(`${p.nome} ${nomeDe.get(p.project_id) || ''}`)
    pastaDe.set(p.id, { nome: p.nome, a })
    itens.push({ tipo: 'pasta', chave: `pasta:${p.id}`, titulo: p.nome, sub: p.project_id ? '' : p.espaco || '', texto: `${a} vertatask`, to: `/tarefas?pasta=${p.id}` })
  }
  for (const l of listas) {
    if (!l.nome || l.dono_id) continue
    const pasta = pastaDe.get(l.pasta_id)
    if (l.pasta_id && !pasta) continue
    const b = semAcento(l.nome)
    itens.push({
      tipo: 'lista', chave: `lista:${l.id}`, titulo: l.nome, sub: pasta?.nome, to: `/tarefas?lista=${l.id}`,
      ...(pasta ? { texto: `${pasta.a} ${b}`, partes: [pasta.a, b] } : { texto: b }),
    })
  }

  // Ata e persona casam pelo título (ou nome), com ou sem o cliente junto; só o nome do cliente não as
  // traz, senão "nomus" encheria a tela. A ata de vários projetos abre no primeiro que a pessoa enxerga.
  for (const m of atas) {
    const ids = [m.project_id, ...(m.outros_projetos || [])].filter((id) => nomeDe.has(id))
    if (!m.title || !ids.length) continue
    const a = semAcento(ids.map((id) => nomeDe.get(id)).join(' '))
    itens.push({
      tipo: 'ata', chave: `ata:${m.id}`, titulo: m.title, sub: nomeDe.get(ids[0]), data: m.meeting_date, ordem: m.meeting_date || '',
      texto: `${a} ${semAcento(m.title)} ata reuniao meeting`, partes: [a], to: `/cliente/${ids[0]}/atas?ata=${m.id}`,
    })
  }
  for (const p of personas) {
    const cliente = nomeDe.get(p.project_id)
    if (!p.name || !cliente) continue
    const a = semAcento(cliente)
    itens.push({ tipo: 'persona', chave: `persona:${p.id}`, titulo: p.name, sub: cliente, texto: `${a} ${semAcento(p.name)} persona`, partes: [a], to: `/cliente/${p.project_id}/personas` })
  }

  // Conta de anúncio é aberta a todo logado no banco: quem não é admin só acha as dos seus clientes
  // (mesma regra da Inicial). Oculta = cliente que saiu ou conta que não operamos.
  const vinculo = new Map(vinculos.map((v) => [v.account_name?.trim(), v]))
  for (const c of contas) {
    const conta = c.account?.trim()
    if (!conta || !CANAIS[c.channel]) continue
    const v = vinculo.get(conta)
    if (v?.hidden || (v?.hidden_channels || []).includes(c.channel)) continue
    const cliente = nomeDe.get(v?.project_id)
    if (!admin && !cliente) continue
    itens.push({
      tipo: 'conta', chave: `conta:${c.channel}:${conta}`, titulo: conta, sub: [CANAIS[c.channel], cliente].filter(Boolean).join(' · '),
      texto: semAcento(`${conta} ${cliente || ''} ${c.channel} dashboard`),
      to: `/dashboard?cliente=${encodeURIComponent(conta)}&canal=${c.channel}`,
    })
  }

  for (const m of pessoas) {
    if (m.name) itens.push({ tipo: 'pessoa', chave: `pessoa:${m.id}`, titulo: m.name, texto: semAcento(m.name), to: `/colaboradores/${m.id}` })
  }
  for (const p of paginas) {
    itens.push({ tipo: 'pagina', chave: `pagina:${p.to}`, titulo: p.titulo, texto: semAcento(p.busca || p.titulo), to: p.to })
  }
  return itens
}

/** Linha da busca de tarefas (buscaRelacao.js) no formato de item da paleta. */
export const itemDaTarefa = (r) => ({
  tipo: 'tarefa', chave: `tarefa:${r.id}`, titulo: r.titulo, to: `/tarefas?tarefa=${r.id}`,
  sub: [r.lista?.pasta?.nome, r.lista?.nome].filter(Boolean).join(' › '), concluida: r.status_tipo === 'closed',
})

/** Todas as palavras, em qualquer ordem, sem acento. Devolve [{ tipo, itens }] na ordem de GRUPOS. */
export function buscar(indice, q, porGrupo = 5) {
  const palavras = semAcento(q).split(/\s+/).filter(Boolean)
  if (!palavras.length) return []
  const tem = (s) => palavras.every((p) => s.includes(p))
  // título que começa pelo que foi digitado, depois palavra que começa, depois o resto; churn no fim.
  // No empate, a mais recente (`ordem`, a data da ata) e depois o alfabeto.
  const nota = (i) => {
    const t = semAcento(i.titulo)
    return (i.fim ? 10 : 0) + (t.startsWith(palavras[0]) ? 0 : t.split(/\s+/).some((w) => w.startsWith(palavras[0])) ? 1 : 2)
  }
  const achados = indice.filter((i) => tem(i.texto) && !(i.partes || []).some(tem)).map((i) => ({ i, n: nota(i) }))
  return GRUPOS.map((tipo) => ({
    tipo,
    itens: achados.filter((x) => x.i.tipo === tipo).sort((a, b) => a.n - b.n || (b.i.ordem || '').localeCompare(a.i.ordem || '') || a.i.titulo.localeCompare(b.i.titulo)).slice(0, porGrupo).map((x) => x.i),
  })).filter((g) => g.itens.length)
}
