// Busca geral (paleta Ctrl+K): regras puras, sem rede. Self-check: node scripts/busca_geral.check.mjs
// O índice é montado no navegador com o que a pessoa já enxerga (projetos do AppContext, menu,
// time e contas do Dashboard); a busca só navega para telas que já existem.
import { semAcento } from './buscaRelacao.js'

export const GRUPOS = ['cliente', 'secao', 'pasta', 'lista', 'conta', 'pessoa', 'pagina']
const CANAIS = { meta: 'Meta', google: 'Google' }

/**
 * projetos: os do AppContext (já filtrados pelo squad). secoes: [{ slug, titulo, busca }].
 * paginas: [{ titulo, busca, to }]. pessoas: perfis do time. contas: dash_accounts_public
 * ({ channel, account }). vinculos: dashboard_accounts_public. admin: vê conta de qualquer cliente.
 * pastas / listas: tarefas_pastas e tarefas_listas não arquivadas (a RLS já tirou o que a pessoa não vê).
 */
export function montarIndice({ projetos = [], secoes = [], paginas = [], pessoas = [], contas = [], vinculos = [], pastas = [], listas = [], admin = false }) {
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

/** Todas as palavras, em qualquer ordem, sem acento. Devolve [{ tipo, itens }] na ordem de GRUPOS. */
export function buscar(indice, q, porGrupo = 5) {
  const palavras = semAcento(q).split(/\s+/).filter(Boolean)
  if (!palavras.length) return []
  const tem = (s) => palavras.every((p) => s.includes(p))
  // título que começa pelo que foi digitado, depois palavra que começa, depois o resto; churn no fim
  const nota = (i) => {
    const t = semAcento(i.titulo)
    return (i.fim ? 10 : 0) + (t.startsWith(palavras[0]) ? 0 : t.split(/\s+/).some((w) => w.startsWith(palavras[0])) ? 1 : 2)
  }
  const achados = indice.filter((i) => tem(i.texto) && !(i.partes || []).some(tem)).map((i) => ({ i, n: nota(i) }))
  return GRUPOS.map((tipo) => ({
    tipo,
    itens: achados.filter((x) => x.i.tipo === tipo).sort((a, b) => a.n - b.n || a.i.titulo.localeCompare(b.i.titulo)).slice(0, porGrupo).map((x) => x.i),
  })).filter((g) => g.itens.length)
}
