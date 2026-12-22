-- 188: ClickUp desligado (docs/plano-saida-clickup.md, fase 4).
-- Nada mais vai para o ClickUp: a fila tarefas_outbox descarta tudo na entrada (vale para todos os
-- gatilhos que enfileiram, tarefa, comentário, checklist, anexo, relação, pasta e lista, e para a
-- cópia da recorrência, que põe itens direto na fila) e o que estava esperando é cancelado.
-- Os gatilhos de origem ficam: religar = apagar o trigger abaixo (e voltar o push em api/tarefas-push.js).

create or replace function public.tarefas_outbox_desligado()
returns trigger language plpgsql as $$
begin
  return null;
end $$;

drop trigger if exists trg_tarefas_outbox_desligado on public.tarefas_outbox;
create trigger trg_tarefas_outbox_desligado
  before insert on public.tarefas_outbox
  for each row execute function public.tarefas_outbox_desligado();

update public.tarefas_outbox
   set status = 'cancelado', erro = 'ClickUp desligado em ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY'),
       processed_at = now()
 where status in ('pendente', 'processando', 'erro');
