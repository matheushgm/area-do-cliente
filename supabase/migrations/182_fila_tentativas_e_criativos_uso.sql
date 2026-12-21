-- 182 — auditoria de 18/12/2026, achados 7 e 9.
--
-- (9) Rodada do push que morre entre o POST no ClickUp e a gravação do id: o item voltava à fila
-- com `tentativas = 0`, então `acharCriadaAntes` (que só roda com tentativas > 0) era pulado e a
-- tarefa era criada de novo no ClickUp. O item morto agora volta com uma tentativa a mais, e com
-- `processed_at` para entrar na espera por tentativa (154) em vez de sair na mesma rodada.
create or replace function public.tarefas_outbox_reivindicar(p_limite integer default 40, p_ttl_s integer default 300)
 returns setof tarefas_outbox
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  update tarefas_outbox
     set status = 'pendente', reivindicado_em = null, tentativas = tentativas + 1, processed_at = now()
   where status = 'processando'
     and reivindicado_em < now() - make_interval(secs => p_ttl_s);

  return query
    with alvo as (
      select id from tarefas_outbox
       where status = 'pendente'
         and (tentativas = 0 or processed_at is null
              or processed_at < now() - make_interval(mins => least(tentativas, 10)))
       order by id
       limit p_limite
       for update skip locked
    )
    update tarefas_outbox o
       set status = 'processando', reivindicado_em = now()
      from alvo
     where o.id = alvo.id
    returning o.*;
end $function$;

-- (7) Teto diário de gerações da ferramenta pública de criativos (api/criativos-public.js): uma
-- linha por geração iniciada, só a chave de serviço lê e grava (RLS sem policies, como calls_uso).
create table if not exists public.criativos_uso (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects_v2(id) on delete cascade,
  user_email  text,
  created_at  timestamptz not null default now()
);
create index if not exists criativos_uso_projeto_dia_idx on public.criativos_uso (project_id, created_at desc);
alter table public.criativos_uso enable row level security;
