// Resultados no portal: as mesmas telas do backoffice (B2BView / B2CView), só de leitura. Era uma
// tela própria, mais simples (totais e tabela semanal); o cliente passa a ver o funil do mês, a
// evolução, a visão anual e por loja (B2C) e, quando a chave também tem os módulos que trazem os
// dados, o plano da Calculadora de ROI (`roi`) e o Meta × Google (`dash`, ver Portal.jsx).
import B2BView from '../Resultados/B2BResultados'
import B2CView from '../Resultados/B2CResultados'
import { Empty } from './PortalUI'
import { useI18n } from '../../i18n'

// A linha de roi_calculators vem como está no banco; o plano (computeRoiPlan) lê em camelCase.
const planoDoRoi = (c) => c && ({
  mediaOrcamento: c.media_orcamento, custoMarketing: c.custo_marketing, ticketMedio: c.ticket_medio,
  qtdCompras: c.qtd_compras, margemBruta: c.margem_bruta, roiDesejado: c.roi_desejado,
  taxaLead2MQL: c.taxa_lead_mql, taxaMQL2SQL: c.taxa_mql_sql, taxaSQL2Venda: c.taxa_sql_venda,
})

export default function PortalResultados({ data, modules, dash, project, projectId }) {
  const { t } = useI18n()
  if (!data?.modelo) return <Empty text={t('portal.resultados.vazio')} />
  const View = data.modelo === 'b2b' ? B2BView : B2CView
  return <View readOnly resultados={data} roiCalc={planoDoRoi(modules?.roi?.calc)} dash={dash} projectId={projectId} companyName={project?.company_name} />
}
