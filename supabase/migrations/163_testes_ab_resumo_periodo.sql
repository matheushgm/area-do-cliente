-- 163: resumo do teste A/B num período (pedido do Matheus em 09/12/2026).
-- Mesmas colunas da view ab_resumo_variantes, só com os eventos entre p_de e p_ate
-- (dias de São Paulo, os dois inclusive). Datas nulas = sem limite daquele lado.
-- security invoker: vale a RLS de ab_eventos/ab_variantes de quem chama.

create or replace function public.ab_resumo_periodo(p_experimento uuid, p_de date default null, p_ate date default null)
returns table (
  variante_id       uuid,
  experimento_id    uuid,
  impressoes        bigint,
  visitas           bigint,
  conversoes        bigint,
  conversoes_lead   bigint,
  conversoes_clique bigint
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    v.id,
    v.experimento_id,
    count(e.id) filter (where e.tipo = 'impressao'),
    count(distinct e.visitante) filter (where e.tipo = 'impressao'),
    count(e.id) filter (where e.tipo = 'conversao'),
    count(e.id) filter (where e.tipo = 'conversao' and e.origem = 'lead'),
    count(e.id) filter (where e.tipo = 'conversao' and e.origem = 'clique')
  from public.ab_variantes v
  left join public.ab_eventos e
    on e.variante_id = v.id
   and (p_de is null or e.created_at >= (p_de::timestamp at time zone 'America/Sao_Paulo'))
   and (p_ate is null or e.created_at < ((p_ate + 1)::timestamp at time zone 'America/Sao_Paulo'))
  where v.experimento_id = p_experimento
  group by v.id, v.experimento_id
$$;

revoke all on function public.ab_resumo_periodo(uuid, date, date) from public, anon;
grant execute on function public.ab_resumo_periodo(uuid, date, date) to authenticated;
