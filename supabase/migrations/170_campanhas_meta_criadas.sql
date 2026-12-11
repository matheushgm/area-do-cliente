-- Campanhas criadas no Meta pela seção "Criar campanha" do cliente (pedido do Matheus em 10/12/2026).
--
-- Uma linha por campanha subida pela tela (CriarCampanhaModule → api/meta-campanha.js): o que foi
-- escolhido em cada passo (`escolhas`), os ids criados no Meta (`criados`: campanha, conjuntos e
-- anúncios, com os erros de cada anúncio que não subiu), a conta do remanejamento pela Calculadora
-- de ROI (`remanejamento`) e quem criou/ativou. A tela grava com o token de quem está logado.
--
-- status: 'criando' (subindo), 'pausada' (tudo criado, campanha pausada), 'ativa' (ligada pela tela,
-- verbas remanejadas), 'erro' (parou no meio; o que foi criado está em `criados`).

create table if not exists public.campanhas_meta_criadas (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects_v2(id) on delete cascade,
  account_id text not null,
  campaign_id text,
  campaign_name text,
  status text not null default 'criando' check (status in ('criando', 'pausada', 'ativa', 'erro')),
  escolhas jsonb not null default '{}'::jsonb,
  criados jsonb not null default '{}'::jsonb,
  remanejamento jsonb,
  erro text,
  criado_por uuid default auth.uid(),
  ativado_por uuid,
  ativada_em timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists campanhas_meta_criadas_projeto_idx
  on public.campanhas_meta_criadas (project_id, created_at desc);

alter table public.campanhas_meta_criadas enable row level security;

drop policy if exists campanhas_meta_criadas_time on public.campanhas_meta_criadas;
create policy campanhas_meta_criadas_time on public.campanhas_meta_criadas
  for all to authenticated using (true) with check (true);
