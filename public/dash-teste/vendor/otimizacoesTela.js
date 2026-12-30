// GERADO por scripts/sync-playbook-vendor.mjs a partir de src/lib/otimizacoesTela.js.
// NÃO EDITE AQUI: a alteração se perde na próxima geração. Edite o original.
// Regras puras das telas de otimizações (Central, página do cliente e, pela cópia em public/dash-teste/vendor,
// o painel do Dashboard de Tráfego): em que aba cada sugestão ou decisão cai e qual é o
// número principal dela. Self-check: node scripts/otimizacoes_tela.check.mjs
import { TEXTOS } from './playbookTextos.js'
import { modoDoAgente, regraDaChave } from './otimizacoesAgente.js'
import { faltaGravar, trocaEmAndamento } from './topoSubstituto.js'

const PRIORIDADE = { urgente: 0, alta: 1, media: 2 }
const DIAS_FEITO = 7
// Pedidos do time no Dashboard de Tráfego: não saem do motor, então nunca "vencem".
const REGRAS_DO_TIME = ['google:negativar_termo', 'meta:ad_pausar']

/** Sugestão no formato do motor a partir da linha gravada em projeto_sugestoes. */
export function sugestaoDaDecisao(d) {
  const p = d.payload || {}
  return {
    ...p, projectId: d.project_id, chave: d.chave, titulo: d.titulo || p.titulo || d.chave, acao: d.acao || p.acao,
    canal: d.canal || p.canal, conta: d.conta || p.conta, prioridade: p.prioridade || 'alta',
    caminho: p.caminho || { campanha: d.campanha, conjunto: d.conjunto, anuncio: d.anuncio, adId: d.ad_id },
  }
}

const idDe = (projectId, chave) => `${projectId}|${chave}`
function item(grupo, s, d = null) {
  const c = s.caminho || {}
  return {
    id: idDe(s.projectId, s.chave), grupo, s, d, projectId: s.projectId, canal: s.canal,
    regra: regraDaChave(s.chave), alvo: c.anuncio || c.conjunto || c.campanha || s.conta || '',
  }
}
const porPrioridade = (a, b) => (PRIORIDADE[a.s.prioridade] ?? 9) - (PRIORIDADE[b.s.prioridade] ?? 9)

/**
 * Separa tudo por quem precisa agir.
 * `vigentes` = Map "project_id|chave" → sugestão que o motor dá hoje e `analisados` = projetos com
 * dado no dash. Sem eles (dash carregando ou com erro) nada é tratado como vencido.
 * grupo: critica | sugestao | semTarefa | gravar | erro | proxima | fila | feito; `vencida` é à parte.
 */
export function separarItens({ pendentes = [], criticas = [], historico = [], vigentes = null, analisados = null, agora = Date.now() }) {
  const venceu = (d) => !!vigentes && !!analisados?.has(d.project_id)
    && !REGRAS_DO_TIME.includes(regraDaChave(d.chave)) && !vigentes.has(idDe(d.project_id, d.chave))
  // Pedido que espera há dias é decidido com os números de hoje, não com os de quando foi criado.
  const critica = (d) => ({ ...item('critica', vigentes?.get(idDe(d.project_id, d.chave)) || sugestaoDaDecisao(d), d), vencida: venceu(d) })
  const deDecisao = (grupo) => (d) => ({ ...item(grupo, sugestaoDaDecisao(d), d), vencida: venceu(d) })

  const modo = (m) => pendentes.filter((s) => modoDoAgente(s) === m)
  const aceitas = historico.filter((d) => d.status === 'aceita')
  const erros = aceitas.filter((d) => ['erro', 'bloqueada'].includes(d.execucao_status)).map(deDecisao('erro'))
  const aprovar = [...criticas.map(critica), ...modo('critica').map((s) => item('sugestao', s))]
  return {
    aprovar: aprovar.filter((i) => !i.vencida).sort(porPrioridade),
    aprovarVencidas: aprovar.filter((i) => i.vencida),
    fazer: [
      ...aceitas.filter((d) => d.execucao_status === 'manual' && !d.tarefa_id && !d.clickup_task_url && d.execucao_log?.erro_tarefa)
        .map((d) => item('semTarefa', sugestaoDaDecisao(d), d)),
      // Vídeo de topo pausado sem Reel que sirva: o pedido vira gravação, com o texto que o agente deixou.
      ...aceitas.filter(faltaGravar).map((d) => {
        const { titulo, acao, motivo } = d.execucao_log.gravar
        return item('gravar', { ...sugestaoDaDecisao(d), titulo, acao, contexto: motivo, descricao: `${acao}\n\n${motivo}`, passos: [], tipo: 'Subir Criativo', gravacao: true }, d)
      }),
      ...modo('manual').map((s) => item('sugestao', s)),
    ].sort(porPrioridade),
    erros: erros.filter((i) => !i.vencida),
    errosVencidos: erros.filter((i) => i.vencida),
    agente: [
      ...aceitas.filter((d) => d.execucao_status === 'pendente').map(deDecisao('fila')),
      ...modo('auto').sort((a, b) => PRIORIDADE[a.prioridade] - PRIORIDADE[b.prioridade]).map((s) => item('proxima', s)),
      ...aceitas.filter((d) => d.execucao_status === 'executada' && agora - Date.parse(d.executada_em) < DIAS_FEITO * 864e5)
        .sort((a, b) => (a.executada_em < b.executada_em ? 1 : -1))
        // já feito nunca é "pedido antigo": a regra para de disparar justamente porque o agente executou
        .map((d) => item('feito', sugestaoDaDecisao(d), d)),
    ],
  }
}

