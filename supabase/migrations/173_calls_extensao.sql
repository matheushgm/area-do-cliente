-- Extensão do Chrome das calls de vendas (plano em docs/PLANO-analise-calls-portal.md, Fase 4, D14).
--
-- Token da extensão: um por chave do portal, gerado pelo cliente no módulo `extensao` do portal.
-- Só o hash (sha-256 hex) fica no banco; o token aparece uma vez na tela. Gerar outro troca o hash,
-- revogar apaga. Desativar a chave, vencer a validade ou tirar o módulo também corta o acesso
-- (api/ext.js confere a cada chamada).
alter table public.project_shares
  add column if not exists ext_token_hash text,
  add column if not exists ext_token_em   timestamptz;
create unique index if not exists project_shares_ext_token_idx on public.project_shares (ext_token_hash)
  where ext_token_hash is not null;

-- Checklists que o vendedor segue durante a call (aba Checklist da extensão), gravados ao finalizar.
-- Quem grava é só api/ext.js (chave de serviço); o time lê pela RLS de admin e squad.
create table if not exists public.calls_checklist_sessoes (
  id                uuid primary key default gen_random_uuid(),
  project_id        uuid not null references public.projects_v2(id) on delete cascade,
  share_id          uuid references public.project_shares(id) on delete set null,
  metodologia_id    uuid references public.calls_metodologias(id) on delete set null,
  metodologia_nome  text not null,
  titulo            text not null check (length(titulo) between 1 and 160),
  vendedor          text check (length(vendedor) <= 80),
  etapas_concluidas jsonb not null default '[]'::jsonb,  -- [{ id, nome, em }]
  total_etapas      smallint not null default 0,
  created_at        timestamptz not null default now()
);

create index if not exists calls_checklist_sessoes_projeto_idx
  on public.calls_checklist_sessoes (project_id, created_at desc);

alter table public.calls_checklist_sessoes enable row level security;

create policy calls_checklist_sessoes_admin on public.calls_checklist_sessoes for select
  using (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin');
create policy calls_checklist_sessoes_squad_member on public.calls_checklist_sessoes for select
  using (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ));
