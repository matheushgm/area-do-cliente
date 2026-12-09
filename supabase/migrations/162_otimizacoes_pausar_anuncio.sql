-- Pausar anúncio pelo Dashboard de Tráfego (09/12/2026, pedido do Matheus).
--
-- O botão "Pausar" da tabela de anúncios do Meta grava em projeto_sugestoes uma decisão
-- aceita com execucao_status = 'pendente' e a chave `<conta>|meta:ad_pausar:<ad_id>`.
-- Quem executa é o gestor de tráfego do Escritório dos Agentes (pausa pelo ad_id).
--
-- A reconciliação da fila (137/161) marcava como 'manual' tudo que não fosse uma das
-- regras de anúncio do motor, e 'bloqueada' anúncio que voltou a converter. Aqui a
-- pausa do time só sai da fila quando o anúncio já está pausado ('executada').
-- O resto da função é idêntico ao da 161.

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
      when f.chave ~ '(^|\|)(meta:(conj_remanejar|conj_desligar|escalar)|google:(camp_cpl_alto|perda_orcamento|negativar_termo)):' then null
      when f.ad_id is null or f.chave !~ '(^|\|)meta:(ad_sem_conv|ad_cpl_alto|topo_gancho):' then 'manual'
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
