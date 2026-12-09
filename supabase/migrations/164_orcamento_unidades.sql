-- Orçamento por unidade (Planejamento da página do cliente), pedido do Matheus em
-- 09/12/2026 para a Nacional Kart: a planilha "Projeção de Orçamento" (mídia por
-- unidade com imposto, disparo e atendimento) vira um plano por projeto e por mês,
-- e toda alteração fica num histórico com o nome de quem mexeu.
--
--   orcamento_unidades            1 linha por projeto + mês ('YYYY-MM'); `dados` é o
--                                 plano inteiro (formato em src/lib/orcamentoUnidades.js)
--   orcamento_unidades_historico  antes/depois de cada alteração, escrito só pelo gatilho
--
-- Quem alterou não vem da tela: o gatilho lê auth.uid() e o nome em `profiles`.
-- Alterações seguidas da mesma pessoa no mesmo mês (até 10 min entre uma e outra)
-- ficam numa entrada só, com o "antes" do começo e o "depois" do fim; se a pessoa
-- voltar ao que era, a entrada some. Escrita com a chave de serviço (script, carga)
-- entra com o nome passado em `atualizado_por_nome`, ou "Sistema".

create table if not exists public.orcamento_unidades (
  project_id          uuid not null references public.projects_v2(id) on delete cascade,
  mes                 text not null check (mes ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  dados               jsonb not null default '{}'::jsonb,
  atualizado_por      uuid,
  atualizado_por_nome text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  primary key (project_id, mes)
);

create table if not exists public.orcamento_unidades_historico (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references public.projects_v2(id) on delete cascade,
  mes               text not null,
  antes             jsonb,
  depois            jsonb not null,
  alterado_por      uuid,
  alterado_por_nome text not null default 'Sistema',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create index if not exists orcamento_unidades_historico_mes_idx
  on public.orcamento_unidades_historico (project_id, mes, created_at desc);

-- ─── Quem alterou ────────────────────────────────────────────────────────────
create or replace function public.orcamento_unidades_carimbo()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid  uuid := auth.uid();
  v_nome text;
begin
  if v_uid is not null then
    select p.name into v_nome from public.profiles p where p.id = v_uid;
    new.atualizado_por      := v_uid;
    new.atualizado_por_nome := coalesce(nullif(trim(v_nome), ''), 'Sem nome');
  else
    -- Chave de serviço: vale o nome que veio; sem nome novo, não herda o da última pessoa.
    if tg_op = 'UPDATE' and old.atualizado_por is not null
       and new.atualizado_por_nome is not distinct from old.atualizado_por_nome then
      new.atualizado_por_nome := null;
    end if;
    new.atualizado_por      := null;
    new.atualizado_por_nome := coalesce(nullif(trim(new.atualizado_por_nome), ''), 'Sistema');
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- ─── Histórico ───────────────────────────────────────────────────────────────
create or replace function public.orcamento_unidades_registrar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ult   record;
  v_antes jsonb;
  -- Relógio de parede, não o now() da transação: duas gravações na mesma transação
  -- teriam o mesmo created_at e a "última entrada" sairia por sorteio.
  v_agora timestamptz := clock_timestamp();
begin
  if tg_op = 'UPDATE' then
    if new.dados = old.dados then return null; end if;
    v_antes := old.dados;
  end if;

  select h.id, h.antes, h.alterado_por, h.alterado_por_nome, h.updated_at
    into v_ult
    from public.orcamento_unidades_historico h
   where h.project_id = new.project_id and h.mes = new.mes
   order by h.created_at desc, h.id desc
   limit 1;

  if found
     and v_ult.alterado_por is not distinct from new.atualizado_por
     and v_ult.alterado_por_nome = new.atualizado_por_nome
     and v_ult.updated_at > v_agora - interval '10 minutes' then
    if v_ult.antes is not null and v_ult.antes = new.dados then
      delete from public.orcamento_unidades_historico where id = v_ult.id;
    else
      update public.orcamento_unidades_historico
         set depois = new.dados, updated_at = v_agora
       where id = v_ult.id;
    end if;
  else
    insert into public.orcamento_unidades_historico
      (project_id, mes, antes, depois, alterado_por, alterado_por_nome, created_at, updated_at)
    values
      (new.project_id, new.mes, v_antes, new.dados, new.atualizado_por, new.atualizado_por_nome, v_agora, v_agora);
  end if;
  return null;
end;
$$;

revoke all on function public.orcamento_unidades_carimbo() from public, anon, authenticated;
revoke all on function public.orcamento_unidades_registrar() from public, anon, authenticated;

drop trigger if exists trg_orcamento_unidades_carimbo on public.orcamento_unidades;
create trigger trg_orcamento_unidades_carimbo
  before insert or update on public.orcamento_unidades
  for each row execute function public.orcamento_unidades_carimbo();

drop trigger if exists trg_orcamento_unidades_registrar on public.orcamento_unidades;
create trigger trg_orcamento_unidades_registrar
  after insert or update on public.orcamento_unidades
  for each row execute function public.orcamento_unidades_registrar();

-- ─── RLS: como campaign_plans (admin ou squad do projeto) ────────────────────
-- O usuário "Só VertaTask" fica de fora pelas políticas restritivas que o event
-- trigger vt_bloqueio_tabela_nova cria sozinho quando a tabela ganha RLS.
alter table public.orcamento_unidades           enable row level security;
alter table public.orcamento_unidades_historico enable row level security;

revoke all on public.orcamento_unidades, public.orcamento_unidades_historico from anon;

drop policy if exists orcamento_unidades_admin on public.orcamento_unidades;
create policy orcamento_unidades_admin on public.orcamento_unidades for all
  using      (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin')
  with check (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists orcamento_unidades_squad_member on public.orcamento_unidades;
create policy orcamento_unidades_squad_member on public.orcamento_unidades for all
  using (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ))
  with check (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ));

-- Histórico: só leitura para as pessoas. Quem escreve é o gatilho (security definer).
drop policy if exists orcamento_unidades_historico_admin on public.orcamento_unidades_historico;
create policy orcamento_unidades_historico_admin on public.orcamento_unidades_historico for select
  using (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists orcamento_unidades_historico_squad_member on public.orcamento_unidades_historico;
create policy orcamento_unidades_historico_squad_member on public.orcamento_unidades_historico for select
  using (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ));
