-- 181: id de cada conta de anúncio (act do Meta, CID do Google) para o link do gerenciador na seção Links do cliente.
-- dashboard_accounts só guarda o nome; o id vem no jsonb do dash_insights. Lê 1 linha por conta e canal pelo índice
-- (channel, account, day), só nos últimos 90 dias (conta parada há mais tempo fica sem link). security invoker: segue a RLS.
create or replace function public.dash_ids_contas(p_contas text[])
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(jsonb_build_object('conta', x.conta, 'canal', x.canal, 'id', x.id)), '[]'::jsonb)
    from (
      select c.conta, k.canal,
             (select coalesce(nullif(i.data->>'account_id', ''), nullif(i.data->>'customer_id', ''))
                from public.dash_insights i
               where i.channel = k.canal and i.account = c.conta and i.day > current_date - 90
                 and coalesce(nullif(i.data->>'account_id', ''), nullif(i.data->>'customer_id', '')) is not null
               order by i.day desc limit 1) as id
        from unnest(p_contas) c(conta)
        cross join (values ('meta'), ('google')) k(canal)
    ) x
   where x.id is not null
$$;