export function agrupar(itens, chave, titulo, porCliente) {
  const m = new Map()
  for (const i of itens) {
    const k = chave(i)
    if (!m.has(k)) m.set(k, { id: k, titulo: titulo(i), itens: [], porCliente })
    m.get(k).itens.push(i)
  }
  return [...m.values()]
}

/** Cliente com item mais urgente primeiro e, no empate, ordem alfabética: a lista não se reorganiza a cada decisão. */
export const agruparPorCliente = (itens, nome) => agrupar(itens, (i) => i.projectId, nome, true)
  .sort((a, b) => porPrioridade(a.itens[0], b.itens[0]) || a.titulo.localeCompare(b.titulo))

/**
 * O que dá para decidir num item: { sim?, nao?, dica } ou null. `chave` e `dica` são textos de
 * otimizacoes.botoes / otimizacoes.dicas; `op` é a operação que cada tela executa.
 */
export function acoesDoItem({ grupo, s, d }) {
  const aprovar = { chave: 'aprovar', op: grupo === 'critica' ? 'aprovar' : 'aceitar' }
  const nao = (chave, op) => ({ chave, op, pedeMotivo: true })
  const reabrir = { chave: 'reabrir', op: 'reabrir' }
  if (trocaEmAndamento(d)) return { dica: 'trocando' }
  if (grupo === 'critica' && d?.payload?.substitutos) return { sim: { ...aprovar, chave: 'aprovarTroca', umaPorVez: true }, nao: nao('reprovar', 'reprovar'), dica: 'aprovarTroca' }
  if (grupo === 'critica') return { sim: aprovar, nao: nao('reprovar', 'reprovar'), dica: 'aprovar' }
  if (grupo === 'sugestao' && modoDoAgente(s) === 'critica') return { sim: aprovar, nao: nao('reprovar', 'recusar'), dica: 'aprovar' }
  if (grupo === 'sugestao') return { sim: { chave: 'criarTarefa', op: 'novaTarefa' }, nao: nao('dispensar', 'recusar'), dica: 'criarTarefa' }
  if (grupo === 'proxima') return { sim: { chave: 'executarJa', op: 'aceitar' }, nao: nao('naoExecutar', 'recusar'), dica: 'proxima' }
  if (grupo === 'fila') return { nao: nao('naoExecutar', 'reprovar'), dica: 'fila' }
  if (grupo === 'gravar') return { sim: { chave: 'criarTarefa', op: 'criarTarefa' }, nao: { chave: 'dispensar', op: 'dispensarGravacao' }, dica: 'criarTarefa' }
  if (grupo === 'erro' || grupo === 'semTarefa') return { sim: { chave: 'criarTarefa', op: 'criarTarefa' }, nao: reabrir, dica: 'reabrir' }
  if (grupo === 'historico') return { nao: reabrir, dica: 'reabrir' }
  return null
}

