-- Aumentar verba só em duas condições (25/12/2026, pedido do Matheus): ou o gasto do cliente está abaixo do
-- orçamento do período, ou a verba sai de outra campanha ou conjunto (regras meta:trocar_verba e
-- google:trocar_verba).
--
-- 1) verba_pace(p_projetos): o que a tela, o Escritório dos Agentes e o painel do Dashboard precisam para saber a
--    folga do orçamento, num jsonb só: por projeto com conta visível, o plano e a Calculadora de ROI mais recentes
--    e, por canal e conta, o gasto de mídia (sem imposto) até ontem: no mês, no período do plano e nos últimos 3
--    dias. Cliente com orçamento por unidade (Nacional Kart) leva também o plano do mês e o gasto por campanha
--    do Meta. A conta é a de paceDoProjeto (src/lib/paceVerba.js). `security definer` porque quem não é do squad abre a
--    conta no Dashboard e veria a sugestão errada sem o orçamento; o usuário só VertaTask recebe vazio.
-- 2) reconciliar_fila_otimizacoes: as trocas aprovadas não viram 'manual' antes de o agente executar. O resto da
--    função é idêntico ao da 190.

create or replace function public.verba_pace(p_projetos uuid[] default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with h as (select (now() at time zone 'America/Sao_Paulo')::date as hoje),
  proj as (
    select distinct a.project_id
      from dashboard_accounts a
     where a.project_id is not null and not coalesce(a.hidden, false)
       and (p_projetos is null or a.project_id = any(p_projetos))
       and not public.acesso_restrito()
  ),
  orc as (
    select p.project_id, pl.answers, r.media_orcamento,
           left(coalesce(pl.answers->>'startDate', ''), 10) as ini
      from proj p
      left join lateral (select c.answers from campaign_plans c where c.project_id = p.project_id order by c.created_at desc limit 1) pl on true
      left join lateral (select x.media_orcamento from roi_calculators x where x.project_id = p.project_id order by x.created_at desc limit 1) r on true
  ),
  gasto as (
    select o.project_id, d.channel, btrim(d.account) as conta,
           sum(d.spend) filter (where d.day >= date_trunc('month', h.hoje)::date) as mes,
           -- comparação em texto: a data do plano é digitada e pode vir inválida
           sum(d.spend) filter (where o.ini ~ '^\d{4}-\d{2}-\d{2}$' and d.day::text >= o.ini) as periodo,
           sum(d.spend) filter (where d.day >= h.hoje - 3) as ult3
      from h
      join orc o on true
      join dashboard_accounts a on a.project_id = o.project_id and not coalesce(a.hidden, false)
      join dash_daily d on btrim(d.account) = btrim(a.account_name) and d.channel in ('meta', 'google')
     where d.day < h.hoje and d.day >= h.hoje - 200
     group by 1, 2, 3
  ),
  -- Orçamento por unidade: o plano deste mês ou, sem ele, o do último mês salvo (a tela mostra a mesma cópia).
  uni as (
    select p.project_id, u.dados
      from h
      join proj p on true
      join lateral (select x.dados from orcamento_unidades x
                     where x.project_id = p.project_id and x.mes <= to_char(h.hoje, 'YYYY-MM') order by x.mes desc limit 1) u on true
  ),
  -- Só para eles: o gasto do Meta por campanha, porque a conta é uma só e a unidade está no nome da campanha.
  camp as (
    select u.project_id, d.campaign as campanha,
           sum(d.spend) filter (where d.day >= date_trunc('month', h.hoje)::date) as mes,
           sum(d.spend) filter (where d.day >= h.hoje - 3) as ult3
      from h
      join uni u on true
      join dashboard_accounts a on a.project_id = u.project_id and not coalesce(a.hidden, false)
      join dash_daily d on btrim(d.account) = btrim(a.account_name) and d.channel = 'meta'
     where d.day < h.hoje and d.day >= least(date_trunc('month', h.hoje)::date, h.hoje - 3)
     group by 1, 2
  )
  select jsonb_build_object(
    'hoje', (select hoje from h),
    'projetos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'project_id', o.project_id,
               'roi', o.media_orcamento,
               'unidades', (select u.dados from uni u where u.project_id = o.project_id),
               'campanhas', (select jsonb_agg(jsonb_build_object('campanha', c.campanha, 'mes', coalesce(c.mes, 0), 'ult3', coalesce(c.ult3, 0)))
                               from camp c where c.project_id = o.project_id and coalesce(c.mes, 0) + coalesce(c.ult3, 0) > 0),
               'plano', case when o.answers is null then null else jsonb_build_object(
                 'startDate', o.answers->'startDate', 'endDate', o.answers->'endDate',
                 'impostoMeta', o.answers->'impostoMeta', 'orcamentoTotal', o.answers->'orcamentoTotal', 'totalBudget', o.answers->'totalBudget', 'valorJaUsado', o.answers->'valorJaUsado',
                 'accounts', case when jsonb_typeof(o.answers->'accounts') = 'array' and jsonb_array_length(o.answers->'accounts') > 0
                                  then jsonb_build_array(jsonb_build_object('orcamentoTotal', o.answers->'accounts'->0->'orcamentoTotal', 'valorJaUsado', o.answers->'accounts'->0->'valorJaUsado')) end) end,
               'contas', (select coalesce(jsonb_agg(jsonb_build_object('canal', g.channel, 'conta', g.conta,
                            'mes', coalesce(g.mes, 0), 'periodo', coalesce(g.periodo, 0), 'ult3', coalesce(g.ult3, 0))), '[]'::jsonb)
                            from gasto g where g.project_id = o.project_id)))
        from orc o), '[]'::jsonb))
