-- Metodologia de vendas por projeto (plano em docs/PLANO-analise-calls-portal.md, Fase 3, D3/D12).
-- Porta o modelo do sales-coach-ai (methodologies + stages + script items + questions + criteria)
-- numa linha só: o editor grava a metodologia inteira de uma vez, então etapas e critérios vão em
-- jsonb. Formato (validado por api/_calls_metodologia.js, única porta de escrita):
--   etapas:    [{ id, nome, objetivo, duracao_min, roteiro: [texto], perguntas: [texto] }]
--   criterios: [{ id, etapa_id, nome, descricao, peso, critico, rubrica: { band1_3, band4_6, band7_8, band9_10 } | null }]
--
-- Quem grava é só api/calls-metodologia.js (chave de serviço): o time (admin ou squad do projeto)
-- e o cliente pelo portal (módulo `metodologia` com `edit`). `atualizado_por` diz quem mudou por
-- último ('portal:<share_id>' ou o e-mail do time), para o time saber se o cliente alterou. O time
-- também lê direto (RLS de admin e squad, como calls_analises).

create table if not exists public.calls_metodologias (
  id                  uuid primary key default gen_random_uuid(),
  project_id          uuid not null references public.projects_v2(id) on delete cascade,
  nome                text not null check (length(nome) between 1 and 120),
  descricao           text check (length(descricao) <= 2000),
  tipo                text not null check (tipo in ('sdr', 'closer', 'universal')),
  duracao_ideal_min   smallint check (duracao_ideal_min between 1 and 600),
  etapas              jsonb not null default '[]'::jsonb,
  criterios           jsonb not null default '[]'::jsonb,
  criado_por          text not null,
  atualizado_por      text not null,
  atualizado_por_nome text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index if not exists calls_metodologias_projeto_idx on public.calls_metodologias (project_id, nome);

-- A análise guarda qual metodologia usou (o nome vai junto: apagar a metodologia não apaga o histórico).
alter table public.calls_analises
  add column if not exists metodologia_id uuid references public.calls_metodologias(id) on delete set null,
  add column if not exists metodologia_nome text;

alter table public.calls_metodologias enable row level security;
revoke all on public.calls_metodologias from anon;

drop policy if exists calls_metodologias_admin on public.calls_metodologias;
create policy calls_metodologias_admin on public.calls_metodologias for select
  using (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists calls_metodologias_squad_member on public.calls_metodologias;
create policy calls_metodologias_squad_member on public.calls_metodologias for select
  using (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ));
