-- 192 · dash_orcamentos_meta: anúncios ativos e gaveta de cada conjunto no ar (2026-12-29)
--
-- Pedido do Matheus em 29/12/2026: a regra "pedir criativos" das Otimizações passa a olhar conjunto a conjunto
-- (menos de 3 ativos, zero incluído) e só pede quando a gaveta está vazia. Quem conta é o coletor
-- (dashboard-api, meta_sync.py › contar_gaveta), direto no Meta: o snapshot só lista anúncio que já veiculou,
-- e gaveta é justamente o que nunca rodou. Aqui só passam os dois campos novos, 'Anúncios ativos' e 'Gaveta',
-- vazios enquanto o coletor novo não rodar (a regra fica parada). Quem não conhece os campos ignora.

create or replace function public.dash_orcamentos_meta(p_contas text[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
           'ID', data->>'ID',
           'Nível', data->>'Nível',
           'Orçamento', data->>'Orçamento',
           'Orçamento diário', data->>'Orçamento diário',
           'Orçamento total', data->>'Orçamento total',
           'Anúncios ativos', nullif(data->>'Anúncios ativos', ''),
           'Gaveta', nullif(data->>'Gaveta', '')))), '[]'::jsonb)
    from public.dash_insights
   where channel = 'meta_status'
     and (p_contas is null or account = any(p_contas))
     and data->>'Nível' in ('campanha', 'conjunto')
     and coalesce(data->>'ID', '') <> ''
     and (coalesce(data->>'Orçamento', '') <> ''
          or coalesce(data->>'Orçamento diário', '') <> ''
          or coalesce(data->>'Orçamento total', '') <> '')
$$;

revoke all on function public.dash_orcamentos_meta(text[]) from public, anon;
grant execute on function public.dash_orcamentos_meta(text[]) to authenticated, service_role;
