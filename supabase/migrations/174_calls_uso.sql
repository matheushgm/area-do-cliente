-- Teto diário de análises de calls (TETO_DIARIO em api/_calls_prompt.js) contado fora de calls_analises.
-- Contar em calls_analises deixava apagar uma análise e rodar outra no mesmo dia, sem limite.
-- Uma linha por análise iniciada; apagar a análise não apaga o uso. Falha não conta (`falhou`).
-- Só api/calls-analise-public.js (chave de serviço) lê e grava: RLS ligada sem policies.
create table if not exists public.calls_uso (
  analise_id  uuid primary key,
  project_id  uuid not null references public.projects_v2(id) on delete cascade,
  falhou      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists calls_uso_projeto_idx on public.calls_uso (project_id, created_at desc);
alter table public.calls_uso enable row level security;

-- Uso do dia de hoje que já existia (as análises atuais contam).
insert into public.calls_uso (analise_id, project_id, falhou, created_at)
select id, project_id, status = 'failed', created_at from public.calls_analises
where created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
on conflict do nothing;
