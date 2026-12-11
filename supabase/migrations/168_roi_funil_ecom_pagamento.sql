-- Funil de e-commerce sem carrinho (pedido do Matheus em 10/12/2026, Bio Cosméticos).
--
-- O "Adições ao carrinho" do Meta conta cada item adicionado (o lojista põe vários produtos de
-- uma vez), então Clique → Carrinho passava de 300% e não servia de taxa. O funil de e-commerce
-- da Calculadora de ROI passa a ser Clique → Checkout iniciado → Pagamento (AddPaymentInfo) → Compra.
--
-- Colunas novas em roi_calculators: taxa_clique_checkout, taxa_checkout_pagamento,
-- taxa_pagamento_compra. As do funil antigo (taxa_clique_carrinho etc.) ficam na tabela e na
-- view só para não quebrar quem ainda lê (viewer em cache); o código novo não usa mais.
--
-- cpl_targets_public ganha no fim (create or replace só aceita coluna nova no fim):
--   pagamento_target  mídia ÷ pagamentos necessários
--   checkout2_target  mídia ÷ checkouts necessários (funil novo)
--   cpc2_target       mídia ÷ cliques necessários (funil novo)
--   taxa_clique_checkout, taxa_checkout_pagamento, taxa_pagamento_compra
-- cpa_target segue igual (mídia ÷ compras). A conta é a de `calcularResultadoRoi`
-- (src/lib/orcamentoSync.js): mudou uma, mude a outra.

alter table public.roi_calculators
  add column if not exists taxa_clique_checkout numeric,
  add column if not exists taxa_checkout_pagamento numeric,
  add column if not exists taxa_pagamento_compra numeric;

create or replace view public.cpl_targets_public as
 SELECT DISTINCT ON (p.id) p.id AS project_id,
    p.company_name,
        CASE
            WHEN ok.v AND NOT ok.ecom THEN r.media_orcamento / NULLIF(f.leads, 0::numeric)
            ELSE NULL::numeric
        END AS cpl_target,
        CASE
            WHEN ok.v OR ok.ecom_ok THEN r.media_orcamento / NULLIF(f.vendas, 0::numeric)
            ELSE NULL::numeric
        END AS cac_target,
        CASE
            WHEN ok.v AND NOT ok.ecom THEN r.media_orcamento / NULLIF(f.mqls, 0::numeric)
            ELSE NULL::numeric
        END AS mql_target,
    p.metrica_formulario,
    COALESCE(r.funil, 'leads') AS funil,
        CASE WHEN ok.ecom_ok THEN r.media_orcamento / NULLIF(f.vendas, 0::numeric) ELSE NULL::numeric END AS cpa_target,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas THEN r.media_orcamento / NULLIF(e.cliques, 0::numeric) ELSE NULL::numeric END AS cpc_target,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas THEN r.media_orcamento / NULLIF(e.carrinhos, 0::numeric) ELSE NULL::numeric END AS carrinho_target,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas THEN r.media_orcamento / NULLIF(e.checkouts, 0::numeric) ELSE NULL::numeric END AS checkout_target,
    CASE WHEN ok.ecom THEN r.taxa_clique_carrinho END AS taxa_clique_carrinho,
    CASE WHEN ok.ecom THEN r.taxa_carrinho_checkout END AS taxa_carrinho_checkout,
    CASE WHEN ok.ecom THEN r.taxa_checkout_compra END AS taxa_checkout_compra,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas2 THEN r.media_orcamento / NULLIF(e2.pagamentos, 0::numeric) ELSE NULL::numeric END AS pagamento_target,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas2 THEN r.media_orcamento / NULLIF(e2.checkouts, 0::numeric) ELSE NULL::numeric END AS checkout2_target,
        CASE WHEN ok.ecom_ok AND ok.ecom_taxas2 THEN r.media_orcamento / NULLIF(e2.cliques, 0::numeric) ELSE NULL::numeric END AS cpc2_target,
    CASE WHEN ok.ecom THEN r.taxa_clique_checkout END AS taxa_clique_checkout,
    CASE WHEN ok.ecom THEN r.taxa_checkout_pagamento END AS taxa_checkout_pagamento,
    CASE WHEN ok.ecom THEN r.taxa_pagamento_compra END AS taxa_pagamento_compra
   FROM projects_v2 p
     LEFT JOIN roi_calculators r ON r.project_id = p.id
     LEFT JOIN LATERAL ( SELECT
            COALESCE(r.funil, 'leads') = 'ecommerce' AS ecom,
            COALESCE(r.funil, 'leads') <> 'ecommerce' AND r.margem_bruta > 0::numeric AND r.ticket_medio > 0::numeric AND r.qtd_compras > 0 AND r.taxa_sql_venda > 0::numeric AND r.taxa_mql_sql > 0::numeric AND r.taxa_lead_mql > 0::numeric AS v,
            COALESCE(r.funil, 'leads') = 'ecommerce' AND r.margem_bruta > 0::numeric AND r.ticket_medio > 0::numeric AND r.qtd_compras > 0 AS ecom_ok,
            r.taxa_clique_carrinho > 0::numeric AND r.taxa_carrinho_checkout > 0::numeric AND r.taxa_checkout_compra > 0::numeric AS ecom_taxas,
            r.taxa_clique_checkout > 0::numeric AND r.taxa_checkout_pagamento > 0::numeric AND r.taxa_pagamento_compra > 0::numeric AS ecom_taxas2
          ) ok ON true
     LEFT JOIN LATERAL ( SELECT v.vendas,
            m.mqls,
            ceil(m.mqls / NULLIF(r.taxa_lead_mql / 100.0, 0::numeric)) AS leads
           FROM ( SELECT ceil((r.media_orcamento + r.custo_marketing) * (1::numeric + r.roi_desejado / 100.0) / NULLIF(r.ticket_medio * r.qtd_compras::numeric * (r.margem_bruta / 100.0), 0::numeric)) AS vendas) v,
            LATERAL ( SELECT ceil(ceil(v.vendas / NULLIF(r.taxa_sql_venda / 100.0, 0::numeric)) / NULLIF(r.taxa_mql_sql / 100.0, 0::numeric)) AS mqls) m) f ON true
     LEFT JOIN LATERAL ( SELECT ck.checkouts, ca.carrinhos,
            ceil(ca.carrinhos / NULLIF(r.taxa_clique_carrinho / 100.0, 0::numeric)) AS cliques
           FROM ( SELECT ceil(f.vendas / NULLIF(r.taxa_checkout_compra / 100.0, 0::numeric)) AS checkouts) ck,
            LATERAL ( SELECT ceil(ck.checkouts / NULLIF(r.taxa_carrinho_checkout / 100.0, 0::numeric)) AS carrinhos) ca) e ON true
     LEFT JOIN LATERAL ( SELECT pg.pagamentos, ck.checkouts,
            ceil(ck.checkouts / NULLIF(r.taxa_clique_checkout / 100.0, 0::numeric)) AS cliques
           FROM ( SELECT ceil(f.vendas / NULLIF(r.taxa_pagamento_compra / 100.0, 0::numeric)) AS pagamentos) pg,
            LATERAL ( SELECT ceil(pg.pagamentos / NULLIF(r.taxa_checkout_pagamento / 100.0, 0::numeric)) AS checkouts) ck) e2 ON true
  ORDER BY p.id, r.created_at DESC NULLS LAST;
