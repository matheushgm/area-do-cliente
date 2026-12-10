-- 167: compras e valor de compra no rollup do Meta (dash_daily).
--
-- Pedido do Matheus em 10/12/2026: na lista de contas do Dashboard de Tráfego, a conta
-- de um projeto com funil de e-commerce (migration 166, hoje só a Bio Cosméticos) conta
-- só as COMPRAS, não todas as conversões (WhatsApp + leads + vendas), e mostra o valor
-- das compras. O rollup só tinha `conv`, então ganha:
--   vendas        = "Número de vendas" (compras do pixel/CAPI)
--   valor_vendas  = "ROAS de vendas" × "Valor investido", linha a linha. O coletor não
--                   traz o valor de conversão da compra; o ROAS da linha é valor ÷ gasto,
--                   então o produto devolve o valor (arredondado pelo ROAS de 2 casas).
--
-- O corpo da função é o que está no banco (com o MQL do override, branch
-- fix-conv-govendas-home), só com as duas colunas a mais no Meta.
--
-- Histórico: recalcular o canal inteiro lê a dash_insights toda (o Disk IO da instância
-- já acabou uma vez, ver CLAUDE.md). As colunas só importam para contas de e-commerce,
-- então o histórico é preenchido só para elas, pelo índice (channel, account, day), com
-- dash_daily_preencher_vendas(conta). A rodada do coletor preenche os últimos 8 dias de
-- todas. Projeto novo com funil de e-commerce: rodar a função para as contas dele.

alter table public.dash_daily
  add column if not exists vendas       numeric not null default 0,
  add column if not exists valor_vendas numeric not null default 0;

create or replace function public.refresh_dash_daily(p_channel text, p_since date, p_until date)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare n integer;
begin
  if p_channel not in ('meta', 'google') then
    return 0;   -- meta_status e google_terms não entram no rollup
  end if;

  delete from public.dash_daily
   where channel = p_channel and day >= p_since and day <= p_until;

  if p_channel = 'meta' then
    insert into public.dash_daily (channel, account, day, campaign, spend, conv, clicks, impressions,
                                   leads, msgs, mql, lpv, vendas, valor_vendas)
    select 'meta', btrim(r."Nome da conta"), d.day, coalesce(r."Nome da campanha", ''),
           sum(br_num(r."Valor investido")::numeric),
           -- linha cujo resultado é o MQL do override (GoVendas = mql_go, Grupo AJ = mql_aj):
           -- a conversão da lista é o lead da linha, como no perfil (convGen do viewer)
           sum((case when coalesce(r."Tipo de resultado", '') ~* 'mql'
                     then br_num(r."Leads") else br_num(r."Conversões") end)::numeric),
           sum(br_num(r."Número de cliques no link")::numeric),
           sum(br_num(r."Impressões")::numeric),
           sum(br_num(r."Leads")::numeric),
           sum(br_num(r."Número de conversas iniciadas no Whatsapp")::numeric),
           -- MQL = coluna secundária + o resultado das linhas de override (o que saiu do conv)
           sum((br_num(r."MQL") + case when coalesce(r."Tipo de resultado", '') ~* 'mql'
                                       then br_num(r."Conversões") else 0 end)::numeric),
           sum(br_num(r."Visualizações da página de destino")::numeric),
           sum(br_num(r."Número de vendas")::numeric),
           round(sum(br_num(r."ROAS de vendas")::numeric * br_num(r."Valor investido")::numeric), 2)
      from public.dash_insights d
      cross join lateral jsonb_to_record(d.data) as r(
        "Nome da conta" text, "Nome da campanha" text, "Valor investido" text, "Conversões" text,
        "Número de cliques no link" text, "Impressões" text, "Leads" text,
        "Número de conversas iniciadas no Whatsapp" text, "MQL" text,
        "Visualizações da página de destino" text, "Tipo de resultado" text,
        "Número de vendas" text, "ROAS de vendas" text)
     where d.channel = 'meta' and d.day between p_since and p_until
       and btrim(coalesce(r."Nome da conta", '')) <> ''
     group by 1, 2, 3, 4
    on conflict (channel, account, day, campaign) do update
       set spend = excluded.spend, conv = excluded.conv, clicks = excluded.clicks,
           impressions = excluded.impressions, leads = excluded.leads, msgs = excluded.msgs,
           mql = excluded.mql, lpv = excluded.lpv, vendas = excluded.vendas,
           valor_vendas = excluded.valor_vendas, updated_at = now();
  else
    insert into public.dash_daily (channel, account, day, campaign, spend, conv, clicks, impressions)
    select 'google', btrim(r."Nome da conta"), d.day, coalesce(r."Campanha", ''),
           sum(br_num(r."Gasto")::numeric),
           sum(br_num(r."Conversões")::numeric),
           sum((case when br_num(r."CLiques") <> 0 then br_num(r."CLiques")
                     else br_num(r."Cliques") end)::numeric),
           sum((case
                  when br_num(r."Impressões") <> 0
                    then br_num(r."Impressões")
                  when br_num(r."CTR") > 0
                    then round((case when br_num(r."CLiques") <> 0
                                       then br_num(r."CLiques")
                                     else br_num(r."Cliques") end)::numeric
                               / (br_num(r."CTR")::numeric / 100))
                  when coalesce(r."Impressões na parte superior", '') <> ''
                       and position('%' in r."Impressões na parte superior") = 0
                    then br_num(r."Impressões na parte superior")
                  else 0
                end)::numeric)
      from public.dash_insights d
      cross join lateral jsonb_to_record(d.data) as r(
        "Nome da conta" text, "Campanha" text, "Gasto" text, "Conversões" text,
        "CLiques" text, "Cliques" text, "Impressões" text, "CTR" text,
        "Impressões na parte superior" text)
     where d.channel = 'google' and d.day between p_since and p_until
       and btrim(coalesce(r."Nome da conta", '')) <> ''
     group by 1, 2, 3, 4
    on conflict (channel, account, day, campaign) do update
       set spend = excluded.spend, conv = excluded.conv, clicks = excluded.clicks,
           impressions = excluded.impressions, updated_at = now();
  end if;

  get diagnostics n = row_count;
  return n;
end $function$;

-- Preenche vendas/valor_vendas do histórico de UMA conta Meta, sem regravar o resto da
-- linha (o UPDATE só toca as linhas que mudam). Usa o índice (channel, account, day).
create or replace function public.dash_daily_preencher_vendas(p_conta text)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare n integer;
begin
  update public.dash_daily dd
     set vendas = s.vendas, valor_vendas = s.valor_vendas
    from (
      select d.day, coalesce(r."Nome da campanha", '') campaign,
             sum(br_num(r."Número de vendas")::numeric) vendas,
             round(sum(br_num(r."ROAS de vendas")::numeric * br_num(r."Valor investido")::numeric), 2) valor_vendas
        from public.dash_insights d
        cross join lateral jsonb_to_record(d.data) as r(
          "Nome da campanha" text, "Valor investido" text, "Número de vendas" text, "ROAS de vendas" text)
       where d.channel = 'meta' and d.account = p_conta
       group by 1, 2
    ) s
   where dd.channel = 'meta' and dd.account = p_conta and dd.day = s.day and dd.campaign = s.campaign
     and (dd.vendas, dd.valor_vendas) is distinct from (s.vendas, s.valor_vendas);
  get diagnostics n = row_count;
  return n;
end $function$;

revoke all on function public.dash_daily_preencher_vendas(text) from public, anon, authenticated;

select public.dash_daily_preencher_vendas('Bio Cosméticos');
