// PDF de Dados do cliente, na mesma ordem da tela: escopo contratado, contrato, empresa e
// contatos, contexto comercial e observações. Paleta e fontes da Verta (docs/design-system.md).
import { t, localeAtual } from '../../i18n'
import { printDocument, markdownToHtml } from '../../lib/printDoc'
import { escapeHtml as esc, fmtCurrency, accelerationMonths } from '../../lib/utils'
import {
  SERVICES_CONFIG, rotuloServico, rotuloOpcaoServico, rotuloNegocio, rotuloSegmento, rotuloMaturidade,
  rotuloModeloContrato, rotuloTipoPlano, rotuloCobranca, rotuloPagamento,
} from '../../lib/constants'
import { escopoDoProjeto } from '../../lib/escopoContratado'

const CSS = `
  body { font-family: Manrope, system-ui, sans-serif; color: #0B0B14; padding: 40px 48px; max-width: 880px; margin: 0 auto; }
  h1, h2, .num { font-family: Sora, Manrope, sans-serif; }
  .topo { display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; padding-bottom: 18px; border-bottom: 2px solid #2A25F0; margin-bottom: 28px; }
  .marca { font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #2A25F0; margin-bottom: 6px; }
  h1 { font-size: 24px; font-weight: 700; }
  .sub { font-size: 13px; color: #3D4254; margin-top: 2px; }
  .data { font-size: 11px; color: #646A7C; white-space: nowrap; }
  section { margin-bottom: 26px; break-inside: avoid; }
  h2 { font-size: 15px; font-weight: 600; margin-bottom: 12px; }
  .grupo { font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #646A7C; margin: 14px 0 6px; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  td { padding: 9px 0; border-bottom: 1px solid #E4E7F0; vertical-align: top; }
  td:first-child { width: 38%; font-weight: 600; padding-right: 16px; }
  .per { color: #646A7C; font-size: 11px; font-weight: 500; }
  .num { font-weight: 700; font-size: 15px; margin-right: 3px; }
  .alerta { color: #8A6310; }
  .grade { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 24px; }
  .rot { font-size: 11px; color: #646A7C; margin-bottom: 2px; }
  .val { font-size: 13px; font-weight: 600; }
  .vazio { font-size: 13px; color: #9AA0B0; }
  .pessoas { margin-top: 14px; padding-top: 12px; border-top: 1px solid #E4E7F0; }
  .pessoa { font-size: 13px; padding: 3px 0; }
  .pessoa span { color: #646A7C; }
  .chip { display: inline-block; font-size: 11.5px; border: 1px solid #E4E7F0; border-radius: 999px; padding: 2px 10px; margin: 0 6px 6px 0; }
  .obs { font-size: 12.5px; line-height: 1.6; color: #3D4254; }
  .obs ul, .obs ol { padding-left: 18px; margin: 6px 0; }
  .obs p { margin: 6px 0; }
  .print-btn { background: #2A25F0; box-shadow: none; }
  .print-btn:hover { background: #1E1AB8; }
`
const FONTES = '<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Sora:wght@600;700&display=swap" rel="stylesheet">'

const semEmoji = (v) => String(v || '').replace(/^[^\p{L}\d]+/u, '')
const campo = (rotulo, valor) => `<div><div class="rot">${esc(rotulo)}</div>${valor ? `<div class="val">${esc(valor)}</div>` : `<div class="vazio">${esc(t('dadosCliente.pdf.naoInformado'))}</div>`}</div>`
const data = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString(localeAtual()) : null)
const simNao = (v) => (v === true ? t('comum.sim') : v === false ? t('comum.nao') : null)

function entregavel(s, contas) {
  if (s.canal) {
    if (!contas) return '—'
    const lista = contas[s.canal]
    return lista.length ? esc(lista.join(' · ')) : `<span class="alerta">${esc(t('dadosCliente.escopo.semConta'))}</span>`
  }
  if (!s.temSub) return '—'
  if (!s.itens.length) return `<span class="alerta">${esc(t('dadosCliente.pdf.semQuantidade'))}</span>`
  return s.itens.map(({ key, valor, texto }) => (texto
    ? `${esc(rotuloOpcaoServico(valor))} ${esc(t(`cliente.dados.entregaveis.${key}`))}`
    : `<span class="num">${esc(valor)}</span>${esc(t(`cliente.dados.entregaveis.${key}`))}`)).join(' &nbsp;·&nbsp; ')
}

