// PDF do Orçamento por unidade (aba do Planejamento): resumo e planilha do mês, o
// orçamento detalhado de cada unidade e o boleto / Pix por conta. Mesmo padrão dos
// outros documentos (HTML + window.print(), src/lib/printDoc.js); as contas e as
// linhas da planilha são as da tela (src/lib/orcamentoUnidades.js).
import { escapeHtml as esc, fmtCurrency, fmtNum } from './utils'
import { printDocument, todayLong } from './printDoc'
import { LINHAS, boletosDoMes, calcularPlano, rotuloMes } from './orcamentoUnidades'
import { t, localeAtual } from '../i18n'

const T = (k, vars) => esc(t(`orcamentoUnidades.${k}`, vars))
const moeda = (v) => fmtCurrency(v, 2)
const qtd = (v) => fmtNum(Math.round(v))
const pct = (v) => `${Number(v).toLocaleString(localeAtual(), { maximumFractionDigits: 2 })}%`

// Mais unidades do que isto não cabem legíveis na largura do A4 deitado: a
// planilha continua em outra página, com o total do grupo só na última.
const UNIDADES_POR_PAGINA = 7

const FONTES = `
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&display=swap" rel="stylesheet">`

const CSS = `
  @page { size: A4 landscape; margin: 11mm 12mm; }
  body { font-family: 'Manrope', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 10.5px; color: #16161C; max-width: 1040px; margin: 0 auto; padding: 28px 24px; font-variant-numeric: tabular-nums; }
  @media print { body { max-width: none; padding: 0; } .pagina { break-before: page; } }
  @media screen { .pagina { margin-top: 48px; } }
  .topo { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; padding-bottom: 10px; border-bottom: 1px solid #16161C; }
  .topo h1 { font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
  .topo p { margin-top: 2px; font-size: 11px; color: #5B5B66; }
  .topo .dir { text-align: right; font-size: 9.5px; color: #5B5B66; line-height: 1.5; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); margin: 12px 0 14px; }
  .kpis > div { padding-left: 14px; border-left: 1px solid #DDDEE4; }
  .kpis > div:first-child { padding-left: 0; border-left: 0; }
  .kpis span { display: block; font-size: 9.5px; color: #5B5B66; }
  .kpis b { display: block; font-size: 16px; font-weight: 700; margin: 1px 0; }
  .kpis > div:first-child b { color: #2A25F0; }
  h2 { font-size: 13px; font-weight: 700; margin-bottom: 6px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 3.4px 7px; text-align: right; border-bottom: 1px solid #ECEDF1; font-weight: 400; white-space: nowrap; }
  th:first-child, td:first-child { text-align: left; padding-left: 0; }
  thead th { font-size: 9.5px; font-weight: 700; border-bottom: 1px solid #A9AAB5; vertical-align: bottom; white-space: normal; }
  td.texto, th.texto { text-align: left; white-space: normal; }
  tr { break-inside: avoid; }
  tr.forte th, tr.forte td { font-weight: 700; }
  tr.fim td { font-weight: 800; border-top: 1px solid #16161C; border-bottom: 1px solid #16161C; }
  .planilha { table-layout: fixed; }
  .planilha th:first-child { width: 118px; }
  .planilha .sub th { padding-left: 12px; color: #5B5B66; }
  .planilha .secao th, .planilha .secao td { font-weight: 700; background: #F6F7F9; }
  .planilha .secao th:first-child, .planilha .total th:first-child { padding-left: 6px; }
  .planilha .rodape th { padding-left: 6px; }
  .planilha .total th, .planilha .total td { font-weight: 800; border-top: 1px solid #16161C; border-bottom: 1px solid #16161C; }
  .planilha .total .grupo { color: #2A25F0; }
  .planilha .grupo { font-weight: 700; border-left: 1px solid #DDDEE4; }
  .planilha .conta { font-size: 8.5px; white-space: normal; line-height: 1.25; }
  .planilha small { color: #5B5B66; font-size: 9px; margin-right: 4px; }
  .nota { margin-top: 7px; font-size: 9px; color: #5B5B66; }
  .contas { margin-top: 30px; break-inside: avoid; }
  .contas tbody td:nth-child(-n+2) { white-space: nowrap; }
  .unidade { break-inside: avoid; padding-top: 12px; margin-top: 22px; border-top: 1px solid #16161C; }
  .unidade.primeira { margin-top: 0; }
  .unidade-topo { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 8px; }
  .unidade-topo h3 { font-size: 17px; font-weight: 700; }
  .unidade-topo p { font-size: 9.5px; color: #5B5B66; }
  .unidade-topo .dir { text-align: right; }
  .unidade-topo .dir b { font-size: 17px; font-weight: 700; color: #2A25F0; }
  .unidade table { table-layout: fixed; margin-top: 6px; }
  .unidade th:first-child, .unidade td:first-child { width: 22%; }
`

