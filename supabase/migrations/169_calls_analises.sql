-- Análise de calls de vendas pelo portal do cliente (plano em docs/PLANO-analise-calls-portal.md,
-- Fase 1). O cliente cola ou sobe a transcrição de uma reunião de vendas no portal, a IA pontua
-- cada critério de 0 a 10 e a nota geral (0 a 100) é a média ponderada calculada pelo código.
--
-- Quem grava é só api/calls-analise-public.js, com a chave de serviço. O time lê (D5: só leitura)
-- pelas políticas de admin e de squad do projeto. Apagar remove a linha de vez (D8), e não há
-- prazo para sumir sozinha (D13).

create table if not exists public.calls_analises (
  id             uuid primary key default gen_random_uuid(),
  project_id     uuid not null references public.projects_v2(id) on delete cascade,
  share_id       uuid references public.project_shares(id) on delete set null,
  criado_por     text not null,                       -- 'portal:<share_id>' ou e-mail do time
  titulo         text not null check (length(titulo) between 1 and 200),
  tipo           text not null check (tipo in ('sdr', 'closer')),
  vendedor       text check (length(vendedor) <= 120),
  prospect       text check (length(prospect) <= 200),
  data_call      date,
  contexto       text check (length(contexto) <= 4000),
  transcricao    text not null check (length(transcricao) between 50 and 200000),
  criterios      jsonb not null default '[]'::jsonb,  -- [{ nome, peso }] usados na nota
  overall_score  smallint check (overall_score between 0 and 100),
  score_label    text check (score_label in ('excellent', 'strong', 'average', 'critical')),
  resumo         text,
  scores         jsonb,                               -- [{ criterio, nota, justificativa }]
  feedback       jsonb,                               -- [{ tipo, texto }]
  modelo         text,
  status         text not null default 'processing' check (status in ('processing', 'completed', 'failed')),
  erro           text,
  created_at     timestamptz not null default now(),
  concluido_at   timestamptz
);

-- Lista do portal (mais recentes do projeto) e o teto diário (contagem do dia por projeto).
create index if not exists calls_analises_projeto_idx
  on public.calls_analises (project_id, created_at desc);

-- ─── RLS: o time só lê (admin ou squad do projeto) ───────────────────────────
-- O usuário "Só VertaTask" fica de fora pelas políticas restritivas que o event
-- trigger vt_bloqueio_tabela_nova cria sozinho quando a tabela ganha RLS.
alter table public.calls_analises enable row level security;

revoke all on public.calls_analises from anon;

drop policy if exists calls_analises_admin on public.calls_analises;
create policy calls_analises_admin on public.calls_analises for select
  using (auth.jwt() -> 'app_metadata' ->> 'role' = 'admin');

drop policy if exists calls_analises_squad_member on public.calls_analises;
create policy calls_analises_squad_member on public.calls_analises for select
  using (project_id in (
    select id from public.projects_v2 where squad is not null and is_squad_member(squad)
  ));