/**
 * Decisões possíveis para várias linhas de uma vez, uma por texto de botão: [{ chave, sim, pedeMotivo, itens: [{ item, op }] }],
 * as afirmativas primeiro. Seleção misturada dá mais de um botão, cada um só com as linhas em que ele existe.
 * `umaPorVez` fica de fora: aprovar a troca de vídeo pede olhar e escolher o Reel daquele cliente.
 */
export function acoesEmMassa(itens) {
  const m = new Map()
  for (const item of itens) {
    const a = acoesDoItem(item)
    for (const b of [a?.sim, a?.nao]) {
      if (!b || b.umaPorVez) continue
      if (!m.has(b.chave)) m.set(b.chave, { chave: b.chave, sim: b === a.sim, pedeMotivo: false, itens: [] })
      const acao = m.get(b.chave)
      acao.pedeMotivo ||= !!b.pedeMotivo
      acao.itens.push({ item, op: b.op })
    }
  }
  return [...m.values()].sort((a, b) => b.sim - a.sim)
}

/** A linha ganha caixa de seleção? Troca em andamento, por exemplo, não tem o que decidir. */
export const temDecisaoEmMassa = (item) => acoesEmMassa([item]).length > 0

/** Primeira aba com algo esperando alguém. */
export const abaInicialDe = (sep) => (sep.aprovar.length ? 'aprovar' : sep.fazer.length ? 'fazer' : sep.erros.length ? 'agente' : 'aprovar')

// ── Número principal ─────────────────────────────────────────────────────────
// As evidências já vêm formatadas em texto, no idioma em que foram geradas (o payload do agente
// é sempre em português), por isso os rótulos são procurados nos dois idiomas.
const LINGUAS = Object.values(TEXTOS)
const METRICAS = ['lead', 'mql', 'compra']
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const rotulos = (f) => new Set(LINGUAS.flatMap((T) => f(T)))
const CUSTO = rotulos((T) => [T.ev.cpl, ...METRICAS.map((m) => cap(T.metrica[m]))])
const META = rotulos((T) => [T.ev.metaCpl, ...METRICAS.map((m) => T.metricaMeta[m])])
const MEDIA = rotulos((T) => METRICAS.map((m) => T.regua.mediaLabel(T.metrica[m])))
const PROPRIA = Object.fromEntries(['conjunto', 'campanha'].map((onde) => [onde, rotulos((T) => METRICAS.map((m) => T.regua.propriaLabel(T.metrica[m], onde)))]))
const CUSTO_7D = rotulos((T) => METRICAS.map((m) => T.regras.escalar.ev.sete(T.metrica[m])))
const GANCHO = rotulos((T) => [T.regras.topoGancho.ev.gancho])
const CTR_LINK = rotulos((T) => [T.ev.ctrLink])
const GASTO = rotulos((T) => [T.ev.gasto])
const JANELA = rotulos((T) => [T.ev.janela, T.historico.naoRodouLabel])

/** "R$ 1.234,56", "R$ 1,234.56", "8,2%", "8.295" → número; texto sem número → null. */
export function lerNumero(texto) {
  const m = String(texto ?? '').match(/\d[\d.,]*/)
  if (!m) return null
  const t = m[0].replace(/[.,]$/, '')
  const sep = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'))
  if (sep < 0) return Number(t)
  const decimal = t.length - sep - 1 !== 3 // o motor usa no máximo 2 casas; 3 dígitos = milhar
  const so = (x) => x.replace(/[.,]/g, '')
  return decimal ? Number(`${so(t.slice(0, sep))}.${t.slice(sep + 1)}`) : Number(so(t))
}

/**
 * { label, texto, valor, ref, refTexto, refTipo, bom, usados } ou null.
 * refTipo: meta | media | conjunto | campanha | anterior | minimo | maximo. refTexto vazio = limite fixo da regra
 * (a tela formata). bom: true | false | null (sem juízo). usados = rótulos já mostrados.
 */