const cabecalho = ({ cliente, mesRotulo, situacao }) => `
  <div class="topo">
    <div>
      <h1>${T('titulo')}</h1>
      <p>${esc([cliente, mesRotulo].filter(Boolean).join(' · '))}</p>
    </div>
    <div class="dir">${esc(t('pdf.doc.geradoEm', { data: todayLong() }))}<br>${esc(situacao)}</div>
  </div>`

const kpi = (rotulo, valor, sub) => `<div><span>${rotulo}</span><b>${esc(valor)}</b><span>${sub}</span></div>`

const resumo = (grupo, boletos) => `
  <div class="kpis">
    ${kpi(T('resumo.total'), moeda(grupo.total), T('resumo.totalSub'))}
    ${kpi(T('resumo.trafego'), moeda(grupo.trafegoMensal), T('resumo.porSemana', { valor: moeda(grupo.trafegoSemanal) }))}
    ${kpi(T('resumo.boletos'), moeda(boletos.total), T('resumo.contas', { count: boletos.linhas.length }))}
    ${kpi(T('resumo.leads'), qtd(grupo.leads), T('resumo.leadsSub', { meta: qtd(grupo.meta.leads), google: qtd(grupo.google.leads) }))}
  </div>`

// ─── Planilha ────────────────────────────────────────────────────────────────

function celula(linha, u, c) {
  if (linha.texto) return `<td class="conta">${esc(u[linha.texto])}</td>`
  const valor = linha.calc ? linha.calc(c) : u[linha.campo]
  const texto = esc(linha.formato === 'qtd' ? qtd(valor) : moeda(valor))
  const aliquota = linha.pct ? `<small>${esc(pct(u[linha.pct]))}</small>` : ''
  const auto = linha.auto && u[linha.auto] == null ? ' *' : ''
  return `<td>${aliquota}${texto}${auto}</td>`
}

function planilha({ plano, unidades, grupo }, nomes) {
  const partes = []
  for (let i = 0; i < unidades.length; i += UNIDADES_POR_PAGINA) partes.push(i)
  const temAuto = plano.unidades.some((u) => u.disparoQtd == null || u.atendimentoQtd == null)

  return partes.map((inicio, n) => {
    const indices = unidades.map((_, i) => i).slice(inicio, inicio + UNIDADES_POR_PAGINA)
    const ultima = n === partes.length - 1
    const titulo = partes.length > 1 ? T('pdf.planilhaParte', { n: n + 1, total: partes.length }) : T('pdf.planilha')
    const linhas = LINHAS.map((l) => {
      const doGrupo = l.grupo ? esc(l.formato === 'qtd' ? qtd(l.grupo(grupo)) : moeda(l.grupo(grupo))) : ''
      return `<tr class="${l.tipo}"><th scope="row">${T(`linha.${l.k}`)}</th>${
        indices.map((i) => celula(l, plano.unidades[i], unidades[i])).join('')
      }${ultima ? `<td class="grupo">${doGrupo}</td>` : ''}</tr>`
    }).join('')
    return `
  <section class="${n ? 'pagina' : ''}">
    <h2>${titulo}</h2>
    <table class="planilha">
      <thead><tr><th></th>${indices.map((i) => `<th>${esc(nomes[i])}</th>`).join('')}${ultima ? `<th class="grupo">${T('tabela.grupo')}</th>` : ''}</tr></thead>
      <tbody>${linhas}</tbody>
    </table>
    ${temAuto ? `<p class="nota">${T('pdf.auto')}</p>` : ''}
  </section>`
  }).join('')
}

