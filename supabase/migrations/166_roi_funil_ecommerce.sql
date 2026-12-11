-- Calculadora de ROI com funil de e-commerce (pedido do Matheus em 10/12/2026, Bio Cosméticos).
--
-- O funil padrão é de lead (Lead → MQL → SQL → Venda) e a meta da dashboard é o CPL.
-- Com `funil = 'ecommerce'` o funil é Clique → Carrinho → Checkout iniciado → Compra e a
-- meta passa a ser o CPA (custo de mídia por compra). Projeto que não escolher nada segue
-- no funil de lead, sem mudança.
--
-- cpl_targets_public:
--   funil            'leads' | 'ecommerce'
--   cpl_target       só no funil de lead (no e-commerce não há CPL alvo: as campanhas de
--                    conversa/lead da conta não são julgadas por uma meta de compra)
--   cac_target       mídia ÷ compras nos dois funis (o playbook já julga campanha de compra por ele)
--   mql_target       só no funil de lead
--   cpa_target       mídia ÷ compras, só no e-commerce (= cac_target)
--   cpc_target       mídia ÷ cliques necessários, só no e-commerce
--   carrinho_target  mídia ÷ carrinhos necessários, só no e-commerce
--   checkout_target  mídia ÷ checkouts necessários, só no e-commerce
--   taxa_*           as taxas do funil de e-commerce, para a dashboard comparar
-- A conta é a mesma de `calcularResultadoRoi` (src/lib/orcamentoSync.js): mudou uma, mude a outra.

alter table public.roi_calculators
  add column if not exists funil text not null default 'leads',
  add column if not exists taxa_clique_carrinho numeric,
  add column if not exists taxa_carrinho_checkout numeric,
  add column if not exists taxa_checkout_compra numeric;

do $$ begin
  alter table public.roi_calculators
    add constraint roi_calculators_funil_check check (funil in ('leads', 'ecommerce'));
exception when duplicate_object then null; end $$;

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
    CASE WHEN ok.ecom THEN r.taxa_checkout_compra END AS taxa_checkout_compra
   FROM projects_v2 p
     LEFT JOIN roi_calculators r ON r.project_id = p.id
     LEFT JOIN LATERAL ( SELECT
            COALESCE(r.funil, 'leads') = 'ecommerce' AS ecom,
            COALESCE(r.funil, 'leads') <> 'ecommerce' AND r.margem_bruta > 0::numeric AND r.ticket_medio > 0::numeric AND r.qtd_compras > 0 AND r.taxa_sql_venda > 0::numeric AND r.taxa_mql_sql > 0::numeric AND r.taxa_lead_mql > 0::numeric AS v,
            COALESCE(r.funil, 'leads') = 'ecommerce' AND r.margem_bruta > 0::numeric AND r.ticket_medio > 0::numeric AND r.qtd_compras > 0 AS ecom_ok,
            r.taxa_clique_carrinho > 0::numeric AND r.taxa_carrinho_checkout > 0::numeric AND r.taxa_checkout_compra > 0::numeric AS ecom_taxas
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
  ORDER BY p.id, r.created_at DESC NULLS LAST;