$$;

revoke all on function public.verba_pace(uuid[]) from public, anon;
grant execute on function public.verba_pace(uuid[]) to authenticated, service_role;

create or replace function public.reconciliar_fila_otimizacoes(p_aplicar boolean default false)
returns table (sugestao_id uuid, conta text, anuncio text, ad_id text, novo_status text, log jsonb)
language plpgsql security invoker set search_path = public as $$
begin
  drop table if exists _rec;
  create temp table _rec on commit drop as
  with fila as (
    select s.id, s.conta, s.anuncio, s.ad_id, s.chave, s.decidida_em
    from projeto_sugestoes s
    where s.execucao_status = 'pendente'
      and s.payload->>'substituto_escolhido' is null
  ),
  ult as (
    select distinct on (f.id) f.id, d.day,
      d.data->>'Status do Aúncio' as st_ad,
      d.data->>'Status do Conjunto de Anúncio' as st_conj,
      d.data->>'Status da Campanha' as st_camp
    from fila f
    join dash_insights d on d.channel = 'meta' and f.ad_id is not null
      and d.data->>'ad_id' = f.ad_id and d.day >= current_date - 30
    order by f.id, d.day desc
  ),
  depois as (
    select f.id, sum(dash_num(d.data->>'Conversões')) as conv, sum(dash_num(d.data->>'Valor investido')) as gasto
    from fila f
    join dash_insights d on d.channel = 'meta' and d.data->>'ad_id' = f.ad_id
      and d.day > (f.decidida_em at time zone 'America/Sao_Paulo')::date
    group by f.id
  )
  select f.id, f.conta, f.anuncio, f.ad_id,
    case
      -- Pausa pedida pelo time no dashboard: anúncio já pausado = feito; senão fica na
      -- fila (a pessoa decidiu, então conversão depois da decisão não bloqueia).
      when f.chave ~ '(^|\|)meta:ad_pausar:' then case when u.st_ad ~* 'paus|archiv|delet' then 'executada' end
      when f.chave ~ '(^|\|)(meta:(conj_remanejar|camp_remanejar|conj_desligar|escalar|trocar_verba)|google:(camp_cpl_alto|perda_orcamento|trocar_verba|negativar_termo)):' then null
      when f.ad_id is null or f.chave !~ '(^|\|)meta:(ad_sem_conv|ad_cpl_alto|ad_ctr_baixo|topo_gancho):' then 'manual'
      when u.st_ad ~* 'paus|archiv|delet' then 'executada'
      when coalesce(p.conv, 0) > 0 and f.chave !~ 'topo_gancho' then 'bloqueada'
    end as novo,
    jsonb_build_object('origem', 'reconciliacao', 'em', now(),
      'status_anuncio', u.st_ad, 'status_conjunto', u.st_conj, 'status_campanha', u.st_camp,
      'ultimo_dia', u.day, 'conv_desde_decisao', p.conv, 'gasto_desde_decisao', p.gasto) as lg
  from fila f
  left join ult u on u.id = f.id
  left join depois p on p.id = f.id;

  if p_aplicar then
    update projeto_sugestoes s
       set execucao_status = r.novo,
           execucao_log = coalesce(s.execucao_log, '{}'::jsonb) || jsonb_build_object('reconciliacao', r.lg),
           executada_em = case when r.novo = 'executada' then now() else s.executada_em end
      from _rec r
     where s.id = r.id and r.novo is not null and s.execucao_status = 'pendente';
  end if;

  return query select r.id, r.conta, r.anuncio, r.ad_id, r.novo, r.lg from _rec r where r.novo is not null;
end $$;