// ─── Boleto / Pix por conta ──────────────────────────────────────────────────

function contas(boletos, plano, nomePorId) {
  if (!boletos.linhas.length) return ''
  const linhas = boletos.linhas.map((l) => `
      <tr>
        <td class="texto">${T(`linha.${l.canal}`)}</td>
        <td class="texto">${l.conta ? esc(l.conta) : T('boletos.semConta')}</td>
        <td class="texto">${l.unidades.map((u) => esc(`${nomePorId.get(u.id)} (${moeda(u.valor)})`)).join(', ')}</td>
        <td>${esc(moeda(l.plataforma))}</td><td>${esc(moeda(l.imposto))}</td><td><b>${esc(moeda(l.valor))}</b></td>
      </tr>`).join('')
  const soma = (k) => esc(moeda(boletos.linhas.reduce((s, l) => s + l[k], 0)))
  return `
  <section class="contas">
    <h2>${T('pdf.contas')}</h2>
    <table>
      <thead><tr>
        <th>${T('pdf.canal')}</th><th class="texto">${T('pdf.colConta')}</th><th class="texto">${T('pdf.colUnidades')}</th>
        <th>${T('pdf.colCredito')}</th><th>${T('linha.imposto')}</th><th>${T('pdf.colValor')}</th>
      </tr></thead>
      <tbody>${linhas}
      <tr class="forte"><td class="texto" colspan="3">${T('boletos.total')}</td><td>${soma('plataforma')}</td><td>${soma('imposto')}</td><td>${esc(moeda(boletos.total))}</td></tr></tbody>
    </table>
    ${boletos.fora.total > 0 ? `<p class="nota">${T('boletos.fora', {
    valor: moeda(boletos.fora.total), disparo: moeda(boletos.fora.disparo), whats: moeda(boletos.fora.custoWhats), token: moeda(boletos.fora.tokenIa),
  })}</p>` : ''}
    <p class="nota">${T('parametros.custoWhatsapp')}: ${esc(moeda(plano.custoWhatsapp))} ${T('parametros.porAtendimento')} · ${T('parametros.custoToken')}: ${esc(moeda(plano.custoToken))} ${T('parametros.porAtendimento')}</p>
  </section>`
}

// ─── Detalhe de cada unidade (duas por página) ───────────────────────────────

