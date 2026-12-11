-- Limite diário de análises de calls por cliente e "zerar o consumo de hoje", configurados pelo time no
-- back-office (seção Análise de calls). Tabela própria, e não colunas em projects_v2, para não mexer no
-- updated_at do projeto (a Central e o link do cliente usam ele para detectar conflito).
-- Sem linha = padrão do código (TETO_DIARIO). teto_diario 0 = análises pausadas.
-- zerado_em: a contagem do dia (calls_uso, migration 174) passa a valer só a partir desse momento.
-- Só api/calls-analise-public.js (chave de serviço) lê e grava: RLS ligada sem policies.
create table if not exists public.calls_config (
  project_id      uuid primary key references public.projects_v2(id) on delete cascade,
  teto_diario     smallint check (teto_diario between 0 and 100),
  zerado_em       timestamptz,
  zerado_por      text,
  atualizado_por  text,
  updated_at      timestamptz not null default now()
);
alter table public.calls_config enable row level security;
