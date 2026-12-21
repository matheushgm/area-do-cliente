-- Planejador de Atividades e Otimizações criam a tarefa no VertaTask (tarefas_itens), não mais
-- direto no ClickUp (21/12/2026). A tarefa chega ao ClickUp pela outbox, então na hora da
-- criação não há id do ClickUp: o registro guarda o id da tarefa do VertaTask.
alter table public.atividades_planejadas
  add column if not exists tarefa_id uuid references public.tarefas_itens(id) on delete set null;
alter table public.projeto_sugestoes
  add column if not exists tarefa_id uuid references public.tarefas_itens(id) on delete set null;

-- Capacidade por pessoa passa a ser chaveada pelo id do perfil (quem não tem ClickUp também
-- entra). Copia cada chave antiga (clickup_user_id) para o uuid do perfil, sem apagar a antiga:
-- o motor lê as duas, e o próximo "Salvar" da configuração grava só pelo perfil.
update public.atividades_config c
set config = jsonb_set(c.config, '{capacidade_por_pessoa}',
  (c.config->'capacidade_por_pessoa') || coalesce((
    select jsonb_object_agg(p.id::text, e.value)
    from jsonb_each(c.config->'capacidade_por_pessoa') e
    join public.profiles p on p.clickup_user_id::text = e.key
    where not (c.config->'capacidade_por_pessoa') ? p.id::text
  ), '{}'::jsonb))
where jsonb_typeof(c.config->'capacidade_por_pessoa') = 'object';