export function metricaPrincipal(s) {
  const regra = regraDaChave(s?.chave)
  const ev = (s?.evidencias || []).filter((e) => !JANELA.has(e.label) && lerNumero(e.valor) != null)
  const acha = (set) => ev.find((e) => set.has(e.label))
  const monta = (e, { ref = null, refTexto = null, refTipo = null, menorMelhor = true, bom = null, outros = [] } = {}) => {
    const valor = lerNumero(e.valor)
    return {
      label: e.label, texto: e.valor, valor, ref, refTexto, refTipo,
      bom: ref != null ? (menorMelhor ? valor <= ref : valor >= ref) : bom, usados: [e.label, ...outros],
    }
  }
  const limite = (e, ref, refTipo) => monta(e, { ref, refTipo, menorMelhor: refTipo === 'maximo' })
  if (!ev.length) return null

  if (regra === 'meta:escalar') {
    // A meta só aparece no título: "... (CPL R$ 10,00, meta R$ 25,00)"
    const e = acha(CUSTO_7D) || ev[0]
    const refTexto = (s.titulo || '').match(/(R\$\s?[\d.,]*\d)\)$/)?.[1] || null
    return monta(e, refTexto ? { ref: lerNumero(refTexto), refTexto, refTipo: 'meta' } : { bom: true })
  }
  if (regra === 'meta:cpl_piorou' && ev[1]) {
    return monta(ev[0], { ref: lerNumero(ev[1].valor), refTexto: ev[1].valor, refTipo: 'anterior', outros: [ev[1].label] })
  }
  if (regra === 'meta:poucos_criativos') return limite(ev[0], 3, 'minimo')
  if (regra === 'meta:saturacao') return limite(ev[0], 3.5, 'maximo')
  if (regra === 'google:conv_rate') return limite(ev[0], 5, 'minimo')
  if (regra === 'google:ctr_baixo') return limite(ev[0], 2, 'minimo')
  if (regra === 'google:perda_orcamento') return monta(ev[0])
  if (/:trocar_verba$/.test(regra || '')) return monta(acha(CUSTO_7D) || acha(CUSTO) || ev[0], { bom: true }) // o custo de quem recebe
  if (regra === 'meta:sem_entrega') return monta(ev[ev.length - 1], { bom: false })

  // Troca de criativo e desligar conjunto herdam a evidência da regra do anúncio: decide pelo que veio.
  const gancho = acha(GANCHO)
  if (gancho) return limite(gancho, 30, 'minimo')
  const custo = acha(CUSTO)
  if (custo) {
    // Mesma régua do motor: no Meta (reguaDeCusto), a média do conjunto ou da campanha só vem quando é ela o
    // corte, e a da conta vale só sem meta; no Google (reguaDoGoogle), também com a meta fora da realidade.
    for (const [refTipo, set] of Object.entries(PROPRIA)) {
      const e = acha(set)
      if (e) return monta(custo, { ref: lerNumero(e.valor), refTexto: e.valor, refTipo, outros: [e.label] })
    }
    const meta = acha(META), media = acha(MEDIA)
    const r = media && (!meta || (/^google:/.test(regra || '') && lerNumero(media.valor) >= lerNumero(meta.valor) * 1.5)) ? media : meta
    return monta(custo, r ? { ref: lerNumero(r.valor), refTexto: r.valor, refTipo: r === media ? 'media' : 'meta', outros: [r.label] } : {})
  }
  if (CTR_LINK.has(ev[0].label)) return limite(ev[0], 0.5, 'minimo')
  return monta(ev[0], { bom: GASTO.has(ev[0].label) ? false : null })
}

/** Chave em otimizacoes.errosExecucao para o erro cru do agente; null = mostrar como veio. */
export function tipoDoErro(erro) {
  const e = String(erro || '')
  if (/timeout|aborted/i.test(e)) return 'tempo'
  if (/status da conta/i.test(e)) return 'conta'
  if (/google_ads_cli|googleads/i.test(e)) return 'google'
  if (/não consegui ler/i.test(e)) return 'leitura'
  return null
}

/** Só http(s) vira link: estas URLs vêm do banco, e um "javascript:" gravado ali rodaria no clique. */
export const linkSeguro = (url) => (/^https?:\/\//i.test(url || '') ? url : null)

/** Link da tarefa de uma decisão: a do VertaTask (tarefa_id, desde 21/12/2026) ou, nas antigas, a do ClickUp. */
export const linkDaTarefa = (d) => (d?.tarefa_id ? `${globalThis.location?.origin || ''}/tarefas?tarefa=${d.tarefa_id}` : linkSeguro(d?.clickup_task_url))