// `contas` = contasPorCanal da tela (null = não lidas: a coluna da mídia sai com "—").
export function exportarDadosPDF(project, contas) {
  const p = project
  const grupos = escopoDoProjeto(p, SERVICES_CONFIG)
  const acel = p.contractModel === 'aceleracao'
  const pessoas = [
    ...(p.responsibleName ? [{ name: p.responsibleName, role: [p.responsibleRole, t('cliente.dados.responsavel')].filter(Boolean).join(' · ') }] : []),
    ...(p.otherPeople || []).filter((x) => x?.name),
  ]
  const concorrentes = (p.competitors || []).filter(Boolean)

  const escopo = grupos.length ? grupos.map((g) => `
    <div class="grupo">${esc(t(`dadosCliente.grupo.${g.id}`))}</div>
    <table>${g.servicos.map((s) => `
      <tr><td>${esc(rotuloServico(s.id))}${s.temSub ? `<br><span class="per">${esc(t(`dadosCliente.periodo.${s.periodo}`))}</span>` : ''}</td><td>${entregavel(s, contas)}</td></tr>`).join('')}
    </table>`).join('') : `<p class="vazio">${esc(t('dadosCliente.escopo.vazio'))}</p>`

  const body = `
    <div class="topo">
      <div>
        <div class="marca">Verta · ${esc(t('dadosCliente.pdf.titulo'))}</div>
        <h1>${esc(p.companyName || '')}</h1>
        ${p.segmento ? `<div class="sub">${esc(rotuloSegmento(p.segmento))}</div>` : ''}
      </div>
      <div class="data">${esc(t('pdf.doc.geradoEm', { data: new Date().toLocaleDateString(localeAtual(), { day: '2-digit', month: 'long', year: 'numeric' }) }))}</div>
    </div>

    <section><h2>${esc(t('dadosCliente.escopo.titulo'))}</h2>${escopo}</section>

    <section>
      <h2>${esc(t('dadosCliente.blocos.contrato'))}</h2>
      <div class="grade">
        ${campo(t('cliente.dados.modelo'), semEmoji(rotuloModeloContrato(p.contractModel)))}
        ${campo(acel ? t('cliente.dados.valorContrato') : t('cliente.dados.valorMensal'), p.contractValue ? fmtCurrency(p.contractValue) : null)}
        ${campo(t('cliente.dados.prePos'), rotuloCobranca(p.billingMode))}
        ${campo(t('cliente.dados.programaOuPlanoCampo'), rotuloTipoPlano(p.planType))}
        ${acel ? campo(t('cliente.dados.tipoPagamento'), rotuloPagamento(p.contractPaymentType)) : ''}
        ${acel ? campo(t('cliente.dados.duracao'), t('cliente.dados.meses', { count: accelerationMonths(p) })) : ''}
        ${campo(t('cliente.dados.dataAssinatura'), data(p.contractDate))}
        ${p.clientSince && p.clientSince !== p.contractDate ? campo(t('dadosCliente.clienteDesde'), data(p.clientSince)) : ''}
        ${campo(t('cliente.dados.raioXCliente'), p.raioXFileName ? t('dadosCliente.pdf.anexado') : null)}
        ${campo(t('cliente.dados.slaPassagem'), p.slaFileName ? t('dadosCliente.pdf.anexado') : null)}
      </div>
    </section>

    <section>
      <h2>${esc(t('dadosCliente.blocos.empresa'))}</h2>
      <div class="grade">
        ${campo(t('cliente.dados.tipoNegocio'), rotuloNegocio(p.businessType))}
        ${campo(t('cliente.dados.segmento'), rotuloSegmento(p.segmento))}
        ${campo(t('cliente.dados.cnpj'), p.cnpj)}
      </div>
      ${pessoas.length ? `<div class="pessoas"><div class="rot">${esc(t('dadosCliente.pessoas'))}</div>
        ${pessoas.map((x) => `<div class="pessoa">${esc(x.name)}${x.role ? ` <span>· ${esc(x.role)}</span>` : ''}</div>`).join('')}</div>` : ''}
    </section>

    <section>
      <h2>${esc(t('dadosCliente.blocos.contexto'))}</h2>
      <div class="grade">
        ${campo(t('cliente.dados.timeVendasInterno'), simNao(p.hasSalesTeam))}
        ${campo(t('cliente.dados.maturidadeDigital'), rotuloMaturidade(p.digitalMaturity))}
        ${campo(t('cliente.dados.potencialUpsell'), [simNao(p.upsellPotential), p.upsellPotential ? p.upsellNotes : null].filter(Boolean).join(' · '))}
      </div>
      ${concorrentes.length ? `<div class="pessoas"><div class="rot">${esc(t('dadosCliente.concorrentes'))}</div>${concorrentes.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>` : ''}
    </section>

    ${p.observacoes ? `<section><h2>${esc(t('cliente.dados.observacoes'))}</h2><div class="obs">${markdownToHtml(p.observacoes)}</div></section>` : ''}
  `

  printDocument({ title: `${t('dadosCliente.pdf.titulo')} — ${p.companyName || ''}`, head: FONTES, css: CSS, body })
}