function detalheUnidade({ u, c, nome, plano, totalGrupo, primeira }) {
  const canal = (k, conta) => `
        <tr><td>${T(`linha.${k}`)}</td><td class="texto">${esc(conta)}</td><td>${esc(moeda(c[k].total))}</td><td>${esc(moeda(c[k].imposto))} (${esc(pct(c[k].impostoPct))})</td><td>${esc(moeda(c[k].plataforma))}</td><td>${esc(moeda(c[k].cpl))}</td><td>${esc(qtd(c[k].leads))}</td></tr>`
  const item = (rotulo, quantidade, unitario, valor) => `
        <tr><td>${T(rotulo)}</td><td>${esc(qtd(quantidade))}</td><td>${esc(moeda(unitario))}</td><td>${esc(moeda(valor))}</td></tr>`
  const participacao = totalGrupo > 0 ? T('pdf.participacao', { pct: pct(Math.round((c.total / totalGrupo) * 1000) / 10) }) : ''
  return `
    <article class="unidade${primeira ? ' primeira' : ''}">
      <div class="unidade-topo">
        <div>
          <h3>${esc(nome)}</h3>
          <p>${T('linha.trafegoMensal')}: ${esc(moeda(c.trafegoMensal))} · ${T('linha.trafegoSemanal')}: ${esc(moeda(c.trafegoSemanal))} · ${T('resumo.leads')}: ${esc(qtd(c.leads))}</p>
        </div>
        <div class="dir"><b>${esc(moeda(c.total))}</b><p>${participacao}</p></div>
      </div>
      <table>
        <thead><tr><th>${T('pdf.canal')}</th><th class="texto">${T('pdf.colConta')}</th><th>${T('pdf.valor')}</th><th>${T('linha.imposto')}</th><th>${T('linha.plataforma')}</th><th>${T('linha.cpl')}</th><th>${T('linha.leads')}</th></tr></thead>
        <tbody>${canal('meta', plano.contaMeta)}${canal('google', u.contaGoogle)}
        <tr class="forte"><td>${T('pdf.midia')}</td><td></td><td>${esc(moeda(c.trafegoMensal))}</td><td>${esc(moeda(c.meta.imposto + c.google.imposto))}</td><td>${esc(moeda(c.meta.plataforma + c.google.plataforma))}</td><td></td><td>${esc(qtd(c.leads))}</td></tr></tbody>
      </table>
      <table>
        <thead><tr><th>${T('pdf.whatsappIa')}</th><th>${T('pdf.qtd')}</th><th>${T('pdf.unitario')}</th><th>${T('pdf.valor')}</th></tr></thead>
        <tbody>${item('linha.disparo', c.disparoQtd, c.disparoUnit, c.disparo)}${item('linha.custoWhats', c.atendimentoQtd, plano.custoWhatsapp, c.custoWhats)}${item('linha.tokenIa', c.atendimentoQtd, plano.custoToken, c.tokenIa)}
        <tr class="forte"><td>${T('pdf.totalWhatsappIa')}</td><td></td><td></td><td>${esc(moeda(c.disparo + c.atendimentos))}</td></tr>
        <tr class="fim"><td>${T('linha.total')}</td><td></td><td></td><td>${esc(moeda(c.total))}</td></tr></tbody>
      </table>
    </article>`
}

function detalhes({ plano, unidades, grupo }, nomes) {
  const paginas = []
  for (let i = 0; i < unidades.length; i += 2) {
    const par = [i, i + 1].filter((j) => j < unidades.length)
    paginas.push(`
  <section class="pagina">
    <h2>${T('pdf.detalhe')}</h2>${par.map((j) => detalheUnidade({
    u: plano.unidades[j], c: unidades[j], nome: nomes[j], plano, totalGrupo: grupo.total, primeira: j === i,
  })).join('')}
  </section>`)
  }
  return paginas.join('')
}

// ─── Exportar ────────────────────────────────────────────────────────────────

function textoSituacao(salvo, herdadoDe) {
  if (!salvo) {
    return herdadoDe
      ? t('orcamentoUnidades.pdf.copiaDe', { mes: rotuloMes(herdadoDe, localeAtual()) })
      : t('orcamentoUnidades.pdf.naoSalvo')
  }
  const data = new Date(salvo.em).toLocaleString(localeAtual(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return salvo.nome ? t('orcamentoUnidades.pdf.salvoPor', { nome: salvo.nome, data }) : t('orcamentoUnidades.pdf.salvoEm', { data })
}

export function exportarOrcamentoUnidadesPDF({ cliente = '', mes, dados, salvo = null, herdadoDe = null }) {
  const calculo = calcularPlano(dados)
  const boletos = boletosDoMes(calculo.plano)
  const mesRotulo = rotuloMes(mes, localeAtual())
  const nomes = calculo.plano.unidades.map((u, i) => u.nome || t('orcamentoUnidades.tabela.semNome', { n: i + 1 }))
  const nomePorId = new Map(calculo.plano.unidades.map((u, i) => [u.id, nomes[i]]))

  return printDocument({
    title: t('orcamentoUnidades.pdf.arquivo', { cliente, mes: mesRotulo }),
    head: FONTES,
    css: CSS,
    width: 1180,
    imprimir: true,
    body: cabecalho({ cliente, mesRotulo, situacao: textoSituacao(salvo, herdadoDe) })
      + resumo(calculo.grupo, boletos)
      + planilha(calculo, nomes)
      + detalhes(calculo, nomes)
      + contas(boletos, calculo.plano, nomePorId),
  })
}
