-- 193 · Aviso de campanha com um anúncio só + calculadora de e-commerce às segundas (2026-12-29)
--
-- APLICAR SÓ DEPOIS DO DEPLOY da branch corte-calculadora-conjunto: o texto do aviso está em
-- api/_notificacoes_chat.js e a rotina de segunda em api/_calculadora_ecom.js.
--
-- 1) Quando o agente manda para aprovação o último anúncio de uma campanha (meta:conj_desligar com
--    payload.paraCampanha), o Account Manager e o Gestor de Tráfego do squad do cliente e o Matheus recebem uma
--    mensagem direta do VertaTask no Google Chat: pedir criativos, ou desativar a campanha e subir outra. É gatilho,
--    e não código do Escritório, para valer em qualquer caminho que grave a aprovação. Só dispara na entrada em
--    'critica'. Falha no aviso nunca derruba a decisão.
-- 2) funil_ecommerce_semana: etapas do funil (Meta) por projeto com calculadora de e-commerce.
-- 3) pg_cron toda segunda, 07:00 de Brasília.
-- Desligar: select cron.unschedule('calculadora-ecom'); drop trigger avisar_campanha_parando on projeto_sugestoes;

create or replace function public.avisar_campanha_parando()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from 'critica' or new.chave !~ '(^|\|)meta:conj_desligar:' or new.payload->>'paraCampanha' is distinct from 'true' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'critica' then return new; end if;
  begin
    insert into notifications (user_id, type, title, body, link, data)
    select pr.id, 'otimizacao_campanha', new.titulo, new.acao, '/otimizacoes',
           jsonb_build_object('project_id', new.project_id, 'chave', new.chave, 'cliente', p.company_name,
                              'campanha', new.campanha, 'conjunto', new.conjunto, 'anuncio', new.anuncio)
      from projects_v2 p
      join profiles pr on pr.id = 'caf70154-6375-4a77-a0f8-5652d2c29956' -- Matheus Martins
        or pr.id::text in (
          select m->>'profile_id' from squads s, jsonb_array_elements(s.members) m
           where s.id::text = p.squad::text and m->>'role' in ('Account Manager', 'Gestor de Tráfego'))
     where p.id = new.project_id;
  exception when others then
    raise warning 'avisar_campanha_parando: %', sqlerrm;
  end;
  return new;
end $$;
revoke all on function public.avisar_campanha_parando() from public, anon, authenticated;

drop trigger if exists avisar_campanha_parando on public.projeto_sugestoes;
create trigger avisar_campanha_parando
  after insert or update of status on public.projeto_sugestoes
  for each row execute function public.avisar_campanha_parando();

create or replace function public.funil_ecommerce_semana(p_de date, p_ate date)
returns table (project_id uuid, cliques numeric, checkouts numeric, pagamentos numeric, compras numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select r.project_id,
         sum(dash_num(d.data->>'Número de cliques no link')),
         sum(dash_num(d.data->>'Finalizações de compra iniciadas')),
         sum(dash_num(d.data->>'Adições de informações de pagamento')),
         sum(dash_num(d.data->>'Número de vendas'))
    from roi_calculators r
    join dashboard_accounts a on a.project_id = r.project_id
    join dash_insights d on d.channel = 'meta' and d.account = a.account_name and d.day between p_de and p_ate
   where r.funil = 'ecommerce'
   group by r.project_id
$$;
revoke all on function public.funil_ecommerce_semana(date, date) from public, anon, authenticated;
grant execute on function public.funil_ecommerce_semana(date, date) to service_role;

select cron.schedule('calculadora-ecom', '0 10 * * 1', $$
  select net.http_get(
    url := 'https://app.revenuelab.com.br/api/resultados-autofill?calculadora=1',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 20000
  );
$$);
