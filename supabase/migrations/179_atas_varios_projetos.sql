-- 179: uma ata ligada a mais de um projeto (o mesmo stakeholder com vários projetos numa reunião só).
--
-- meeting_minutes.project_id continua sendo o projeto principal: é dele o retrato dos números e é só no portal
-- dele que o cliente vê a ata. `outros_projetos` são os demais: a ata aparece em Reuniões de cada um, para o time.
-- meet_dominios passa a aceitar vários projetos por domínio (o grupo do stakeholder).
--
-- Aplicar junto com o deploy: o código anterior grava em meet_dominios com on_conflict=dominio.

alter table public.meeting_minutes add column if not exists outros_projetos uuid[] not null default '{}';
create index if not exists idx_meeting_minutes_outros_projetos on public.meeting_minutes using gin (outros_projetos);

-- Membro do squad de qualquer um dos projetos da ata.
create or replace function public.ata_do_meu_squad(p_principal uuid, p_outros uuid[])
returns boolean language sql stable set search_path = public as $$
  select exists (
    select 1 from public.projects_v2 p
    where (p.id = p_principal or p.id = any(p_outros)) and p.squad is not null and public.is_squad_member(p.squad)
  )
$$;

drop policy if exists meeting_minutes_member_select on public.meeting_minutes;
create policy meeting_minutes_member_select on public.meeting_minutes for select
  using (public.ata_do_meu_squad(project_id, outros_projetos));
drop policy if exists meeting_minutes_member_update on public.meeting_minutes;
create policy meeting_minutes_member_update on public.meeting_minutes for update
  using (public.ata_do_meu_squad(project_id, outros_projetos))
  with check (public.ata_do_meu_squad(project_id, outros_projetos));
drop policy if exists meeting_minutes_member_delete on public.meeting_minutes;
create policy meeting_minutes_member_delete on public.meeting_minutes for delete
  using (public.ata_do_meu_squad(project_id, outros_projetos));

-- A transcrição segue a ata: quem vê uma vê a outra (a RLS de meeting_minutes vale dentro do exists).
drop policy if exists meeting_transcricoes_member on public.meeting_transcricoes;
create policy meeting_transcricoes_member on public.meeting_transcricoes for all
  using (exists (select 1 from public.meeting_minutes m where m.id = minute_id))
  with check (exists (select 1 from public.meeting_minutes m where m.id = minute_id));

alter table public.meet_dominios drop constraint meet_dominios_pkey;
alter table public.meet_dominios add primary key (dominio, project_id);

-- Grupo já conhecido: Casa Morena, Beach Villa Trancoso, Casa da Vista e Boa Vida Incorporadora.
insert into public.meet_dominios (dominio, project_id)
select 'boavidastays.com.br', id from public.projects_v2
where id in ('5399e267-f2b4-47f3-bba6-43801504abf9', 'aa085dbb-8e3d-40dc-a068-29151a4ad05f',
             'c238106c-0b4e-4811-a444-ddcb15d23436', '7f426606-9556-4caf-8a58-f8f82261e76c')
on conflict do nothing;
